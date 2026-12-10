import 'reflect-metadata';
import {NestFactory} from '@nestjs/core';
import {Module} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DeleteObjectCommand,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {DatabaseModule,DatabaseService,type SqlClient} from './database.js';
import {storageClient,storageConfigured,type Asset} from './media.js';
import {checkStoredLength,inspectProbe} from './media-policy.js';

const exec=promisify(execFile);
@Module({imports:[DatabaseModule]})class WorkerModule{}
export type Job={id:string;kind:string;payload:Record<string,string>;attempts:number;lease_token:string};
type WorkerDatabase=Pick<DatabaseService,'query'|'transaction'>;
class WaitForDependency extends Error{}
class NeedsConfiguration extends Error{}
export class LostJobLease extends Error{}
class PermanentProcessingFailure extends Error{}
const MAX_DEPENDENCY_WAIT_MS=30*60*1000;

/** The job row lock fences every durable handler result against an expired worker. */
export async function withJobLease<T>(db:WorkerDatabase,job:Job,operation:(client:SqlClient)=>Promise<T>):Promise<T> {
 return db.transaction(async client=>{
  const current=await client.query('SELECT id FROM jobs WHERE id=$1 AND lease_token=$2 AND status=\'running\' AND locked_until>now() FOR UPDATE',[job.id,job.lease_token]);
  if(!current.rows.length)throw new LostJobLease('This worker no longer holds the job lease.');
  return operation(client);
 });
}

/** Bounded sweep: stop abandoned uploads without pretending their stored bytes disappeared. */
export async function expirePendingUploads(db:SqlClient):Promise<number> {
 const result=await db.query(`UPDATE media_assets SET status='failed',updated_at=now()
  WHERE id IN(SELECT id FROM media_assets WHERE status='pending' AND upload_expires_at<=now()
   ORDER BY upload_expires_at FOR UPDATE SKIP LOCKED LIMIT 100) RETURNING id`);
 return result.rowCount??result.rows.length;
}

export async function processMedia(db:WorkerDatabase,job:Job) {
 const assetId=job.payload.assetId;
 const r=await db.query<Asset>('SELECT * FROM media_assets WHERE id=$1',[assetId]);const asset=r.rows[0];
 if(!asset||asset.status==='ready')return;
 if(asset.status==='failed')throw new PermanentProcessingFailure('This media upload has failed or expired. Upload a new file.');
 if(asset.status==='pending')throw new PermanentProcessingFailure('This media upload was never confirmed.');
 if(!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 await withJobLease(db,job,client=>client.query("UPDATE media_assets SET status='processing',updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[assetId]));
 const s3=storageClient();
 const dir=await mkdtemp(join(tmpdir(),'matlao-media-'));
 try {
  const result=await s3.send(new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.object_key,
   ...(asset.original_version_id ? {VersionId:asset.original_version_id} : {})}),{abortSignal:AbortSignal.timeout(45000)});
  const bytes=await result.Body?.transformToByteArray();if(!bytes)throw new Error('Media object unavailable.');
  checkStoredLength(Number(asset.byte_length),bytes.byteLength);
  const input=join(dir,'input');await writeFile(input,bytes);
  const probe=await exec('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_streams','-show_format','-of','json',input],{timeout:15000,maxBuffer:1024*1024});
  const info=inspectProbe(asset.kind,JSON.parse(probe.stdout));
  const extension=asset.kind==='image'?'webp':asset.kind==='video'?'mp4':'mp3';
  const contentType=asset.kind==='image'?'image/webp':asset.kind==='video'?'video/mp4':'audio/mpeg';
  const output=join(dir,'rendered.'+extension);
  const args=['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',input,'-map_metadata','-1','-threads','2'];
  if(asset.kind==='image')args.push('-frames:v','1','-vf',"scale='min(1600,iw)':-2",'-c:v','libwebp','-quality','82');
  else if(asset.kind==='video')args.push('-map','0:v:0','-map','0:a?','-vf',"scale='min(1280,iw)':-2",'-c:v','libx264','-preset','veryfast','-crf','25','-c:a','aac','-b:a','128k','-movflags','+faststart');
  else args.push('-vn','-c:a','libmp3lame','-b:a','96k');
  args.push('-y',output);
  await exec('ffmpeg',args,{timeout:150000,maxBuffer:128*1024});
  // Each lease gets an immutable rendition key. An old worker cannot overwrite
  // the object chosen by a replacement worker while its database result is fenced.
  const rendition=await readFile(output),key='rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'.'+extension;
  await s3.send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:rendition,ContentType:contentType,CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});
  try {
   await withJobLease(db,job,client=>client.query("UPDATE media_assets SET status='ready',derivative_key=$2,rendered_content_type=$3,duration_seconds=$4,width=$5,height=$6,updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[asset.id,key,contentType,info.durationSeconds,info.width,info.height]));
  }catch(error){
   // Only the definitely-uncommitted, lost-lease rendition can be removed here.
   // A database connection failure might follow a successful commit, so keep it.
   if(error instanceof LostJobLease)await s3.send(new DeleteObjectCommand({Bucket:process.env.B2_BUCKET,Key:key}),{abortSignal:AbortSignal.timeout(5000)}).catch(()=>{});
   throw error;
  }
 } finally{await rm(dir,{recursive:true,force:true});}
}
export async function publishPost(db:WorkerDatabase,job:Job) {
 const postId=job.payload.postId;
 const r=await db.query<any>('SELECT p.*,a.plan FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1',[postId]);
 const post=r.rows[0];if(!post||!['processing','draft'].includes(post.status))return;
 const assets=await db.query<any>('SELECT m.* FROM media_assets m WHERE m.id=$1 OR m.id IN(SELECT asset_id FROM post_media WHERE post_id=$2)',[post.narration_asset_id,postId]);
 if(assets.rows.some(a=>a.status==='failed'))throw new PermanentProcessingFailure('One of the media uploads failed or expired. Upload a new file and submit again.');
 if(assets.rows.some(a=>a.status==='pending'&&new Date(a.upload_expires_at).getTime()<=Date.now()))throw new PermanentProcessingFailure('An unconfirmed media upload expired. Upload a new file and submit again.');
 if(!assets.rows.length||assets.rows.some(a=>a.status!=='ready')){
  if(Date.now()-new Date(post.created_at).getTime()>=MAX_DEPENDENCY_WAIT_MS)throw new PermanentProcessingFailure('Media processing did not finish within 30 minutes. Please contact support with the post reference.');
  throw new WaitForDependency('Waiting for media validation.');
 }
 const narration=assets.rows.find(a=>a.id===post.narration_asset_id);
 if(!narration||Number(narration.duration_seconds)<(post.plan==='Ultra'?30:60))throw new PermanentProcessingFailure('Narration does not meet this plan’s minimum duration.');
 if(post.narration_visibility==='private'&&!['Pro','Max','Ultra'].includes(post.plan))throw new PermanentProcessingFailure('Private narration requires Pro or above. The recording remains private.');
 // Source files are durably stored and validated. No transcript or article is fabricated.
 // The staff review path must supply grounded transcript/article evidence before publication.
 await withJobLease(db,job,client=>client.query("UPDATE posts SET status='needs_review',processing_message=$2,updated_at=now() WHERE id=$1 AND version=$3 AND status IN('processing','draft')",[
  postId,'Your media is saved and validated. Your post is waiting for transcription and article review before publication.',post.version
 ]));
}

export async function failJob(db:WorkerDatabase,job:Job,error:unknown):Promise<void> {
 if(error instanceof LostJobLease)return;
 const waiting=error instanceof WaitForDependency,blocked=error instanceof NeedsConfiguration;
 const permanent=error instanceof PermanentProcessingFailure;
 const failed=!waiting&&!blocked&&(permanent||job.attempts>=3);
 const category=waiting?'dependency_wait':blocked?'configuration_required':permanent?'invalid_media':
  error instanceof Error && error.name==='AbortError'?'storage_timeout':'processing_error';
 const detail=blocked||waiting||permanent?(error as Error).message:'Processing failed. An operator can inspect the job reference.';
 const message=`${category}: ${detail} Job ${job.id}.`;
 try {
  await withJobLease(db,job,async client=>{
   await client.query("UPDATE jobs SET status=$2,last_error=$3,locked_until=NULL,available_at=now()+interval '15 seconds',attempts=CASE WHEN $4 THEN greatest(attempts-1,0) ELSE attempts END,updated_at=now() WHERE id=$1",[job.id,waiting?'pending':blocked?'blocked':failed?'failed':'pending',message,waiting]);
   if(failed&&job.kind==='process-media')await client.query("UPDATE media_assets SET status='failed',updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[job.payload.assetId]);
   if(failed&&job.kind==='publish-post')await client.query("UPDATE posts SET status='failed',processing_message=$2,updated_at=now() WHERE id=$1 AND status IN('processing','draft')",[job.payload.postId,detail+' Job '+job.id+'.']);
  });
 }catch(failure){if(!(failure instanceof LostJobLease))throw failure;}
}

async function runWorker() {
 const app=await NestFactory.createApplicationContext(WorkerModule,{logger:['error','warn']});
 const db=app.get(DatabaseService);
 let stopping=false,nextSweep=0;
 const stop=()=>{stopping=true;};
 process.on('SIGTERM',stop);process.on('SIGINT',stop);
 const requestedPoll=Number(process.env.WORKER_POLL_MS||2000);
 const poll=Number.isSafeInteger(requestedPoll)?Math.max(250,Math.min(10000,requestedPoll)):2000;
 try {while(!stopping) {
 if(Date.now()>=nextSweep){
  await expirePendingUploads(db).catch(()=>process.stderr.write('Pending-upload expiry sweep failed.\n'));
  nextSweep=Date.now()+60000;
 }
 const lease=randomUUID();
 const claimed=await db.query<Job>(`UPDATE jobs SET status='running',attempts=attempts+1,lease_token=$1,locked_until=now()+interval '6 minutes',updated_at=now()
 WHERE id=(SELECT id FROM jobs WHERE (status='pending' AND available_at<=now()) OR (status='running' AND locked_until<now()) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
 RETURNING *`,[lease]).catch(()=>({rows:[] as Job[],rowCount:0}));
 const job=claimed.rows[0];
 if(!job){await new Promise(resolve=>setTimeout(resolve,poll));continue;}
 try {
  if(job.attempts>3)throw new PermanentProcessingFailure('Processing stopped after repeated interrupted attempts. Please contact support with the job reference.');
  if(job.kind==='process-media')await processMedia(db,job);
  else if(job.kind==='publish-post')await publishPost(db,job);
  else throw new NeedsConfiguration('This job kind has no configured handler.');
  await withJobLease(db,job,client=>client.query("UPDATE jobs SET status='completed',locked_until=NULL,last_error=NULL,updated_at=now() WHERE id=$1",[job.id]));
 }catch(error){
  await failJob(db,job,error).catch(()=>process.stderr.write('Job outcome could not be persisted; its lease will expire.\n'));
 }
 }}finally{process.off('SIGTERM',stop);process.off('SIGINT',stop);await app.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runWorker();

