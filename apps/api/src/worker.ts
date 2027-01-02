import { tellRecommended } from './content/attachments.js';
import 'reflect-metadata';
import { mailerReady, smtpSender } from './mailer.js';
import { sendDueWaitlistInvites } from './auth/waitlist.js';
import { BillingService } from './billing/billing.service.js';
import { articlesWritten } from './billing/monthly-use.js';
import { allowance, loadSettings } from './billing/plan-settings.js';
import { paystackStartupProblem } from './billing/paystack.js';
import { medusaPlansStartupProblem } from './billing/medusa-plans.js';
import { IntelligenceService } from './intelligence/intelligence.service.js';
import { ShopService } from './shop/shop.service.js';
import { ShopSaves } from './shop/saves.js';
import { ProductRequests } from './shop/product-requests.js';
import { Purchasing } from './shop/purchasing.js';
import { PromotionService } from './promotions/promotion.service.js';
import { BookingService } from './bookings/booking.service.js';
import { VisitReviews } from './bookings/visit-reviews.js';
import { ContentReviewService } from './content/content.reviews.js';
import { AdsService } from './promotions/ads.service.js';
import { WalletService } from './wallet/wallet.service.js';
import { deliverPushes } from './push/push-delivery.js';
import {NestFactory} from '@nestjs/core';
import {Module} from '@nestjs/common';
import {randomUUID} from 'node:crypto';
import {mkdtemp,writeFile,readFile,rm,stat} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {DeleteObjectCommand,GetObjectCommand,PutObjectCommand} from '@aws-sdk/client-s3';
import {DatabaseModule,DatabaseService,type SqlClient} from './database.js';
import {storageClient,storageConfigured,type Asset} from './media.js';
import {checkStoredLength,inspectProbe,MAX_SECONDS,RenderBudget,trueDuration,UnusableMedia} from './media-policy.js';
import {type AiMark,aiMarkFor,markRendition} from './ai-mark.js';
import {enrich,hasSpeech,nobodySpeaks,writeArticle,EnrichmentConfigurationError,loadEnrichment,type Enrichment,type EnrichmentResult,ProviderLimitError} from './enrichment/enrichment.js';
import './enrichment/providers.js';
import {articleWords,keepOriginal,type ArticleWords} from './content/transcripts.js';
import {loadImageGenerator,type ImageGenerator} from './enrichment/images.js';
import {articleCost,storedArticleSettings,type ArticleSettings} from './enrichment/settings.js';
import {aiBlock,imageCostUsd,loadAiControls,type AiFeature} from './enrichment/ai-controls.js';
import {IMAGE_PRICES} from './enrichment/images.js';
import { aiEnvironment, settingsKey } from './ai-secrets.js';
import {dailyPriceCheck} from './enrichment/price-update.js';
import {dailyRateCheck} from './countries/exchange-rates.js';
import {purgeDueAccounts} from './content/account-data.js';
import {eraseOldText} from './content/erase-text.js';
import {stagePlacesImport,type Fetcher} from './places/places-import.js';
import {queueWeeklyPlacesImport} from './places/places-admin.service.js';
import {deleteStoredObjects,retryStorageDeletions} from './storage-deletions.js';
import {RemovalKeeper,removalStore} from './removals.js';
import {backfillPlacements,edgeConfig,r2PlacementStore,recordEdgeState,runPlacementChecks} from './media-edge.js';
import {nextUtcDay,pruneWriteLimits,reserveAiArticle} from './content/write-limits.js';
import {pruneAnalytics} from './analytics/analytics-events.js';
import {pruneSurveyAnswers} from './surveys/surveys.js';
import {pruneContactMessages,sendDueContactAnswers} from './contact/contact.js';
import { sendDueOrderEmails } from './shop/order-emails.js';
import {alertRelay} from './alerts/channels.js';
import {reported,signal,startWatch} from './alerts/watch.js';
import {Alerts,type LogWriter,logEvent,revision,scrub} from './observability.js';
import {type ErrorReporter,errorReporter} from './error-reporting.js';

const exec=promisify(execFile);
@Module({imports:[DatabaseModule]})class WorkerModule{}
export type Job={id:string;kind:string;payload:Record<string,string>;attempts:number;lease_token:string};
type WorkerDatabase=Pick<DatabaseService,'query'|'transaction'>;
class WaitForDependency extends Error{}
class NeedsConfiguration extends Error{}
export class LostJobLease extends Error{}
class PermanentProcessingFailure extends Error{}
/** The member's own file was refused, such as a recording without sound: normal now and then, so one alone alerts nobody. */
class FileRefused extends PermanentProcessingFailure{}
/** The account used today's automatic AI articles (M-065): the job waits for the next UTC day. */
export class DailyAiCapReached extends Error{}
export const DAILY_AI_CAP_MESSAGE='This account reached today’s automatic article limit. The article will be written tomorrow.';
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

/** ffprobe's streams and format for one local file. */
export async function probeFile(path:string) {
 const probe=await exec('ffprobe',['-v','error','-protocol_whitelist','file,pipe','-show_streams','-show_format','-of','json',path],{timeout:15000,maxBuffer:1024*1024});
 return JSON.parse(probe.stdout);
}

/**
 * The file is at fault when ffprobe ends with 1 (it cannot read it) or ffmpeg with 69 (too much of it cannot be decoded).
 * Any other ending, such as a missing program, a full disk or a timeout, may be ours and is passed on as it is.
 */
export function blameFile(exit:1|69){
 return (error:unknown):never=>{
  const {code,killed}=error as {code?:unknown;killed?:boolean};
  throw code===exit&&!killed?new UnusableMedia('This file could not be read. It may be damaged, or of a kind Matlao does not know.',{cause:error}):error;
 };
}

const renderBudget=new RenderBudget();
/** Another account's file is due now, and this one has not waited long: a post gives its files 30 minutes. */
export async function othersWaiting(db:WorkerDatabase,job:Job,accountId:string):Promise<boolean> {
 const due=await db.query(`SELECT 1 FROM jobs j JOIN media_assets m ON m.id::text=j.payload->>'assetId'
  WHERE j.kind='process-media' AND j.status='pending' AND j.available_at<=now() AND j.id<>$1 AND m.account_id<>$2::uuid
   AND EXISTS(SELECT 1 FROM jobs mine WHERE mine.id=$1 AND mine.created_at>now()-interval '10 minutes') LIMIT 1`,[job.id,accountId]);
 return due.rows.length>0;
}

/** The longest short and long side of a shown clip: 720 pixels across, either way up, also for the tallest phone screens. */
export const CLIP_SHORT_SIDE=720,CLIP_LONG_SIDE=1600;
/**
 * ffmpeg's picture and sound settings for a shown clip (M-237). iw and ih are the picture as it is seen, after the
 * phone's own turn. Never enlarged, even sides for H.264, and never above 2 Mbit/s, which a phone connection can follow.
 */
export function clipArgs():string[]{
 const fit=`min(1,min(${CLIP_SHORT_SIDE}/min(iw,ih),${CLIP_LONG_SIDE}/max(iw,ih)))`,side=(of:string)=>`'max(2,2*round(${of}*${fit}/2))'`;
 return ['-vf',`scale=${side('iw')}:${side('ih')}`,'-c:v','libx264','-preset','veryfast','-crf','25','-maxrate','2M','-bufsize','4M','-pix_fmt','yuv420p','-c:a','aac','-b:a','128k','-movflags','+faststart'];
}

export async function processMedia(db:WorkerDatabase,job:Job) {
 const assetId=job.payload.assetId;
 const r=await db.query<Asset>('SELECT * FROM media_assets WHERE id=$1',[assetId]);const asset=r.rows[0];
 if(!asset||asset.status==='ready')return;
 if(asset.status==='failed')throw new PermanentProcessingFailure('This media upload has failed or expired. Upload a new file.');
 if(asset.status==='pending')throw new PermanentProcessingFailure('This media upload was never confirmed.');
 if(!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 // One account's long files never hold up everyone else's: past its share it waits while others go on.
 if(renderBudget.spent(asset.account_id)&&await othersWaiting(db,job,asset.account_id))throw new WaitForDependency('Other members\u2019 files go first for a while.');
 await withJobLease(db,job,client=>client.query("UPDATE media_assets SET status='processing',updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[assetId]));
 const s3=storageClient();
 const dir=await mkdtemp(join(tmpdir(),'matlao-media-'));
 try {
  const result=await s3.send(new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.object_key,
   ...(asset.original_version_id ? {VersionId:asset.original_version_id} : {})}),{abortSignal:AbortSignal.timeout(45000)});
  const bytes=await result.Body?.transformToByteArray();if(!bytes)throw new Error('Media object unavailable.');
  checkStoredLength(Number(asset.byte_length),bytes.byteLength);
  const input=join(dir,'input');await writeFile(input,bytes);
  const info=inspectProbe(asset.kind,await probeFile(input).catch(blameFile(1)),{deferDuration:true});
  const extension=asset.kind==='image'?'webp':asset.kind==='video'?'mp4':'mp3';
  const contentType=asset.kind==='image'?'image/webp':asset.kind==='video'?'video/mp4':'audio/mpeg';
  const output=join(dir,'rendered.'+extension);
  // -max_pixels and -t hold whatever the file's own header says.
  const args=['-nostdin','-v','error','-protocol_whitelist','file,pipe','-max_pixels','40000000',...(asset.kind==='image'?[]:['-t',String(MAX_SECONDS[asset.kind]+2)]),'-i',input,'-map_metadata','-1','-threads','2'];
  if(asset.kind==='image')args.push('-map','0:'+(info.videoStream??'v:0'),'-frames:v','1','-vf',"scale='min(1600,iw)':-2",'-c:v','libwebp','-quality','82');
  else if(asset.kind==='video')args.push('-map','0:'+(info.videoStream??'v:0'),'-map','0:a?',...clipArgs());
  else args.push('-vn','-c:a','libmp3lame','-b:a','96k');
  args.push('-y',output);
  const started=Date.now();
  // Out of time twice is out of time: a third try only keeps others waiting.
  try{await exec('ffmpeg',args,{timeout:150000,maxBuffer:128*1024});}
  catch(error){if((error as {killed?:boolean}).killed&&job.attempts>1)throw new PermanentProcessingFailure('This file takes too long to prepare. Save it smaller or shorter and upload it again.');blameFile(69)(error);}
  finally{renderBudget.add(asset.account_id,Date.now()-started);}
  // Every size of a photo made with AI keeps that one word of its metadata (M-162).
  const mark=asset.kind==='image'?aiMarkFor(asset.source,bytes):null;
  await markRendition(output,mark);
  // In-app recordings (MediaRecorder WebM) carry no duration, and a header can be wrong: the rendered copy is measured and the limits checked on it.
  if(asset.kind!=='image')info.durationSeconds=trueDuration(asset.kind,info.durationSeconds,await probeFile(output));
  // Voice notes get a measured waveform, and one without any sound is refused here, before it can be published (M-221).
  // Failing to measure never stops the file being ready.
  const sound=asset.kind==='audio'?await measureSound(dir,output).catch(()=>null):null;
  if(sound&&sound.audibleSeconds<1)throw new FileRefused('There is no sound in this recording. Check your microphone and record again.');
  const waveform=sound?.waveform??null;
  // Each lease gets an immutable rendition key. An old worker cannot overwrite
  // the object chosen by a replacement worker while its database result is fenced.
  const rendition=await readFile(output),key='rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'.'+extension;
  await s3.send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:rendition,ContentType:contentType,CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});
  // Photos also get a small rendition for Data Saver and feed tiles.
  // Clips get a still of their first frame in the same small slot, for Explore tiles and video posters.
  // A failure here never stops the clip being ready.
  const small=asset.kind==='image'?await renderSmall(dir,output,'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-sm.webp',s3,mark)
   :asset.kind==='video'?await renderPoster(dir,output,'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-poster.webp',s3).catch(()=>null):null;
  // And a JPEG copy of the small one for link previews (M-085). A failure here never stops the photo being ready.
  const share=small&&asset.kind==='image'?await renderShare(dir,join(dir,'small.webp'),'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-og.jpg',s3,mark).catch(()=>null):null;
  try {
   await withJobLease(db,job,client=>client.query("UPDATE media_assets SET status='ready',derivative_key=$2,rendered_content_type=$3,duration_seconds=$4,width=$5,height=$6,small_key=$7,small_width=$8,small_height=$9,waveform=$10,share_key=$11,updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[asset.id,key,contentType,info.durationSeconds,info.width,info.height,small?.key??null,small?.width??null,small?.height??null,waveform,share??null]));
  }catch(error){
   // Only the definitely-uncommitted, lost-lease rendition can be removed here.
   // A database connection failure might follow a successful commit, so keep it.
   if(error instanceof LostJobLease)await Promise.all([key,...(small?[small.key]:[]),...(share?[share]:[])].map(Key=>s3.send(new DeleteObjectCommand({Bucket:process.env.B2_BUCKET,Key}),{abortSignal:AbortSignal.timeout(5000)}).catch(()=>{})));
   throw error;
  }
 } finally{await rm(dir,{recursive:true,force:true});}
}
/**
 * Make a realistic photo from a staff prompt for a curated account (M-030), store it
 * like an upload and hand it to the ordinary media pipeline, which strips metadata
 * and re-encodes it. A provider limit pauses and resumes like article jobs.
 */
export async function generateImage(db:WorkerDatabase,job:Job,options:{generator?:ImageGenerator|null;store?:(key:string,bytes:Uint8Array,contentType:string)=>Promise<void>}={}){
 const assetId=job.payload.assetId;
 const asset=(await db.query<any>('SELECT * FROM media_assets WHERE id=$1',[assetId])).rows[0];
 if(!asset||asset.status!=='pending'||asset.source!=='ai_generated'||!asset.generation_prompt)return;
 // Admin AI settings (M-032): photos wait while the feature is off or the month's budget is spent.
 const block=await aiBlock(db,'images');
 if(block)throw new NeedsConfiguration(block);
 const ai=await loadAiControls(db);
 let generator:ImageGenerator|null;
 try{generator=options.generator!==undefined?options.generator:loadImageGenerator((await aiEnvironment(db)).env,asset.generation_model??(ai.saved?ai.controls.imageModel:undefined));}
 catch(error){if(error instanceof EnrichmentConfigurationError)throw new NeedsConfiguration(error.message);throw error;}
 if(!generator)throw new NeedsConfiguration('Making photos with AI needs OPENAI_API_KEY on the worker.');
 if(!options.store&&!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 const settings=(asset.generation_options??{}) as {size?:string;quality?:string};
 const image=await generator.generate({prompt:asset.generation_prompt,size:(settings.size??'1024x1536') as any,quality:(settings.quality??'high') as any});
 const store=options.store??(async(key:string,bytes:Uint8Array,contentType:string)=>{await storageClient().send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:bytes,ContentType:contentType,CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});});
 await store(asset.object_key,image.bytes,image.contentType);
 await withJobLease(db,job,async client=>{
  const cost=imageCostUsd(ai.controls.imagePrices[image.model]??IMAGE_PRICES,image.inputTokens,image.outputTokens);
  const updated=await client.query(`UPDATE media_assets SET status='uploaded',byte_length=$2,content_type=$3,generation_model=$4,generation_tokens=$5,generation_cost_usd=$6,updated_at=now()
   WHERE id=$1 AND status='pending'`,[assetId,image.bytes.byteLength,image.contentType,image.model,image.inputTokens+image.outputTokens,cost]);
  if(updated.rowCount)await client.query("INSERT INTO jobs(kind,payload) SELECT 'process-media',$1::jsonb WHERE NOT EXISTS(SELECT 1 FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$2)",[JSON.stringify({assetId}),assetId]);
  await client.query("DELETE FROM platform_settings WHERE key='provider_limit'");
 });
}

/** Bars drawn for a voice note. */
export const WAVEFORM_BARS=56;
/**
 * Bar heights 0 to 100 from mono 16-bit PCM: the loudness (RMS) of each equal slice,
 * scaled to the loudest slice. Silence stays low; a few very quiet bars still show.
 */
export function waveformPeaks(pcm:Uint8Array,bars=WAVEFORM_BARS):number[]{
 const samples=Math.floor(pcm.byteLength/2);
 if(samples<bars)return [];
 const view=new DataView(pcm.buffer,pcm.byteOffset,samples*2);
 const levels:number[]=[];
 for(let bar=0;bar<bars;bar++){
  const start=Math.floor(bar*samples/bars),end=Math.floor((bar+1)*samples/bars);
  let sum=0;for(let i=start;i<end;i++){const v=view.getInt16(i*2,true)/32768;sum+=v*v;}
  levels.push(Math.sqrt(sum/Math.max(1,end-start)));
 }
 const loudest=Math.max(...levels);
 if(!(loudest>0))return levels.map(()=>0);
 return levels.map(level=>Math.max(4,Math.min(100,Math.round(level/loudest*100))));
}
/** ffmpeg arguments that decode audio to mono 16-bit PCM at 4 kHz, enough for drawing. */
export function waveformArgs(input:string,output:string){
 return ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',input,'-vn','-ac','1','-ar','4000','-f','s16le','-y',output];
}
/**
 * Seconds in which anything at all can be heard, in tenths, from mono 16-bit PCM. The line is
 * -60 dB of full scale: a quiet voice, a whisper or a noisy room is far above it, so only a
 * microphone that was off or blocked falls below. Music and speech are told apart later, by the words.
 */
export function audibleSeconds(pcm:Uint8Array,rate=4000):number{
 const samples=Math.floor(pcm.byteLength/2),size=Math.round(rate/10);
 const view=new DataView(pcm.buffer,pcm.byteOffset,samples*2);
 let heard=0;
 for(let start=0;start+size<=samples;start+=size){
  let sum=0;for(let i=start;i<start+size;i++){const v=view.getInt16(i*2,true)/32768;sum+=v*v;}
  if(Math.sqrt(sum/size)>=0.001)heard++;
 }
 return heard/10;
}
async function measureSound(dir:string,input:string){
 const output=join(dir,'waveform.pcm');
 await exec('ffmpeg',waveformArgs(input,output),{timeout:60000,maxBuffer:128*1024});
 const pcm=await readFile(output),peaks=waveformPeaks(pcm);
 return {waveform:peaks.length?peaks:null,audibleSeconds:audibleSeconds(pcm)};
}
/** Voice notes processed before waveforms existed get one from their rendition. */
export async function makeWaveform(db:WorkerDatabase,job:Job){
 const asset=(await db.query<Asset&{waveform:number[]|null}>('SELECT * FROM media_assets WHERE id=$1',[job.payload.assetId])).rows[0];
 if(!asset||asset.kind!=='audio'||asset.status!=='ready'||asset.waveform||!asset.derivative_key)return;
 if(!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 const dir=await mkdtemp(join(tmpdir(),'matlao-wave-'));
 try{
  const input=join(dir,'input.mp3');await writeFile(input,await readRendition(asset));
  const {waveform}=await measureSound(dir,input);
  if(waveform)await withJobLease(db,job,client=>client.query('UPDATE media_assets SET waveform=$2,updated_at=now() WHERE id=$1 AND waveform IS NULL AND text_erased_at IS NULL',[asset.id,waveform]));
 }finally{await rm(dir,{recursive:true,force:true});}
}
/** Queue waveforms for up to 50 older voice notes per sweep. */
export async function queueWaveforms(db:WorkerDatabase){
 const queued=await db.query(`INSERT INTO jobs(kind,payload) SELECT 'waveform',jsonb_build_object('assetId',m.id::text) FROM media_assets m
  WHERE m.kind='audio' AND m.status='ready' AND m.waveform IS NULL AND m.derivative_key IS NOT NULL
   AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.kind='waveform' AND j.payload->>'assetId'=m.id::text)
  ORDER BY m.created_at LIMIT 50`);
 return queued.rowCount??0;
}

/** Width of the Data Saver and feed-tile rendition. 720 pixels stays sharp on most phones at 2x density. */
export const SMALL_WIDTH=720;
/** ffmpeg arguments for the small WebP rendition, from the already-rendered photo. */
export function smallRenditionArgs(input:string,output:string){
 return ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',input,'-map_metadata','-1','-threads','2','-frames:v','1','-vf',`scale='min(${SMALL_WIDTH},iw)':-2`,'-c:v','libwebp','-quality','72','-y',output];
}
async function renderSmall(dir:string,input:string,key:string,s3:ReturnType<typeof storageClient>,mark:AiMark|null){
 const output=join(dir,'small.webp');
 await exec('ffmpeg',smallRenditionArgs(input,output),{timeout:60000,maxBuffer:128*1024});
 await markRendition(output,mark);
 const probe=await exec('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',output],{timeout:15000,maxBuffer:1024*1024});
 const stream=(JSON.parse(probe.stdout).streams??[])[0]??{};
 await s3.send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:await readFile(output),ContentType:'image/webp',CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});
 return {key,width:Number(stream.width)||null,height:Number(stream.height)||null};
}

/** ffmpeg arguments for a clip's poster: one frame a tenth of a second in (the very first is often black), as a small WebP. */
export function posterArgs(input:string,output:string,seek=true){
 return ['-nostdin','-v','error','-protocol_whitelist','file,pipe',...(seek?['-ss','0.1']:[]),'-i',input,'-map_metadata','-1','-threads','2','-frames:v','1','-vf',`scale='min(${SMALL_WIDTH},iw)':-2`,'-c:v','libwebp','-quality','72','-y',output];
}
/** A clip's poster, stored like a photo's small rendition (small_key, served as ?size=poster). */
async function renderPoster(dir:string,input:string,key:string,s3:ReturnType<typeof storageClient>){
 const output=join(dir,'small.webp');
 await exec('ffmpeg',posterArgs(input,output),{timeout:60000,maxBuffer:128*1024});
 // A clip shorter than the seek gives no frame: take the first one instead.
 const made=await stat(output).then(info=>info.size>0).catch(()=>false);
 if(!made)await exec('ffmpeg',posterArgs(input,output,false),{timeout:60000,maxBuffer:128*1024});
 const probe=await exec('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','json',output],{timeout:15000,maxBuffer:1024*1024});
 const stream=(JSON.parse(probe.stdout).streams??[])[0]??{};
 await s3.send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:await readFile(output),ContentType:'image/webp',CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});
 return {key,width:Number(stream.width)||null,height:Number(stream.height)||null};
}

/** ffmpeg arguments for the link-preview JPEG (M-085), from the small WebP rendition at the same size. */
export function shareRenditionArgs(input:string,output:string){
 return ['-nostdin','-v','error','-protocol_whitelist','file,pipe','-i',input,'-map_metadata','-1','-threads','2','-frames:v','1','-pix_fmt','yuvj420p','-c:v','mjpeg','-q:v','4','-y',output];
}
async function renderShare(dir:string,input:string,key:string,s3:ReturnType<typeof storageClient>,mark:AiMark|null){
 const output=join(dir,'share.jpg');
 await exec('ffmpeg',shareRenditionArgs(input,output),{timeout:60000,maxBuffer:128*1024});
 await markRendition(output,mark);
 await s3.send(new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:key,Body:await readFile(output),ContentType:'image/jpeg',CacheControl:'private, no-store'}),{abortSignal:AbortSignal.timeout(45000)});
 return key;
}

/** Photos processed before link-preview JPEGs existed get one from their small rendition. */
export async function makeShareRendition(db:WorkerDatabase,job:Job){
 const asset=(await db.query<Asset&{small_key:string|null;share_key:string|null}>('SELECT * FROM media_assets WHERE id=$1',[job.payload.assetId])).rows[0];
 if(!asset||asset.kind!=='image'||asset.status!=='ready'||asset.share_key||!asset.small_key)return;
 if(!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 const s3=storageClient();
 const dir=await mkdtemp(join(tmpdir(),'matlao-share-'));
 try{
  const result=await s3.send(new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.small_key}),{abortSignal:AbortSignal.timeout(45000)});
  const bytes=await result.Body?.transformToByteArray();if(!bytes)throw new Error('Rendition unavailable.');
  const input=join(dir,'small.webp');await writeFile(input,bytes);
  const key=await renderShare(dir,input,'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-og.jpg',s3,aiMarkFor(asset.source,bytes));
  await withJobLease(db,job,client=>client.query('UPDATE media_assets SET share_key=$2,updated_at=now() WHERE id=$1 AND share_key IS NULL',[asset.id,key]));
 }finally{await rm(dir,{recursive:true,force:true});}
}

/** Queue link-preview JPEGs for up to 50 older photos per sweep. */
export async function queueShareRenditions(db:WorkerDatabase){
 const queued=await db.query(`INSERT INTO jobs(kind,payload) SELECT 'share-rendition',jsonb_build_object('assetId',m.id::text) FROM media_assets m
  WHERE m.kind='image' AND m.status='ready' AND m.small_key IS NOT NULL AND m.share_key IS NULL
   AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.kind='share-rendition' AND j.payload->>'assetId'=m.id::text)
  ORDER BY m.created_at LIMIT 50`);
 return queued.rowCount??0;
}

/** Photos processed before small renditions existed get one from their 1600-pixel rendition, and clips a poster from their rendered MP4. */
export async function makeSmallRendition(db:WorkerDatabase,job:Job){
 const asset=(await db.query<Asset&{small_key:string|null}>('SELECT * FROM media_assets WHERE id=$1',[job.payload.assetId])).rows[0];
 if(!asset||(asset.kind!=='image'&&asset.kind!=='video')||asset.status!=='ready'||asset.small_key||!asset.derivative_key)return;
 if(!storageConfigured())throw new NeedsConfiguration('Media storage configuration is required.');
 const s3=storageClient();
 const dir=await mkdtemp(join(tmpdir(),'matlao-small-'));
 try{
  const result=await s3.send(new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.derivative_key}),{abortSignal:AbortSignal.timeout(45000)});
  const bytes=await result.Body?.transformToByteArray();if(!bytes)throw new Error('Rendition unavailable.');
  const input=join(dir,asset.kind==='video'?'input.mp4':'input.webp');await writeFile(input,bytes);
  const small=asset.kind==='video'?await renderPoster(dir,input,'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-poster.webp',s3)
   :await renderSmall(dir,input,'rendered/'+asset.account_id+'/'+asset.id+'/'+job.lease_token+'-sm.webp',s3,aiMarkFor(asset.source,bytes));
  await withJobLease(db,job,client=>client.query('UPDATE media_assets SET small_key=$2,small_width=$3,small_height=$4,updated_at=now() WHERE id=$1 AND small_key IS NULL',[asset.id,small.key,small.width,small.height]));
 }finally{await rm(dir,{recursive:true,force:true});}
}

/** Queue small renditions (photos) and posters (clips) for up to 50 older files per sweep. */
export async function queueSmallRenditions(db:WorkerDatabase){
 const queued=await db.query(`INSERT INTO jobs(kind,payload) SELECT 'small-rendition',jsonb_build_object('assetId',m.id::text) FROM media_assets m
  WHERE m.kind IN('image','video') AND m.status='ready' AND m.small_key IS NULL
   AND NOT EXISTS(SELECT 1 FROM jobs j WHERE j.kind='small-rendition' AND j.payload->>'assetId'=m.id::text)
  ORDER BY m.created_at LIMIT 50`);
 return queued.rowCount??0;
}

type PublishOptions={enrichment?:Enrichment|null;readNarration?:(asset:Asset)=>Promise<Uint8Array>};
async function readRendition(asset:Asset):Promise<Uint8Array> {
 if(!asset.derivative_key)throw new Error('The narration rendition is missing.');
 const result=await storageClient().send(new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.derivative_key}),{abortSignal:AbortSignal.timeout(45000)});
 const bytes=await result.Body?.transformToByteArray();if(!bytes)throw new Error('The narration rendition is unavailable.');
 return bytes;
}
export async function publishPost(db:WorkerDatabase,job:Job,options:PublishOptions={}) {
 const postId=job.payload.postId;
 const r=await db.query<any>('SELECT p.*,a.plan,a.managed FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1',[postId]);
 const post=r.rows[0];if(!post||!['processing','draft'].includes(post.status))return;
 const assets=await db.query<any>('SELECT m.* FROM media_assets m WHERE m.id=$1 OR m.id IN(SELECT asset_id FROM post_media WHERE post_id=$2)',[post.narration_asset_id,postId]);
 if(assets.rows.some(a=>a.status==='failed'))throw new FileRefused(assets.rows.some(a=>a.status==='failed'&&a.id===post.narration_asset_id)
  ?'Your recording could not be used. If there was no sound in it, check your microphone, record again and submit again.':'One of the media uploads failed or expired. Upload a new file and submit again.');
 if(assets.rows.some(a=>a.status==='pending'&&new Date(a.upload_expires_at).getTime()<=Date.now()))throw new FileRefused('An unconfirmed media upload expired. Upload a new file and submit again.');
 if(!assets.rows.length||assets.rows.some(a=>a.status!=='ready')){
  if(Date.now()-new Date(post.created_at).getTime()>=MAX_DEPENDENCY_WAIT_MS)throw new PermanentProcessingFailure('Media processing did not finish within 30 minutes. Please contact support with the post reference.');
  throw new WaitForDependency('Waiting for media validation.');
 }
 const narration=assets.rows.find(a=>a.id===post.narration_asset_id);
 // Matlao-managed accounts may post without narration (M-020); everyone else needs it.
 const unnarrated=!post.narration_asset_id&&post.managed===true;
 if(!unnarrated&&(!narration||Number(narration.duration_seconds)<(post.plan==='Ultra'?30:60)))throw new FileRefused('Narration does not meet this plan’s minimum duration.');
 if(!unnarrated&&post.narration_visibility==='private'&&!['Pro','Max','Ultra'].includes(post.plan))throw new PermanentProcessingFailure('Private narration requires Pro or above. The recording remains private.');
 // M-019: a Matlao admin chooses the writer (ChatGPT or Claude) and confirms prices.
 const stored=await db.query<{value:unknown}>("SELECT value FROM platform_settings WHERE key='articles'");
 const settings:ArticleSettings=storedArticleSettings(stored.rows[0]?.value);
 let enrichment:Enrichment|null;
 try{enrichment=options.enrichment!==undefined?options.enrichment:loadEnrichment((await aiEnvironment(db)).env,stored.rows.length?{writer:settings.writer,model:settings.models[settings.writer]}:undefined);}
 catch(error){if(error instanceof EnrichmentConfigurationError)throw new NeedsConfiguration(error.message);throw error;}
 // With automatic articles off the post still goes live at once, as on other social
 // apps (owner decision M-025); staff write its article, and nothing is fabricated.
 // An admin can also turn automatic articles off in AI settings (M-032).
 const available=Boolean(enrichment)&&(await loadAiControls(db)).controls.features.articles;
 // M-146: past the plan's monthly articles the post still goes live, just without one.
 const articleLimit=allowance((await loadSettings(db)).plans,post.plan,'articleGenerations');
 const spent=available&&post.managed!==true&&await articlesWritten(db,post.account_id)>=articleLimit;
 const automatic=available&&!spent;
 const note=automatic?null:spent?`Your post is live. Your plan’s AI-written articles for this month are used (${articleLimit}), so this post has none. More start on the 1st, or see Membership.`
  :'Your post is live. The Matlao team will add its article, and we will let you know when it is ready to check.';
 // M-023: once the media checks pass the post goes live at once; the AI writer
 // works in the background and the article appears when it is ready.
 await withJobLease(db,job,async client=>{
  const current=await client.query<{status:string;version:number}>('SELECT status,version FROM posts WHERE id=$1 FOR UPDATE',[postId]);
  const live=current.rows[0];
  if(!live||!['processing','draft'].includes(live.status)||live.version!==post.version)return;
  const shared=unnarrated?{rows:[]}:await client.query("SELECT 1 FROM posts WHERE narration_asset_id=$1 AND id<>$2 AND status<>'failed' LIMIT 1",[post.narration_asset_id,postId]);
  if(shared.rows.length){
   await client.query("UPDATE posts SET status='needs_review',processing_message=$2,updated_at=now() WHERE id=$1",[postId,'This narration already belongs to another post. A Matlao reviewer will check it.']);
   return;
  }
  const version=post.version+1;
  await client.query(`UPDATE posts SET status='published',article_status=$3,processing_message=$4,version=$2,
   narration_transcript=coalesce(narration_transcript,creator_transcript,(SELECT transcript FROM transcript_versions v WHERE v.asset_id=posts.narration_asset_id AND v.source='ai')),
   published_at=coalesce(requested_published_at,now()),updated_at=now() WHERE id=$1`,[postId,version,automatic?'writing':spent?null:'needs_staff',note]);
  for(const visual of assets.rows.filter(a=>a.kind==='video'))
   await client.query("INSERT INTO usage_events(id,account_id,event_key,kind,quantity) VALUES($1,$2,$3,'video_publication',1) ON CONFLICT(event_key) DO NOTHING",[randomUUID(),post.account_id,`post:${postId}:video:${visual.id}`]);
  if(automatic)await client.query("INSERT INTO usage_events(id,account_id,event_key,kind,quantity) VALUES($1,$2,$3,'ai_article',1) ON CONFLICT(event_key) DO NOTHING",[randomUUID(),post.account_id,`post:${postId}:ai-article`]);
  if(automatic)await client.query("INSERT INTO jobs(id,kind,payload) VALUES($1,'write-article',$2::jsonb)",[randomUUID(),JSON.stringify({postId})]);
  await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'post_published',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
   [randomUUID(),post.account_id,`post:${postId}:published:${version}`,'Your post is live',note??'Your post is live. Its article is being written, and we will let you know when it is ready to check.',postId]);
  await tellRecommended(client, { postId });
 });
}

/**
 * Writes the article for a post that is already live (M-023): transcribe the
 * narration, write from the creator's own material, then show it on the post and
 * tell the creator. This is an AI action, recorded as the AI writer's, not staff's.
 * If the writer cannot ground an article, staff write it instead; the post stays up.
 */
export async function writeLiveArticle(db:WorkerDatabase,job:Job,options:PublishOptions={}) {
 const postId=job.payload.postId;
 const r=await db.query<any>('SELECT p.*,a.managed FROM posts p JOIN accounts a ON a.id=p.account_id WHERE p.id=$1',[postId]);
 const post=r.rows[0];if(!post||post.status==='deleted'||post.article_status!=='writing')return;
 // Somebody wrote the article, or its creator took it over, while the job waited: nothing is paid for. On a curated post
 // the lock only keeps other staff out (M-020), and a post without an article still needs one.
 const taken=(row:{article:string|null;creator_locked_at:Date|null})=>Boolean(row.article||(row.creator_locked_at&&!post.managed));
 if(taken(post)){
  await withJobLease(db,job,client=>client.query("UPDATE posts SET article_status=$2,processing_message=NULL,updated_at=now() WHERE id=$1 AND article_status='writing'",[postId,post.article?'ready':'needs_staff']));
  return;
 }
 const stored=await db.query<{value:unknown}>("SELECT value FROM platform_settings WHERE key='articles'");
 const settings:ArticleSettings=storedArticleSettings(stored.rows[0]?.value);
 let enrichment:Enrichment|null;
 try{enrichment=options.enrichment!==undefined?options.enrichment:loadEnrichment((await aiEnvironment(db)).env,stored.rows.length?{writer:settings.writer,model:settings.models[settings.writer]}:undefined);}
 catch(error){if(error instanceof EnrichmentConfigurationError)throw new NeedsConfiguration(error.message);throw error;}
 const unnarrated=!post.narration_asset_id;
 // Staff-requested articles count as rewrites; the rest are automatic articles (M-032).
 const feature:AiFeature=job.payload.requestedBy?'rewrites':'articles';
 if(enrichment&&!(await loadAiControls(db)).controls.features[feature])enrichment=null;
 if(enrichment){const block=await aiBlock(db,feature);if(block)throw new NeedsConfiguration(block);}
 // Per-account daily cap on automatic AI articles (M-065). The post is already live
 // (M-023); over the cap the job waits for the next UTC day and the post keeps showing
 // "writing". Staff-requested articles, curated and staff accounts are exempt. One
 // reservation per job: a retry after a provider error does not use another.
 if(enrichment&&feature==='articles'&&!job.payload.aiDay){
  const day=new Date().toISOString().slice(0,10);
  await withJobLease(db,job,async client=>{
   if(!(await reserveAiArticle(client,post.account_id)))throw new DailyAiCapReached(DAILY_AI_CAP_MESSAGE);
   await client.query("UPDATE jobs SET payload=payload||jsonb_build_object('aiDay',$2::text),updated_at=now() WHERE id=$1",[job.id,day]);
  });
  job.payload.aiDay=day;
 }
 // Transcription is paid for once: in this attempt, or in an earlier one of the same job.
 let result:EnrichmentResult,transcribed=Boolean(job.payload.transcribed);
 // The versions this article is written from, read when the writer starts (M-233).
 let words:ArticleWords|undefined;
 if(!enrichment)result={kind:'review',transcript:null,message:'Automatic articles were turned off before this article was written. The Matlao team will add the article.',usage:{inputTokens:0,outputTokens:0}};
 else try{
  const context=await db.query<{collection_name:string;place_name:string;parent_name:string|null}>(
   'SELECT c.name AS collection_name,pl.name AS place_name,pl.parent_name FROM posts p JOIN collections c ON c.id=p.collection_id JOIN places pl ON pl.id=p.place_id WHERE p.id=$1',[postId]);
  const row=context.rows[0];
  const described=await db.query<{description:string}>("SELECT description FROM post_media WHERE post_id=$1 AND description<>'' ORDER BY position",[postId]);
  const source={caption:post.caption??'',privateContext:post.private_context??'',collectionName:row?.collection_name??'',
   placeName:[row?.place_name,row?.parent_name].filter(Boolean).join(', '),domain:post.domain_id??'hair',
   mediaDescriptions:described.rows.map(item=>item.description),hashtags:post.hashtags??[],...(post.article_keywords?.length?{keywords:post.article_keywords as string[]}:{})};
  if(unnarrated)result=await writeArticle(enrichment,'',source);
  else{
   const narration=(await db.query<any>('SELECT * FROM media_assets WHERE id=$1',[post.narration_asset_id])).rows[0];
   if(!narration)throw new PermanentProcessingFailure('The narration for this post is no longer available.');
   // Words already made, or typed by staff, are used again instead of being paid for again. When only the author's own
   // are there, the recording is still heard once, so that the writer has both (M-105, M-233).
   const ready=await articleWords(db,postId);
   if(ready.originalId||(post.creator_transcript?transcribed:post.narration_transcript)){
    words=ready;
    result=await writeArticle(enrichment,ready.transcript,{...source,...(ready.correctedTranscript?{correctedTranscript:ready.correctedTranscript}:{})});
   }
   // Studio already heard that nobody speaks. Listening again would only cost again; the one time is counted here.
   else if((await db.query("SELECT 1 FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$1 AND payload->>'noSpeech'='yes' LIMIT 1",[post.narration_asset_id])).rows.length){
    result=nobodySpeaks();transcribed=true;
   }
   // Its author asked for the words in Studio and posted meanwhile: they are on their way, and paid for.
   else if((await db.query("SELECT 1 FROM jobs WHERE kind='transcribe-narration' AND payload->>'assetId'=$1 AND (status='running' OR (status='pending' AND payload->>'limitPauses' IS NULL)) AND created_at>now()-interval '30 minutes' LIMIT 1",[post.narration_asset_id])).rows.length)
    throw new WaitForDependency('Waiting for the words of the voice note.');
   else{result=await enrich(enrichment,await (options.readNarration??readRendition)(narration),narration.rendered_content_type||narration.content_type,source,async transcript=>{
    transcribed=true;
    // The words show on the post at once, also when the article then takes longer or fails (M-221).
    await withJobLease(db,job,async client=>{
     await keepOriginal(client,post.narration_asset_id,transcript,{model:enrichment!.labels?.transcribeModel});
     await client.query("UPDATE posts SET narration_transcript=coalesce(creator_transcript,narration_transcript,$2),updated_at=now() WHERE id=$1 AND status<>'deleted' AND article_status='writing'",[postId,transcript]);
     await client.query("UPDATE jobs SET payload=payload||'{\"transcribed\":\"yes\"}'::jsonb,updated_at=now() WHERE id=$1",[job.id]);
    });
    // The writer starts now. What its author corrected until this moment is in the article; anything later is not.
    words=await articleWords(db,postId);
    return words.correctedTranscript;
   });if(result.kind==='review'&&result.noSpeech)transcribed=true;}
  }
 }catch(error){
  // A provider outage retries; after the last attempt staff write the article instead.
  // A provider limit or empty credit waits and resumes; it never hands the article to staff.
  if(error instanceof ProviderLimitError||error instanceof WaitForDependency||error instanceof LostJobLease)throw error;
  if(job.attempts<3&&!(error instanceof PermanentProcessingFailure))throw error;
  result={kind:'review',transcript:null,message:'Automatic article writing was paused. The Matlao team will add the article.',usage:{inputTokens:0,outputTokens:0}};
 }
 await withJobLease(db,job,async client=>{
  const current=await client.query<{article_status:string|null;article:string|null;article_keywords:string[]|null;creator_locked_at:Date|null;version:number;status:string}>('SELECT article_status,article,article_keywords,creator_locked_at,version,status FROM posts WHERE id=$1 FOR UPDATE',[postId]);
  const live=current.rows[0];
  if(!live||live.article_status!=='writing')return;
  const kept=result.kind==='publish'&&live.status!=='deleted'&&!taken(live);
  // The cost ledger shown in admin settings. Estimates only; the provider bill is authoritative.
  const labels=enrichment?.labels;
  if(labels){
   const audioSeconds=unnarrated||!transcribed?0:Number((await client.query<{duration_seconds:string}>('SELECT duration_seconds FROM media_assets WHERE id=$1',[post.narration_asset_id])).rows[0]?.duration_seconds)||0;
   const usage={audioSeconds,...result.usage};
   await client.query(`INSERT INTO article_runs(post_id,outcome,transcribe_provider,transcribe_model,writer_provider,writer_model,audio_seconds,input_tokens,output_tokens,estimated_cost_usd)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,[postId,kept?'published':'review',labels.transcribeProvider,labels.transcribeModel,labels.writerProvider,labels.writerModel,
    usage.audioSeconds,usage.inputTokens,usage.outputTokens,articleCost(settings,labels.writerModel,usage)]);
  }
  // Deleted while the writer worked: its text is erased and must not come back (M-177).
  if(live.status==='deleted')return;
  // M-221: a voice note with no voice in it stays up, and its author is asked for a new one. Staff see the post among those without an article.
  if(result.kind==='review'&&result.noSpeech&&!live.article)await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'narration_unclear',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
   [randomUUID(),post.account_id,`post:${postId}:no-speech`,'We couldn’t hear you in your voice note','Your post is live, but nobody can be heard speaking in its voice note. Please post it again with a new recording: talk about your look as if to a friend. You can then delete this post.',postId]);
  // The creator's own transcript, when given in Studio (M-105), is the one shown with the recording.
 const transcript=unnarrated?null:result.transcript;
  // Someone wrote the article by hand while the writer worked: keep theirs.
  if(result.kind==='review'||!kept){
   const done=Boolean(live.article);
   await client.query(`UPDATE posts SET narration_transcript=coalesce(creator_transcript,narration_transcript,$2),article_status=$3,processing_message=$4,version=version+1,updated_at=now() WHERE id=$1`,
    [postId,transcript,done?'ready':'needs_staff',done||result.kind!=='review'?null:result.message]);
   return;
  }
  const version=live.version+1,keywords=live.article_keywords?.length?live.article_keywords:result.keywords; // Staff's own keywords stay.
  await client.query(`UPDATE posts SET narration_transcript=coalesce(creator_transcript,narration_transcript,$2),article=$3,article_origin='ai_assisted',article_keywords=$5,article_status='ready',processing_message=NULL,
   version=$4,updated_at=now() WHERE id=$1`,[postId,transcript,result.article,version,keywords]);
  await client.query("INSERT INTO article_versions(post_id,article,keywords,source,original_transcript_id,transcript_id) VALUES($1,$2,$3,'ai',$4,$5)",[postId,result.article,keywords,words?.originalId??null,words?.shownId??null]);
  await client.query("DELETE FROM platform_settings WHERE key='provider_limit'");
  await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'article_ready',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
   [randomUUID(),post.account_id,`post:${postId}:article:ai`,'Your article is ready','The AI-assisted article for your post is now live. Open the post to check it, then approve it or edit it.',postId]);
 });
}

/**
 * Staff asked for a new article (M-020). It is written from the stored transcript,
 * the post's own details and the staff keywords, never re-transcribed. The post
 * keeps its article if the writer cannot ground a new one, and nothing changes if
 * the creator approved or edited the article in the meantime. The creator can ask for
 * one too, after correcting the words (M-233); it then replaces the article they saw and no later one.
 */
export async function regenerateArticle(db:WorkerDatabase,job:Job,options:{enrichment?:Enrichment|null}={}) {
 const postId=job.payload.postId;
 const r=await db.query<any>(`SELECT p.*,c.name AS collection_name,pl.name AS place_name,pl.parent_name FROM posts p
  JOIN collections c ON c.id=p.collection_id JOIN places pl ON pl.id=p.place_id WHERE p.id=$1`,[postId]);
 const post=r.rows[0];
 if(!post||post.status==='deleted'||post.article_regeneration!=='pending')return;
 const finish=(state:'done'|'failed',message:string|null)=>withJobLease(db,job,client=>client.query('UPDATE posts SET article_regeneration=$2,article_regeneration_message=$3,updated_at=now() WHERE id=$1',[postId,state,message]));
 // Account managers keep editing rights on managed-account posts after their own lock (M-020).
 const managerRequest=async()=>Boolean(job.payload.requestedBy)&&(await db.query("SELECT 1 FROM accounts a JOIN staff_roles r ON r.identity_id=$2 AND r.role='account_manager' WHERE a.id=$1 AND a.managed",[post.account_id,job.payload.requestedBy])).rows.length>0;
 const byCreator=job.payload.byCreator==='yes';
 const exempt=byCreator||(post.creator_locked_at?await managerRequest():false);
 if(post.creator_locked_at&&!exempt){await finish('failed','The creator approved or edited this article, so it can no longer be regenerated.');return;}
 const stored=await db.query<{value:unknown}>("SELECT value FROM platform_settings WHERE key='articles'");
 const settings=storedArticleSettings(stored.rows[0]?.value);
 let enrichment:Enrichment|null;
 try{enrichment=options.enrichment!==undefined?options.enrichment:loadEnrichment((await aiEnvironment(db)).env,stored.rows.length?{writer:settings.writer,model:settings.models[settings.writer]}:undefined);}
 catch(error){if(error instanceof EnrichmentConfigurationError)throw new NeedsConfiguration(error.message);throw error;}
 if(!enrichment){await finish('failed','Automatic articles are turned off on the server.');return;}
 if(!(await loadAiControls(db)).controls.features.rewrites){await finish('failed','AI rewrites are turned off in admin AI settings.');return;}
 {const block=await aiBlock(db,'rewrites');if(block)throw new NeedsConfiguration(block);}
 const keywords:string[]=Array.isArray(job.payload.keywords)?job.payload.keywords:post.article_keywords??[];
 const words=await articleWords(db,postId);
 const result=await writeArticle(enrichment,words.transcript,{...(words.correctedTranscript?{correctedTranscript:words.correctedTranscript}:{}),caption:post.caption??'',privateContext:post.private_context??'',collectionName:post.collection_name??'',
  placeName:[post.place_name,post.parent_name].filter(Boolean).join(', '),domain:post.domain_id??'hair',keywords,
  mediaDescriptions:(await db.query<{description:string}>("SELECT description FROM post_media WHERE post_id=$1 AND description<>'' ORDER BY position",[postId])).rows.map(item=>item.description),hashtags:post.hashtags??[]});
 await withJobLease(db,job,async client=>{
  const current=await client.query<{version:number;article:string|null;creator_locked_at:Date|null;locked:string|null;article_regeneration:string|null;status:string}>('SELECT version,article,creator_locked_at,extract(epoch FROM creator_locked_at)::text AS locked,article_regeneration,status FROM posts WHERE id=$1 FOR UPDATE',[postId]);
  const live=current.rows[0];
  if(!live||live.article_regeneration!=='pending')return;
  if(live.creator_locked_at&&!exempt&&!(await managerRequest())){await client.query("UPDATE posts SET article_regeneration='failed',article_regeneration_message=$2 WHERE id=$1",[postId,'The creator approved or edited this article first.']);return;}
  // An article its creator wrote or approved while this one was being made is theirs, and stays.
  const overtaken=byCreator&&(((await client.query<{id:string}>('SELECT id FROM article_versions WHERE post_id=$1 ORDER BY created_at DESC,id DESC LIMIT 1',[postId])).rows[0]?.id??null)!==(job.payload.replaces??null)
   ||(live.locked??'')!==String(job.payload.lockedAt??''));
  const labels=enrichment.labels;
  if(labels)await client.query(`INSERT INTO article_runs(post_id,outcome,transcribe_provider,transcribe_model,writer_provider,writer_model,audio_seconds,input_tokens,output_tokens,estimated_cost_usd)
   VALUES($1,$2,'none','none',$3,$4,0,$5,$6,$7)`,[postId,result.kind==='publish'&&live.status!=='deleted'&&!overtaken?'published':'review',labels.writerProvider,labels.writerModel,result.usage.inputTokens,result.usage.outputTokens,
   articleCost(settings,labels.writerModel,{audioSeconds:0,...result.usage})]);
  if(live.status==='deleted')return;
  if(overtaken){await client.query("UPDATE posts SET article_regeneration='failed',article_regeneration_message=$2,updated_at=now() WHERE id=$1",[postId,'The article was changed while the new one was being written, so it was kept.']);return;}
  if(result.kind!=='publish'){
   await client.query("UPDATE posts SET article_regeneration='failed',article_regeneration_message=$2,updated_at=now() WHERE id=$1",[postId,'The AI writer could not write 300 supported words from this post. '+(live.article?'The current article is unchanged.':'It still has no article.')]);
   return;
  }
  const finalKeywords=Array.isArray(job.payload.keywords)?keywords:result.keywords;
  await client.query(`UPDATE posts SET article=$2,article_keywords=$3,article_origin='ai_assisted',article_edited_at=NULL,article_regeneration='done',article_regeneration_message=NULL,
   article_status='ready',processing_message=NULL,version=version+1,updated_at=now(),
   -- The creator has not read the new one yet, so it is theirs to approve again.
   creator_locked_at=CASE WHEN $4 THEN NULL ELSE creator_locked_at END WHERE id=$1`,[postId,result.article,finalKeywords,byCreator]);
  await client.query("INSERT INTO article_versions(post_id,article,keywords,source,actor_identity_id,original_transcript_id,transcript_id) VALUES($1,$2,$3,'regenerated',$4,$5,$6)",[postId,result.article,finalKeywords,job.payload.requestedBy??null,words.originalId,words.shownId]);
  if(byCreator)await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'article_ready',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
   [randomUUID(),post.account_id,`post:${postId}:article:${job.id}`,'Your new article is ready','The article was written again from your corrected words. Open the post to check it, then approve it or edit it.',postId]);
  // The first article of a post that had none: its author hears of it, as of any other first article.
  if(!live.article&&live.status==='published')await client.query(`INSERT INTO notifications(id,account_id,event_key,kind,title,body,post_id) VALUES($1,$2,$3,'article_ready',$4,$5,$6) ON CONFLICT(event_key) DO NOTHING`,
   [randomUUID(),post.account_id,`post:${postId}:article:ai`,'Your article is ready','The AI-assisted article for your post is now live. Open the post to check it, then approve it or edit it.',postId]);
  await client.query("DELETE FROM platform_settings WHERE key='provider_limit'");
 });
}

/**
 * Writes down a recording before it is on a post, when its creator asks for it in Studio (M-233).
 * Done once for a recording: the article is later written from the same text, and nothing is paid twice.
 */
export async function transcribeNarration(db:WorkerDatabase,job:Job,options:PublishOptions={}) {
 const assetId=job.payload.assetId;
 const narration=(await db.query<any>("SELECT * FROM media_assets WHERE id=$1 AND kind='audio' AND status='ready'",[assetId])).rows[0];
 if(!narration||(await db.query("SELECT 1 FROM transcript_versions WHERE asset_id=$1 AND source='ai'",[assetId])).rows.length)return;
 // Posted meanwhile, and its writer is listening now: one of the two is enough.
 if((await db.query("SELECT 1 FROM jobs j JOIN posts p ON p.id::text=j.payload->>'postId' WHERE j.kind='write-article' AND j.status='running' AND p.narration_asset_id=$1 LIMIT 1",[assetId])).rows.length)
  throw new WaitForDependency('Waiting for the article of this recording.');
 const stored=await db.query<{value:unknown}>("SELECT value FROM platform_settings WHERE key='articles'");
 const settings=storedArticleSettings(stored.rows[0]?.value);
 let enrichment:Enrichment|null;
 try{enrichment=options.enrichment!==undefined?options.enrichment:loadEnrichment((await aiEnvironment(db)).env,stored.rows.length?{writer:settings.writer,model:settings.models[settings.writer]}:undefined);}
 catch(error){if(error instanceof EnrichmentConfigurationError)throw new NeedsConfiguration(error.message);throw error;}
 // Turned off meanwhile: Studio then says that the words can be typed.
 if(!enrichment||await aiBlock(db,'articles'))return;
 const transcript=(await enrichment.transcribe(await (options.readNarration??readRendition)(narration),narration.rendered_content_type||narration.content_type)).trim();
 await withJobLease(db,job,async client=>{
  if(!hasSpeech(transcript)){await client.query("UPDATE jobs SET payload=payload||'{\"noSpeech\":\"yes\"}'::jsonb WHERE id=$1",[job.id]);return;}
  await keepOriginal(client,assetId,transcript,{model:enrichment!.labels?.transcribeModel,costUsd:articleCost(settings,'',{audioSeconds:Number(narration.duration_seconds)||0,inputTokens:0,outputTokens:0})});
 });
}

/** Minutes to wait before trying a paused job again: 5, 10, 20, then every 30. */
export function limitBackoffMinutes(pauses:number){return Math.min(30,5*2**Math.max(0,pauses));}

/** Alerts for permanent failures and crashes (M-067): the server's webhook when set, and the people named in Admin › Alerts (M-172). */
let workerAlerts:Alerts|undefined;
function defaultAlerts(){return workerAlerts??=new Alerts();}
export type JobObserver={log?:LogWriter;alerts?:Alerts;reporter?:ErrorReporter};

/** This many files refused within an hour is no longer a coincidence: something of ours may refuse good files. */
const REFUSED_FILES_ALERT=3;
const REFUSAL_WINDOW_MS=60*60*1000;
/** One refused file emails nobody; several within an hour send one alert (M-172). Call after the refusal is saved. */
async function alertRefusals(db:WorkerDatabase,job:Job,reason:string,alerts:Alerts){
 const found=await db.query<{n:number}>(`SELECT count(*)::int AS n FROM jobs WHERE kind=$1 AND status='failed'
  AND last_error LIKE 'file\\_refused:%' AND updated_at>now()-interval '1 hour'`,[job.kind]);
 const n=Number(found.rows[0]?.n??0);
 if(n<REFUSED_FILES_ALERT)return;
 await alerts.send('worker:refused-files',`Matlao refused ${n} ${job.kind==='publish-post'?'posts because of their files':'uploaded files'} in the last hour. One is normal, such as a silent recording; several can mean a fault. Last reason: ${reason} Job ${job.id}, revision ${revision()}.`,REFUSAL_WINDOW_MS);
}

export async function failJob(db:WorkerDatabase,job:Job,error:unknown,observe:JobObserver={}):Promise<void> {
 if(error instanceof LostJobLease)return;
 if(error instanceof DailyAiCapReached){
  // Not a failure: no attempt is used and the post stays "writing" until tomorrow (UTC).
  try{
   await withJobLease(db,job,client=>client.query(`UPDATE jobs SET status='pending',last_error=$2,locked_until=NULL,attempts=greatest(attempts-1,0),
    available_at=$3,updated_at=now() WHERE id=$1`,[job.id,`daily_ai_cap: ${error.message} Job ${job.id}.`,nextUtcDay().toISOString()]));
  }catch(failure){if(!(failure instanceof LostJobLease))throw failure;}
  return;
 }
 if(error instanceof ProviderLimitError){
  // Rate limit, overload or no credit: keep the job, do not use an attempt, and try
  // again later. It resumes by itself once the provider accepts requests (M-027).
  const pauses=Number((job.payload as Record<string,unknown>).limitPauses??0);
  try{
   await withJobLease(db,job,async client=>{
    await client.query(`UPDATE jobs SET status='pending',last_error=$2,locked_until=NULL,attempts=greatest(attempts-1,0),
     available_at=now()+make_interval(mins=>$3),payload=payload||jsonb_build_object('limitPauses',$4::int),updated_at=now() WHERE id=$1`,
     [job.id,`provider_limit: ${error.message} Job ${job.id}.`,limitBackoffMinutes(pauses),pauses+1]);
    await client.query(`INSERT INTO platform_settings(key,value) VALUES('provider_limit',$1::jsonb)
     ON CONFLICT(key) DO UPDATE SET value=jsonb_build_object('provider',$2::text,'reason',$3::text,'message',$4::text,'since',coalesce(platform_settings.value->>'since',$5::text),'lastSeen',$5::text),version=platform_settings.version+1,updated_at=now()`,
     [JSON.stringify({provider:error.provider,reason:error.reason,message:error.message,since:new Date().toISOString(),lastSeen:new Date().toISOString()}),error.provider,error.reason,error.message,new Date().toISOString()]);
   });
  }catch(failure){if(!(failure instanceof LostJobLease))throw failure;}
  return;
 }
 const waiting=error instanceof WaitForDependency,blocked=error instanceof NeedsConfiguration;
 const refused=error instanceof FileRefused||error instanceof UnusableMedia;
 const permanent=error instanceof PermanentProcessingFailure;
 const failed=!waiting&&!blocked&&(permanent||job.attempts>=3);
 const category=waiting?'dependency_wait':blocked?'configuration_required':refused?'file_refused':permanent?'invalid_media':
  error instanceof Error && error.name==='AbortError'?'storage_timeout':'processing_error';
 const detail=blocked||waiting||permanent||refused?(error as Error).message:'Processing failed. An operator can inspect the job reference.';
 const message=`${category}: ${detail} Job ${job.id}.`;
 // M-067: one JSON line for each failure, block or permanent failure; a dependency wait is routine.
 if(!waiting){
  const log=observe.log??(fields=>logEvent(fields));
  const errorName=error instanceof Error?error.name:typeof error;
  log({level:failed&&!refused?'error':'warn',event:failed?'job_failed_permanently':blocked?'job_blocked':'job_failed',jobId:job.id,kind:job.kind,attempts:job.attempts,
   category,error:scrub(errorName,60),message:scrub(error instanceof Error?(error.cause instanceof Error?error.cause:error).message:'',200),revision:revision()});
  if(failed&&!refused)void (observe.reporter??errorReporter()).capture(error,{source:'worker',kind:job.kind});
  if(failed&&!refused)void (observe.alerts??defaultAlerts()).send(`worker:failed:${job.kind}:${category}`,
   `Matlao worker: a ${job.kind} job failed permanently after ${job.attempts} attempt${job.attempts===1?'':'s'} (${category}). Job ${job.id}, revision ${revision()}.`);
 }
 try {
  await withJobLease(db,job,async client=>{
   await client.query("UPDATE jobs SET status=$2,last_error=$3,locked_until=NULL,available_at=now()+interval '15 seconds',attempts=CASE WHEN $4 THEN greatest(attempts-1,0) ELSE attempts END,updated_at=now() WHERE id=$1",[job.id,waiting?'pending':blocked?'blocked':failed?'failed':'pending',message,waiting]);
   if(failed&&job.kind==='generate-image')await client.query("UPDATE media_assets SET status='failed',updated_at=now() WHERE id=$1 AND status='pending'",[job.payload.assetId]);
   if(failed&&job.kind==='process-media')await client.query("UPDATE media_assets SET status='failed',updated_at=now() WHERE id=$1 AND status IN('uploaded','processing')",[job.payload.assetId]);
   // A blocked job waits and resumes by itself (missing key, feature off, budget spent),
   // so its post keeps waiting instead of being handed to staff or marked failed.
   if(failed&&job.kind==='regenerate-article')await client.query("UPDATE posts SET article_regeneration='failed',article_regeneration_message=$2 WHERE id=$1 AND article_regeneration='pending'",[job.payload.postId,'Regeneration failed: '+detail]);
   if(blocked&&job.kind==='regenerate-article')await client.query("UPDATE posts SET article_regeneration_message=$2 WHERE id=$1 AND article_regeneration='pending'",[job.payload.postId,'Waiting: '+detail]);
   if(failed&&job.kind==='write-article')await client.query("UPDATE posts SET article_status='needs_staff',processing_message=$2,updated_at=now() WHERE id=$1 AND article_status='writing'",[job.payload.postId,'Automatic article writing was paused. The Matlao team will add the article.']);
   if(failed&&job.kind==='publish-post')await client.query("UPDATE posts SET status='failed',processing_message=$2,updated_at=now() WHERE id=$1 AND status IN('processing','draft')",[job.payload.postId,detail+' Job '+job.id+'.']);
  });
  if(failed&&refused)void alertRefusals(db,job,detail,observe.alerts??defaultAlerts()).catch(()=>process.stderr.write('Refused files could not be counted.\n'));
 }catch(failure){if(!(failure instanceof LostJobLease))throw failure;}
}

/**
 * Tells admin settings which article services this worker can reach. Only yes/no
 * flags are stored; keys never leave the worker's environment (M-019).
 */
export async function reportArticleServices(db:WorkerDatabase,base:NodeJS.ProcessEnv=process.env) {
 // M-046: values an admin saved in Matlao win over the server's; the report says which applies.
 const ai=await aiEnvironment(db,base);const env=ai.env;
 const status={autoArticles:env.MATLAO_AUTO_ARTICLES==='true',transcription:Boolean(env.OPENAI_API_KEY?.trim()),
  writers:{openai:Boolean(env.OPENAI_API_KEY?.trim()),anthropic:Boolean(env.ANTHROPIC_API_KEY?.trim())},
  sources:ai.sources,server:ai.server,unreadable:ai.unreadable,settingsKey:settingsKey(base)!==null,reportedAt:new Date().toISOString()};
 await db.query(`INSERT INTO platform_settings(key,value) VALUES('article_worker',$1::jsonb)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_at=now()`,[JSON.stringify(status)]);
}

/**
 * Jobs blocked by missing settings (for example a key not yet set) are tried again
 * every few minutes, so they resume on their own once the operator fixes the server.
 */
export async function resumeBlockedJobs(db:WorkerDatabase){
 const resumed=await db.query("UPDATE jobs SET status='pending',available_at=now(),updated_at=now() WHERE status='blocked' AND kind IN('publish-post','write-article','regenerate-article','generate-image') AND updated_at<now()-interval '5 minutes'");
 return resumed.rowCount??0;
}

/** Checks the place sources once: harmless changes are applied, the rest waits for staff (M-092, M-239). A failed download fails the run; the weekly check tries again a day later. */
async function importPlaces(db:DatabaseService,job:Job){
 const runId=String((job.payload as {runId?:unknown}|null)?.runId??'');
 const run=await db.query<{status:string}>('SELECT status FROM place_import_runs WHERE id=$1',[runId]);
 if(run.rows[0]?.status!=='running')return;
 try{await stagePlacesImport(db,((url:string)=>fetch(url,{headers:{'user-agent':'Matlao place import (weekly)'}})) as Fetcher,runId);}
 catch(error){throw new PermanentProcessingFailure(`Place import failed: ${error instanceof Error?error.message:'unknown error'}`.slice(0,300));}
 const waits=(await db.query<{counts:Record<string,number>;whole:string|null}>("SELECT counts,reasons->>'whole' AS whole FROM place_import_runs WHERE status='ready' ORDER BY created_at DESC LIMIT 1")).rows[0];
 if(!waits||waits.whole==='off')return;
 const n=(key:string)=>Number(waits.counts[key]??0);
 void defaultAlerts().send('places:waiting',`Matlao places: ${n('add')} new, ${n('update')} changed and ${n('retire')} removed places wait for a decision in Admin › Places.${waits.whole==='check'?' They could not be applied safely by themselves.':''}`);
}

/** Job kinds that wait on an AI service, often for minutes (M-116). */
export const AI_JOB_KINDS=['write-article','regenerate-article','generate-image','transcribe-narration'];
export type WorkerLane={name:'ai'|'media';kinds:string[]|null;excluded:string[]|null;size:number};
/**
 * Worker lanes (M-116): AI jobs in one, everything else (media, publishing, imports) in the
 * other. WORKER_AI_CONCURRENCY and WORKER_MEDIA_CONCURRENCY set how many jobs of each run at once.
 * Media work runs ffmpeg with two threads per job, so its default stays at one per two CPUs.
 */
export function workerLanes(env:NodeJS.ProcessEnv=process.env):WorkerLane[]{
 const size=(value:string|undefined,fallback:number,max:number)=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=1?Math.min(n,max):fallback;};
 return [
  {name:'ai',kinds:AI_JOB_KINDS,excluded:null,size:size(env.WORKER_AI_CONCURRENCY,4,32)},
  {name:'media',kinds:null,excluded:AI_JOB_KINDS,size:size(env.WORKER_MEDIA_CONCURRENCY,1,16)},
 ];
}
/** Claims and runs one job of the lane. False when none was due. */
export async function runNextJob(db:DatabaseService,lane:Pick<WorkerLane,'kinds'|'excluded'>):Promise<boolean>{
 const lease=randomUUID();
 const claimed=await db.query<Job>(`UPDATE jobs SET status='running',attempts=attempts+1,lease_token=$1,locked_until=now()+interval '6 minutes',updated_at=now()
 WHERE id=(SELECT id FROM jobs WHERE ((status='pending' AND available_at<=now()) OR (status='running' AND locked_until<now()))
  AND ($2::text[] IS NULL OR kind=ANY($2::text[])) AND ($3::text[] IS NULL OR NOT kind=ANY($3::text[]))
  ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
 RETURNING *`,[lease,lane.kinds,lane.excluded]);
 const job=claimed.rows[0];
 if(!job)return false;
 // Keep the lease while a long job runs (AI writing can take several minutes), so it is
 // never reclaimed and paid for twice (M-071). Stops as soon as the job settles.
 const heartbeat=setInterval(()=>{db.query("UPDATE jobs SET locked_until=now()+interval '6 minutes' WHERE id=$1 AND lease_token=$2 AND status='running'",[job.id,job.lease_token]).catch(()=>{});},60000);
 try {
  if(job.attempts>3)throw new PermanentProcessingFailure('Processing stopped after repeated interrupted attempts. Please contact support with the job reference.');
  if(job.kind==='process-media')await processMedia(db,job);
  else if(job.kind==='publish-post')await publishPost(db,job);
  else if(job.kind==='write-article')await writeLiveArticle(db,job);
  else if(job.kind==='regenerate-article')await regenerateArticle(db,job);
  else if(job.kind==='generate-image')await generateImage(db,job);
  else if(job.kind==='transcribe-narration')await transcribeNarration(db,job);
  else if(job.kind==='small-rendition')await makeSmallRendition(db,job);
  else if(job.kind==='share-rendition')await makeShareRendition(db,job);
  else if(job.kind==='waveform')await makeWaveform(db,job);
  else if(job.kind==='places-import')await importPlaces(db,job);
  else throw new NeedsConfiguration('This job kind has no configured handler.');
  await withJobLease(db,job,client=>client.query("UPDATE jobs SET status='completed',locked_until=NULL,last_error=NULL,updated_at=now() WHERE id=$1",[job.id]));
 }catch(error){
  await failJob(db,job,error).catch(()=>process.stderr.write('Job outcome could not be persisted; its lease will expire.\n'));
 }finally{clearInterval(heartbeat);}
 return true;
}

async function runWorker() {
 const app=await NestFactory.createApplicationContext(WorkerModule,{logger:['error','warn']});
 const db=app.get(DatabaseService);
  let stopping=false,nextSweep=0,nextBilling=0,nextPush=0,nextJobPrune=0;
  const billing=new BillingService(db);
  const paystackProblem=paystackStartupProblem();
  if(paystackProblem) process.stderr.write(JSON.stringify({time:new Date().toISOString(),level:'error',event:'paystack_refused',reason:paystackProblem})+'\n');
  const medusaPlans=medusaPlansStartupProblem();
  if(medusaPlans) process.stderr.write(JSON.stringify({time:new Date().toISOString(),level:'error',event:'medusa_plans_refused',reason:medusaPlans})+'\n');
  const shop=new ShopService(db,billing);
  const shopSaves=new ShopSaves(db,shop);
  const productRequests=new ProductRequests(db,shop);
  const purchasing=new Purchasing(db,productRequests);
  const promotions=new PromotionService(db,billing,null);
  const bookings=new BookingService(db,null);
  const visitReviews=new VisitReviews(db,new ContentReviewService(db));
  const ads=new AdsService(db);
  const wallet=new WalletService(db,billing);
  const intelligence=new IntelligenceService(db);
  const mail=smtpSender();
 workerAlerts=new Alerts({relay:alertRelay(db)});
 const stopWatch=startWatch(db,'worker',()=>logEvent({level:'warn',event:'watch_failed'}));
 await reportArticleServices(db).catch(()=>process.stderr.write('Article service status could not be recorded.\n'));
 const stop=()=>{stopping=true;};
 process.on('SIGTERM',stop);process.on('SIGINT',stop);
 const requestedPoll=Number(process.env.WORKER_POLL_MS||2000);
 const poll=Number.isSafeInteger(requestedPoll)?Math.max(250,Math.min(10000,requestedPoll)):2000;
 // M-166: removals are copied outside the database, and a database put back from an older backup
 // removes them again. It is tried once before the jobs start; if the storage is down the worker
 // goes on, but deletes no account until it has worked: an old copy does not know who cancelled.
 const removals=storageConfigured()?new RemovalKeeper(db,removalStore(storageClient(),process.env.B2_BUCKET!,process.env.APP_ORIGIN),result=>{
  logEvent({level:result.failed?'error':'warn',event:'removals_applied_again',...result,revision:revision()});
  void defaultAlerts().send('removals:applied',`Matlao worker: this database is older than the record of removals, so it looks like a restored backup. Removed again: ${result.applied}. Not possible: ${result.failed}. Revision ${revision()}.`);
 }):null;
 let removalFailures=0;
 const keepRemovals=async():Promise<boolean>=>{
  if(!removals)return true;
  try{await removals.tick();removalFailures=0;return true;}
  catch(error){
   logEvent({level:'error',event:'removals_not_kept',message:scrub(error instanceof Error?error.message:'',200),revision:revision()});
   // A short storage outage is normal. Ten minutes is not.
   if(++removalFailures>=10)void defaultAlerts().send('removals:failed',`Matlao worker: removals could not be copied outside the database for ${removalFailures} tries. Account deletions wait. Revision ${revision()}.`);
   return false;
  }
 };
 await keepRemovals();
 // M-116: jobs run in lanes, so a slow AI article never holds up photos and recordings,
 // and each lane can work on several jobs at once. Sweeps and pushes stay on this loop.
 const laneRuns=workerLanes().flatMap(lane=>Array.from({length:lane.size},()=>(async()=>{
  while(!stopping){
   const ran=await runNextJob(db,lane).catch(()=>{process.stderr.write('A job could not be claimed.\n');return false;});
   if(!ran)await new Promise(resolve=>setTimeout(resolve,poll));
  }
 })()));
 // M-118: public renditions copied to R2 and removed again when they stop being public. Off
 // (and nothing queued by the 0071 triggers) unless the R2 settings are present.
 const edge=edgeConfig();
 await recordEdgeState(db,Boolean(edge&&storageConfigured())).catch(()=>process.stderr.write('Media edge state could not be recorded.\n'));
 const edgeRun=edge&&storageConfigured()?(async()=>{
  const store=r2PlacementStore(edge),source={s3:storageClient(),bucket:process.env.B2_BUCKET!};
  const batch=Math.max(10,Math.min(1000,Number(process.env.MATLAO_MEDIA_BACKFILL_BATCH)||200));
  let nextRetry=0;
  while(!stopping){
   const done=await runPlacementChecks(db,store,source).catch(()=>{process.stderr.write('Media edge checks failed.\n');return {checked:0,failed:1};});
   if(Date.now()>=nextRetry){await store.retry(db).catch(()=>process.stderr.write('Media edge deletes could not be retried.\n'));nextRetry=Date.now()+60000;}
   const queued=done.checked||done.failed?0:await backfillPlacements(db,batch).catch(()=>{process.stderr.write('Media edge backfill failed.\n');return 0;});
   if(!done.checked&&!queued)await new Promise(resolve=>setTimeout(resolve,3000));
  }
 })():Promise.resolve();
 try {while(!stopping) {
 if(Date.now()>=nextSweep){
  await expirePendingUploads(db).catch(()=>process.stderr.write('Pending-upload expiry sweep failed.\n'));
  // A heartbeat for the admin settings page: when the worker was last seen and with which keys.
  await reportArticleServices(db).catch(()=>process.stderr.write('Article service status could not be recorded.\n'));
  await resumeBlockedJobs(db).catch(()=>process.stderr.write('Blocked jobs could not be resumed.\n'));
  await queueSmallRenditions(db).catch(()=>process.stderr.write('Small renditions could not be queued.\n'));
  await queueShareRenditions(db).catch(()=>process.stderr.write('Link-preview images could not be queued.\n'));
  await queueWaveforms(db).catch(()=>process.stderr.write('Waveforms could not be queued.\n'));
  // Accounts whose 30 days to change their mind have passed (M-063). Files go after commit.
  // Per-account write limit counts whose window has passed (M-065).
  await pruneWriteLimits(db).catch(()=>process.stderr.write('Write limit counts could not be pruned.\n'));
  // First the record of removals (M-166); a deletion waits while that cannot be read.
  if(await keepRemovals())await purgeDueAccounts(db).then(async done=>{if(!storageConfigured())return;const s3=storageClient();for(const {keys} of done)await deleteStoredObjects(db,s3,keys);}).catch(()=>process.stderr.write('Account deletions could not be completed.\n'));
  // Stored files whose delete failed earlier (M-071).
  if(storageConfigured())await retryStorageDeletions(db,storageClient()).catch(()=>process.stderr.write('Stored file deletes could not be retried.\n'));
  // Weekly place import from GeoNames and CountryStateCity, staged for staff (M-092).
  await db.transaction(client=>queueWeeklyPlacesImport(client)).catch(()=>process.stderr.write('Place import could not be queued.\n'));
  // Waitlist invites by email at each person's random time (M-104), plus a yes/no for Admin › Invites.
  await db.query(`INSERT INTO platform_settings(key,value) VALUES('mailer',$1::jsonb)
   ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_at=now()`,[JSON.stringify({ready:mailerReady(),reportedAt:new Date().toISOString()})]).catch(()=>process.stderr.write('Mail status could not be recorded.\n'));
  await sendDueWaitlistInvites(db,{send:mail,origin:process.env.APP_ORIGIN}).catch(()=>process.stderr.write('Waitlist invites could not be sent.\n'));
  // Staff's answers to visitors who wrote from Contact Matlao (M-146).
  await sendDueContactAnswers(db,{send:mail,origin:process.env.APP_ORIGIN}).catch(()=>process.stderr.write('Contact answers could not be emailed.\n'));
  // One email once the payment of a shop order is confirmed (M-224).
  await sendDueOrderEmails(db,{send:mail,origin:process.env.APP_ORIGIN}).catch(()=>process.stderr.write('Order emails could not be sent.\n'));
  // Daily published-price check, only when an admin turned it on (M-032).
  await dailyPriceCheck(db).catch(()=>process.stderr.write('Daily price check failed.\n'));
  // Renewal reminders, grace, move to Free and waiting WooCommerce orders (M-052).
  // A check that keeps failing is told to staff (M-172).
  if(Date.now()>=nextBilling){
   for(const [name,work,note] of [
    ['money:plans',()=>billing.runCycle(),'Billing cycle failed.'],['money:shop',()=>shop.tick(),'Shop payment check failed.'],
    ['money:promote',()=>promotions.tick(),'Promotion cycle failed.'],['money:ads',()=>ads.tick(),'Ads cycle failed.'],
    ['money:wallet',()=>wallet.tick(),'Wallet top-up check failed.'],['money:data-plans',()=>intelligence.tick(),'Data & Intelligence cycle failed.'],
    ['money:bookings',()=>bookings.tick(),'Booking check failed.'],
    // Daily exchange rates for prices in other currencies, and a word when one is too old (M-214).
    ['money:rates',()=>dailyRateCheck(db),'Exchange rate check failed.'],
   ] as [string,()=>Promise<unknown>,string][])await reported(db,name,work,()=>process.stderr.write(note+'\n'));
   // After the bookings, so a visit just reported or refunded is not asked about (M-201).
   await visitReviews.tick().catch(()=>process.stderr.write('Questions after a visit failed.\n'));
   await shopSaves.tick().catch(()=>process.stderr.write('Saved product notices failed.\n'));
   await productRequests.tick().catch(()=>process.stderr.write('Product request notices failed.\n'));
   // After the notices, so purchasing hears of an arrival only once its people were told (M-184).
   await reported(db,'shop:purchasing',()=>purchasing.tick(),()=>process.stderr.write('Purchasing lines failed.\n'));
   nextBilling=Date.now()+300000;
  }
  // Finished jobs older than 30 days, hourly and in small batches. Media processing history
  // stays: upload recovery reads it (M-071).
  if(Date.now()>=nextJobPrune){await db.query("DELETE FROM jobs WHERE id IN (SELECT id FROM jobs WHERE status='completed' AND kind<>'process-media' AND updated_at<now()-interval '30 days' LIMIT 5000)").catch(()=>process.stderr.write('Old jobs could not be pruned.\n'));await pruneAnalytics(db).catch(()=>process.stderr.write('Old analytics events could not be pruned.\n'));await pruneSurveyAnswers(db).catch(()=>process.stderr.write('Old quick-question answers could not be pruned.\n'));await reported(db,'erase-text',()=>eraseOldText(db),()=>process.stderr.write('Deleted text could not be erased.\n'));await pruneContactMessages(db).catch(()=>process.stderr.write('Old contact messages could not be pruned.\n'));nextJobPrune=Date.now()+3600000;}
  // M-172: the heartbeat above runs on its own, so this says that the round itself still turns.
  await signal(db,'worker-loop','ok',{expectMinutes:20});
  nextSweep=Date.now()+60000;
 }
 // Notifications on phones and computers (M-061): every 15 seconds.
 if(Date.now()>=nextPush){
  await deliverPushes(db).catch(()=>process.stderr.write('Push notifications could not be sent.\n'));
  nextPush=Date.now()+15000;
 }
 await new Promise(resolve=>setTimeout(resolve,Math.min(poll,1000)));
 }
 await Promise.all([...laneRuns,edgeRun]);
 }finally{stopping=true;stopWatch();await Promise.allSettled([...laneRuns,edgeRun]);process.off('SIGTERM',stop);process.off('SIGINT',stop);await app.close();}
}
/** Logs and alerts when the worker loop itself stops on an error, then lets it exit (Compose restarts it). */
export async function reportWorkerCrash(error:unknown,observe:JobObserver={}){
 const errorName=error instanceof Error?error.name:typeof error;
 (observe.log??(fields=>logEvent(fields)))({level:'fatal',event:'worker_crashed',error:scrub(errorName,60),message:scrub(error instanceof Error?error.message:'',200),revision:revision()});
 await (observe.reporter??errorReporter()).capture(error,{source:'worker',kind:'crash'});
 await (observe.alerts??defaultAlerts()).send('worker:crashed',`Matlao worker stopped on an unexpected error (${scrub(errorName,60)}), revision ${revision()}. Compose restarts it; check the worker logs.`);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await runWorker().catch(async error=>{await reportWorkerCrash(error);throw error;});

