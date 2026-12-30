import {deleteStoredObjects} from './storage-deletions.js';
import {deactivatedAmong,refuseWhileHeld} from './content/deactivation.js';
import { BadRequestException, Body, ConflictException, Controller, Delete, Get, HttpException, Injectable, Module, NotFoundException, Param, Patch, Post, Query, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client, type HeadObjectCommandOutput } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { DatabaseService, type SqlClient } from './database.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthService } from './auth/auth.service.js';
import { canReadAsset, checkStoredLength, validateUpload } from './media-policy.js';
import { encodeCursor, parseCursor, type FeedCursor } from './content/content.policy.js';
import { allowance, loadSettings } from './billing/plan-settings.js';
import { enforceWriteLimit } from './content/write-limits.js';
import { cachedObject, mediaCacheConfig } from './media-cache.js';
import { edgeAddressFor, edgeConfig } from './media-edge.js';
import { checkSharedPeople, linkKey, newLinkToken, parseSharedIds, parseVisibility, postSeenSql, privacyView, replaceShares, requirePlanFor, sharedPeople } from './content/privacy.js';
// M-037: a post's own privacy decides who may load its media.
const POST_SEEN=postSeenSql('$2::uuid','$4::text');
/** Whether a viewer ($2, optional) may see the asset ($1) through a public use; $3 is its owner, $4 a post link key. */
// The plan lists below are fixed plan ids that admins cannot rename or remove; see PLANS in billing/plan-settings.ts.
export const PUBLIC_REF_SQL=`SELECT EXISTS (
    SELECT 1 FROM account_blocks b
    WHERE $2::uuid IS NOT NULL
     AND ((b.blocker_account_id=$3::uuid AND b.blocked_account_id=$2)
      OR (b.blocker_account_id=$2 AND b.blocked_account_id=$3::uuid))
   ) AS blocked,(
   EXISTS(
    SELECT 1 FROM post_media m JOIN posts p ON p.id=m.post_id WHERE m.asset_id=$1 AND p.status='published' AND ${POST_SEEN}
    UNION ALL SELECT 1 FROM posts p WHERE p.narration_asset_id=$1 AND p.status='published' AND p.narration_visibility='public' AND ${POST_SEEN}
    UNION ALL SELECT 1 FROM offering_media om JOIN content_offerings o ON o.id=om.offering_id
     JOIN accounts owner ON owner.id=o.account_id
     WHERE om.asset_id=$1 AND o.status='active' AND (owner.deactivated_at IS NULL OR owner.id=$2::uuid)
      AND (o.kind='product' OR matlao_service_shown(owner.plan,o.id,o.account_id))
      AND (om.kind='image' OR owner.plan IN ('Pro','Max','Ultra'))
    UNION ALL SELECT 1 FROM accounts portrait
     WHERE portrait.portrait_asset_id=$1 AND portrait.id=$3::uuid AND portrait.profile_status='visible'
   )
   AND NOT EXISTS (
    SELECT 1 FROM account_blocks b
    WHERE $2::uuid IS NOT NULL
     AND ((b.blocker_account_id=$3::uuid AND b.blocked_account_id=$2)
      OR (b.blocker_account_id=$2 AND b.blocked_account_id=$3::uuid))
   )
  ) AS allowed`;
/** Public photos stay in the viewer's browser for a day (owner decision M-059, 12 December 2026). */
export const PUBLIC_PHOTO_MAX_AGE=86400;

/**
 * Cache headers for a media read. A public photo's redirect is kept for a day and its signed link
 * lives two days, so a kept redirect never points at an expired link. Everything else is never kept.
 */
export function mediaCaching(publicPhoto:boolean){
 return publicPhoto
  ?{redirect:`private, max-age=${PUBLIC_PHOTO_MAX_AGE}`,object:`private, max-age=${PUBLIC_PHOTO_MAX_AGE}, immutable`,linkSeconds:PUBLIC_PHOTO_MAX_AGE*2}
  :{redirect:'private, no-store',object:'private, no-store',linkSeconds:60};
}

export interface Asset {
 id:string;account_id:string;kind:'image'|'video'|'audio';status:string;file_name:string;object_key:string;original_version_id?:string|null;upload_key:string;derivative_key:string|null;content_type:string;rendered_content_type:string|null;byte_length:string|number;duration_seconds:string|number|null;upload_expires_at:Date;
 visibility?:string;shared_with_account_id?:string|null;link_token?:string|null;privacy_from?:string;source?:string|null;
}
type OwnedAsset=Asset&{created_at:Date|string;has_processing_history:boolean;used_as_narration:boolean};
const linkParam=linkKey;
type UploadPermission={id:string;uploadUrl:string;headers:Record<string,string>;expiresInSeconds:number};
function recoverable(a:Asset,hasProcessingHistory:boolean):boolean {
 return !hasProcessingHistory&&!a.derivative_key&&a.duration_seconds===null&&
  (a.status==='pending'||a.status==='failed'&&new Date(a.upload_expires_at).getTime()<=Date.now());
}
async function headStoredObject(s3:S3Client,key:string):Promise<HeadObjectCommandOutput|null> {
 try{return await s3.send(new HeadObjectCommand({Bucket:process.env.B2_BUCKET,Key:key}),{abortSignal:AbortSignal.timeout(10000)});}
 catch(error){
  // A denied or interrupted check does not establish that a private object is absent.
  if(error&&typeof error==='object'&&'$metadata' in error&&(error.$metadata as {httpStatusCode?:number})?.httpStatusCode===404)return null;
  throw new ServiceUnavailableException('We could not check the saved upload. Please resume it again shortly.');
 }
}
async function signUpload(s3:S3Client,a:Asset):Promise<UploadPermission> {
 const uploadUrl=await getSignedUrl(s3,new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.upload_key,ContentType:a.content_type,ContentLength:Number(a.byte_length)}),{expiresIn:600});
 return {id:a.id,uploadUrl,headers:{'Content-Type':a.content_type},expiresInSeconds:600};
}
export function storageConfigured():boolean { return ['B2_ENDPOINT','B2_REGION','B2_BUCKET','B2_ACCESS_KEY_ID','B2_SECRET_ACCESS_KEY'].every(k=>Boolean(process.env[k])); }
export function storageClient():S3Client {
 if(!storageConfigured())throw new ServiceUnavailableException('Media storage is being connected.');
 const endpoint=new URL(process.env.B2_ENDPOINT!);
 if(endpoint.protocol!=='https:' && process.env.NODE_ENV==='production')throw new Error('B2 endpoint must be HTTPS');
 return new S3Client({endpoint:endpoint.toString(),region:process.env.B2_REGION,forcePathStyle:true,credentials:{accessKeyId:process.env.B2_ACCESS_KEY_ID!,secretAccessKey:process.env.B2_SECRET_ACCESS_KEY!},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
}
export function assetDto(a:Asset) {
 return {id:a.id,kind:a.kind,status:a.status,fileName:a.file_name,contentType:a.rendered_content_type||a.content_type,byteLength:Number(a.byte_length),durationSeconds:a.duration_seconds===null?null:Number(a.duration_seconds),url:a.status==='ready'?'/api/media/'+a.id+'/content':undefined};
}
function uuid(value:string):string { if(typeof value!=='string'||!/^[a-f\d]{8}-[a-f\d]{4}-[1-8][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(value))throw new NotFoundException();return value; }
/** Library organisation: type, in use or not, file-name search and order. */
export function libraryFilters(query:Record<string,unknown>) {
 const pick=(value:unknown,allowed:string[],label:string)=>{
  if(value===undefined||value===null||value===''||value==='all')return null;
  if(typeof value!=='string'||!allowed.includes(value))throw new BadRequestException(label+' is not recognised.');
  return value;
 };
 const kind=pick(query.kind,['image','video','audio'],'File type');
 const use=pick(query.use,['used','unused'],'Use filter');
 const sort=pick(query.sort,['newest','oldest'],'Order');
 if(query.q!==undefined&&typeof query.q!=='string')throw new BadRequestException('Search must be text.');
 const q=typeof query.q==='string'?query.q.trim().toLowerCase().slice(0,80):'';
 return {kind,use,oldest:sort==='oldest',pattern:q?'%'+q.replace(/[\\%_]/g,c=>'\\'+c)+'%':null};
}
@Injectable()
export class MediaService {
 constructor(private readonly db:DatabaseService,private readonly auth:AuthService){}
 async list(req:Request,cursorValue?:string,query:Record<string,unknown>={}) {
  const actor=await this.auth.requireAccount(req);
  // Pages of 200, newest first by default; the cursor is the last file's time and ID.
  let cursor:FeedCursor|null;
  try{cursor=parseCursor(cursorValue);}catch(error){throw new BadRequestException((error as Error).message);}
  const filters=libraryFilters(query);
  // A narration belongs to one post (M-015). Studio offers only unused recordings.
  const result=await this.db.query<OwnedAsset>(`SELECT * FROM (SELECT m.*,EXISTS(SELECT 1 FROM jobs j WHERE j.kind='process-media' AND j.payload->>'assetId'=m.id::text) AS has_processing_history,
   EXISTS(SELECT 1 FROM posts p WHERE p.narration_asset_id=m.id AND p.status NOT IN('failed','removed','deleted')) AS used_as_narration,
   EXISTS(SELECT 1 FROM post_media pm JOIN posts p ON p.id=pm.post_id WHERE pm.asset_id=m.id AND p.status NOT IN('failed','removed','deleted')) AS used_on_post
   ,(EXISTS(SELECT 1 FROM offering_media om JOIN content_offerings o ON o.id=om.offering_id WHERE om.asset_id=m.id AND o.status='active')
    OR EXISTS(SELECT 1 FROM accounts a WHERE a.portrait_asset_id=m.id)) AS used_elsewhere
   FROM media_assets m WHERE m.account_id=$1 AND m.status<>'deleted'
    AND ($4::text IS NULL OR m.kind=$4)
    AND ($5::text IS NULL OR lower(m.file_name) LIKE $5)) m
   WHERE ($6::text IS NULL OR ($6='used')=(m.used_as_narration OR m.used_on_post))
    AND ($2::timestamptz IS NULL OR ${filters.oldest?'(m.created_at,m.id)>($2::timestamptz,$3::uuid)':'(m.created_at,m.id)<($2::timestamptz,$3::uuid)'})
   ORDER BY ${filters.oldest?'m.created_at ASC,m.id ASC':'m.created_at DESC,m.id DESC'} LIMIT 201`,[actor.accountId,cursor?.createdAt??null,cursor?.id??null,filters.kind,filters.pattern,filters.use]);
  const page=result.rows.slice(0,200),last=page.at(-1);
  const people=await sharedPeople(this.db,'media',page.filter(a=>a.visibility==='person').map(a=>a.id));
  return {nextCursor:result.rows.length>200&&last?encodeCursor(last.created_at,last.id):null,items:page.map(a=>({...assetDto(a),privacy:privacyView({visibility:a.visibility??'public',link_token:a.link_token,privacy_from:a.privacy_from},people.get(a.id)),...(a.kind==='audio'?{usedAsNarration:Boolean(a.used_as_narration)}:{usedOnPost:Boolean((a as OwnedAsset&{used_on_post?:boolean}).used_on_post)}),...((a as OwnedAsset&{used_elsewhere?:boolean}).used_elsewhere?{usedElsewhere:true}:{}),...(recoverable(a,a.has_processing_history)?{
   uploadRecovery:new Date(a.upload_expires_at).getTime()<=Date.now()?'expired':'pending',uploadExpiresAt:new Date(a.upload_expires_at).toISOString()
  }:{})}))};
 }
 /** Storage used against the plan's allowance (M-095), for the library's meter and its "Get more space" link. */
 async usage(req:Request) {
  const actor=await this.auth.requireAccount(req);
  const ceilingValue=process.env.MEDIA_STORAGE_QUOTA_BYTES?Number(process.env.MEDIA_STORAGE_QUOTA_BYTES):Infinity;
  const ceiling=Number.isSafeInteger(ceilingValue)&&ceilingValue>0?ceilingValue:Infinity;
  const owner=await this.db.query<{plan:string;managed:boolean}>('SELECT plan,coalesce(managed,false) AS managed FROM accounts WHERE id=$1',[actor.accountId]);
  const plan=owner.rows[0]?.plan??'Free';
  const allowanceBytes=Math.min(ceiling,allowance((await loadSettings(this.db)).plans,plan,'storageGb')*1024**3);
  const used=await this.db.query<{total:string}>('SELECT coalesce(sum(byte_length),0)::text AS total FROM media_assets WHERE account_id=$1 AND status<>\'deleted\'',[actor.accountId]);
  return {plan,managed:owner.rows[0]?.managed===true,usedBytes:Number(used.rows[0]?.total??0),allowanceBytes:Number.isFinite(allowanceBytes)?allowanceBytes:null};
 }
 async begin(req:Request,body:unknown) {
  const actor=await this.auth.assertMutation(req);
  let input:ReturnType<typeof validateUpload>;try{input=validateUpload(body);}catch(e){throw new BadRequestException((e as Error).message);}
  const s3=storageClient(),id=randomUUID(),key='originals/'+actor.accountId+'/'+id,uploadKey='incoming/'+actor.accountId+'/'+id;
  // Storage follows the plan's allowance in Admin > Plans (M-052). MEDIA_STORAGE_QUOTA_BYTES,
  // when set, stays a server-wide ceiling that operations can lower below any plan.
  const ceiling=process.env.MEDIA_STORAGE_QUOTA_BYTES?Number(process.env.MEDIA_STORAGE_QUOTA_BYTES):Infinity;
  if(ceiling!==Infinity&&(!Number.isSafeInteger(ceiling)||ceiling<=0))throw new ServiceUnavailableException();
  const result=await this.db.transaction(async c=>{
   const owner=await c.query<{plan:string}>('SELECT plan FROM accounts WHERE id=$1 FOR UPDATE',[actor.accountId]);
   const quota=Math.min(ceiling,allowance((await loadSettings(c)).plans,owner.rows[0]?.plan??'Free','storageGb')*1024**3);
   if(input.clientRequestId){
    const prior=await c.query<Asset>('SELECT * FROM media_assets WHERE account_id=$1 AND client_request_id=$2 FOR UPDATE',[actor.accountId,input.clientRequestId]);
    const a=prior.rows[0];
    if(a){
     if(a.kind!==input.kind||a.file_name!==input.fileName||a.content_type!==input.contentType||Number(a.byte_length)!==input.byteLength)throw new BadRequestException('This upload request belongs to a different file. Choose a new file to start another upload.');
     return {asset:a,reused:true};
    }
   }
   // A deleted file gives its space back at once (EA-178): clearing the store is a separate step.
   // A failed or expired reservation may still retain an incoming object or a
   // server-copied original. Release capacity only after verified object cleanup
   // removes the retained record; changing its processing state is not deletion.
   // Per-account write limits (M-065): a resumed reservation above is never counted twice.
   await enforceWriteLimit(c,actor,'upload');
   const used=await c.query<{total:string}>('SELECT coalesce(sum(byte_length),0)::text AS total FROM media_assets WHERE account_id=$1 AND status<>\'deleted\'',[actor.accountId]);
   if(Number(used.rows[0].total)+input.byteLength>quota)throw new BadRequestException('This account has reached its storage allowance. Remove files you no longer need or choose a larger plan in Membership.');
   const r=await c.query<Asset>("INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at,client_request_id) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '15 minutes',$9) RETURNING *",[id,actor.accountId,input.kind,input.fileName,key,uploadKey,input.contentType,input.byteLength,input.clientRequestId??null]);
   return {asset:r.rows[0],reused:false};
  });
  // A response may have been lost after either reservation or completion. The
  // resumed request must inspect server custody before another browser PUT.
  if(result.reused)return {id:result.asset.id,resumeRequired:true as const};
  return signUpload(s3,result.asset);
 }
 async complete(req:Request,id:string) {
  const result=await this.continueUpload(req,id,false);
  if(!('asset' in result))throw new BadRequestException('Resume this upload before sending its file again.');
  return {media:assetDto(result.asset)};
 }
 async resume(req:Request,id:string) {
  const result=await this.continueUpload(req,id,true);
  if('asset' in result)return {action:'received' as const,media:assetDto(result.asset)};
  return {action:'upload' as const,...result.permission,fileName:result.file.file_name,contentType:result.file.content_type,byteLength:Number(result.file.byte_length),kind:result.file.kind};
 }
 private async acceptStoredUpload(c:SqlClient,a:Asset,versionId?:string):Promise<Asset> {
  // Pin the immutable storage version when the provider exposes one. A timed-out
  // older Copy may finish later, but cannot change what this worker will decode.
  const changed=await c.query<Asset>("UPDATE media_assets SET status='uploaded',original_version_id=$2,updated_at=now() WHERE id=$1 RETURNING *",[a.id,versionId&&versionId!=='null'?versionId:null]);
  // Both completion paths hold this asset's row lock. Keep status and the one
  // processing job in the same transaction, including ambiguous response retries.
  await c.query("INSERT INTO jobs(kind,payload) SELECT 'process-media',$1::jsonb WHERE NOT EXISTS(SELECT 1 FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$2)",[JSON.stringify({assetId:a.id}),a.id]);
  return changed.rows[0];
 }
 private async continueUpload(req:Request,id:string,allowRenewal:boolean):Promise<{asset:Asset}|{permission:UploadPermission;file:Asset}> {
  const actor=await this.auth.assertMutation(req);uuid(id);
  const s3=storageClient();
  const result=await this.db.transaction<{asset:Asset}|{permission:UploadPermission;file:Asset}>(async c=>{
   const r=await c.query<Asset>('SELECT * FROM media_assets WHERE id=$1 AND account_id=$2 FOR UPDATE',[id,actor.accountId]);
   const a=r.rows[0];if(!a)throw new NotFoundException();
   if(['uploaded','processing','ready'].includes(a.status))return {asset:a};
   const history=await c.query<{exists:boolean}>("SELECT EXISTS(SELECT 1 FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$1) AS exists",[id]);
   if(!recoverable(a,history.rows[0].exists))throw new BadRequestException('This file could not be processed. Contact support or choose a new file.');
   if(!allowRenewal&&(a.status!=='pending'||new Date(a.upload_expires_at).getTime()<=Date.now()))throw new BadRequestException('This upload needs to be resumed. Your existing file reservation is still saved.');

   // Copy can succeed even when its response, a later HEAD, or the DB commit is
   // lost. Once the server-only original exists, never overwrite it on a retry.
   const original=await headStoredObject(s3,a.object_key);
   if(original){
    try{checkStoredLength(Number(a.byte_length),original.ContentLength);}catch{throw new BadRequestException('The saved original could not be verified. Contact support with this file reference.');}
    return {asset:await this.acceptStoredUpload(c,a,original.VersionId)};
   }
   const incoming=await headStoredObject(s3,a.upload_key);
   if(incoming&&incoming.ContentLength===Number(a.byte_length)){
    // The signed URL only writes the incoming object. Validation and processing
    // read the immutable original after its independently checked custody copy.
    await s3.send(new CopyObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.object_key,CopySource:encodeURIComponent(process.env.B2_BUCKET+'/'+a.upload_key),MetadataDirective:'REPLACE',ContentType:a.content_type}),{abortSignal:AbortSignal.timeout(15000)});
    const finalHead=await headStoredObject(s3,a.object_key);
    try{checkStoredLength(Number(a.byte_length),finalHead?.ContentLength);}catch{throw new BadRequestException('The saved upload could not be confirmed. Resume this file to check it again.');}
    return {asset:await this.acceptStoredUpload(c,a,finalHead?.VersionId)};
   }
   if(!allowRenewal)throw new BadRequestException(incoming?'The uploaded file size did not match. Resume this upload and choose its original file.':'The file has not arrived yet. Resume this upload to try again.');
   const renewed=await c.query<Asset>("UPDATE media_assets SET status='pending',upload_expires_at=now()+interval '15 minutes',updated_at=now() WHERE id=$1 RETURNING *",[id]);
   return {permission:await signUpload(s3,renewed.rows[0]),file:renewed.rows[0]};
  });
  // A B2 delete marker does not reclaim every version; the retained asset still
  // carries its original quota charge. Cleanup cannot undo committed acceptance.
  if('asset' in result)await s3.send(new DeleteObjectCommand({Bucket:process.env.B2_BUCKET,Key:result.asset.upload_key}),{abortSignal:AbortSignal.timeout(5000)}).catch(()=>{});
  return result;
 }
 // The owner deletes a narration from the Library (M-015). A narration that still
 // belongs to a post stays until that post is deleted. The row is kept as a
 // tombstone for ownership history and no longer counts towards storage (EA-178); it is never played or reused again.
 // M-186: a file added in the last day and never on a post, nor on a product,
 // service or profile now, is a wrong upload being put
 // right, so it needs only the sign-in. Every other file asks as often as the person chose (M-219).
 private async isNewAndUnused(accountId:string,id:string) {
  const r=await this.db.query(`SELECT 1 FROM media_assets m WHERE m.id=$1 AND m.account_id=$2 AND m.created_at>now()-interval '24 hours'
   AND NOT EXISTS(SELECT 1 FROM posts p WHERE p.narration_asset_id=m.id)
   AND NOT EXISTS(SELECT 1 FROM post_media pm WHERE pm.asset_id=m.id)
   AND NOT EXISTS(SELECT 1 FROM offering_media om WHERE om.asset_id=m.id)
   AND NOT EXISTS(SELECT 1 FROM accounts a WHERE a.portrait_asset_id=m.id)`,[id,accountId]);
  return r.rows.length>0;
 }
 async remove(req:Request,id:string) {
  uuid(id);
  const account=await this.auth.requireAccount(req);
  if(await this.isNewAndUnused(account.accountId,id))return this.removeFile(await this.auth.assertMutation(req),id);
  return this.auth.withDeletionCheck(req,actor=>this.removeFile(actor,id));
 }
 private async removeFile(actor:{identityId:string;accountId:string},id:string) {
  const deleted=await this.db.transaction(async c=>{
   // A file still being checked can go too (M-186). Ending its job takes the worker's lease away,
   // so the worker removes the copies it made. Those copies are also
   // queued for deletion after that lease would have ended, in case the worker stops first. Jobs are locked before files, as the worker does.
   const ended=await c.query<{lease_token:string|null}>("UPDATE jobs SET status='completed',locked_until=NULL,updated_at=now() WHERE kind='process-media' AND payload->>'assetId'=$1::text AND status IN('pending','running','blocked') AND EXISTS(SELECT 1 FROM media_assets WHERE id=$1::uuid AND account_id=$2 AND status<>'deleted') RETURNING lease_token",[id,actor.accountId]);
   const r=await c.query<Asset>("SELECT * FROM media_assets WHERE id=$1 AND account_id=$2 AND status<>'deleted' FOR UPDATE",[id,actor.accountId]);
   const a=r.rows[0];if(!a)throw new NotFoundException();
   const noun=a.kind==='audio'?'recording':a.kind==='video'?'video':'photo';
   if(!['uploaded','processing','ready','failed'].includes(a.status))throw new ConflictException(`This ${noun} has not finished uploading. Try again in a few minutes.`);
   // Its check can have been queued between the two locks above.
   const checking=await c.query("SELECT 1 FROM jobs WHERE kind='process-media' AND payload->>'assetId'=$1 AND status IN('pending','running','blocked') LIMIT 1",[id]);
   if(checking.rows.length)throw new ConflictException(`This ${noun} has only just arrived. Try again in a moment.`);
   if(a.kind==='audio'){
    const inUse=await c.query("SELECT 1 FROM posts WHERE narration_asset_id=$1 AND status NOT IN('failed','removed','deleted') LIMIT 1",[id]);
    if(inUse.rows.length)throw new ConflictException({message:'This narration belongs to a post. Delete that post first, then delete the recording.',error:'narration_in_use'});
    await c.query('UPDATE post_drafts SET narration_asset_id=NULL,details=details-\'transcript\' WHERE account_id=$2 AND narration_asset_id=$1',[id,actor.accountId]);
   }else{
    // M-042: a photo or video on a live, draft or in-review post stays until that post is deleted.
    const onPost=await c.query("SELECT 1 FROM post_media pm JOIN posts p ON p.id=pm.post_id WHERE pm.asset_id=$1 AND p.status NOT IN('failed','removed','deleted') LIMIT 1",[id]);
    if(onPost.rows.length)throw new ConflictException({message:`This ${noun} is on a post. Delete that post first, then delete the ${noun}.`,error:'media_in_use'});
    await c.query('UPDATE post_drafts SET media_ids=array_remove(media_ids,$1::uuid) WHERE account_id=$2',[id,actor.accountId]);
   }
   const copies=a.kind==='image'?['.webp','-sm.webp','-og.jpg']:a.kind==='video'?['.mp4','-poster.webp']:['.mp3'];
   for(const {lease_token} of ended.rows)if(lease_token)await c.query("INSERT INTO storage_deletions(object_key,next_at) SELECT 'rendered/'||$1||'/'||$2||'/'||$3||suffix,now()+interval '15 minutes' FROM unnest($4::text[]) suffix",[a.account_id,a.id,lease_token,copies]);
   // The address given for this upload still takes the file until it expires, so clear it again after that.
   await c.query("INSERT INTO storage_deletions(object_key,next_at) SELECT upload_key,upload_expires_at+interval '1 minute' FROM media_assets WHERE id=$1 AND upload_expires_at>now()",[id]);
   await c.query("UPDATE media_assets SET status='deleted',deleted_at=now(),updated_at=now() WHERE id=$1",[id]);
   await c.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,$2,$3,$4,$5,$6::jsonb)',[randomUUID(),actor.identityId,actor.accountId,'media.deleted_by_owner',id,JSON.stringify({kind:a.kind})]);
   return a;
  });
  // Remove the stored files after the tombstone commits. A failed storage call
  // leaves an unreachable object: nothing serves a deleted recording.
  if(storageConfigured()){
   const s3=storageClient();
   const keys:{Key:string;VersionId?:string}[]=[{Key:deleted.object_key,...(deleted.original_version_id?{VersionId:deleted.original_version_id}:{})},{Key:deleted.upload_key},...(deleted.derivative_key?[{Key:deleted.derivative_key}]:[]),...[(deleted as Asset&{small_key?:string|null}).small_key,(deleted as Asset&{share_key?:string|null}).share_key].filter((k):k is string=>Boolean(k)).map(Key=>({Key}))];
   // A failed delete is recorded and retried by the worker (M-071).
   await deleteStoredObjects(this.db,s3,keys);
  }
  return {deleted:true};
 }
 // M-037, M-038: public by default; Basic may make a file private, Plus may share it with
 // chosen people, Pro with anyone who has its link. {followPost:true} makes the file use
 // the setting of the post it is in instead of its own.
 async setVisibility(req:Request,id:string,body:unknown) {
  const actor=await this.auth.assertMutation(req);uuid(id);
  const input=(body&&typeof body==='object'&&!Array.isArray(body)?body:{}) as Record<string,unknown>;
  if(input.followPost===true){
   const r=await this.db.query<{id:string;visibility:string;link_token:string|null}>("UPDATE media_assets SET privacy_from='post',updated_at=now() WHERE id=$1 AND account_id=$2 AND status<>'deleted' RETURNING id,visibility,link_token",[id,actor.accountId]);
   if(!r.rows.length)throw new NotFoundException();
   return {media:{id,privacy:privacyView({...r.rows[0],privacy_from:'post'})}};
  }
  const visibility=parseVisibility(input.visibility);
  const ids=parseSharedIds(input);
  return this.db.transaction(async c=>{
   if(visibility!=='private')await refuseWhileHeld(c,actor.accountId);
   await requirePlanFor(c,actor.accountId,visibility);
   const current=(await c.query<{link_token:string|null}>("SELECT link_token FROM media_assets WHERE id=$1 AND account_id=$2 AND status<>'deleted' FOR UPDATE",[id,actor.accountId])).rows[0];
   if(!current)throw new NotFoundException();
   const people=visibility==='person'?ids??(await c.query<{account_id:string}>('SELECT account_id FROM media_shares WHERE asset_id=$1',[id])).rows.map(r=>r.account_id):[];
   if(visibility==='person')await checkSharedPeople(c,actor.accountId,people);
   const token=visibility==='link'?(current.link_token&&input.newLink!==true?current.link_token:newLinkToken()):null;
   await c.query("UPDATE media_assets SET visibility=$3,shared_with_account_id=NULL,link_token=$4,privacy_from='own',updated_at=now() WHERE id=$1 AND account_id=$2",[id,actor.accountId,visibility,token]);
   await replaceShares(c,'media',id,people,actor.accountId);
   const named=await sharedPeople(c,'media',[id]);
   return {media:{id,privacy:privacyView({visibility,link_token:token},named.get(id))}};
  });
 }
 async content(req:Request,res:Response,id:string,reviewPostId?:string,size?:string,key?:string,mediaKey?:string) {
  uuid(id);
  const r=await this.db.query<Asset>('SELECT * FROM media_assets WHERE id=$1',[id]);
  const a=r.rows[0];if(!a||a.status!=='ready'||!a.derivative_key)throw new NotFoundException();
  let publicPhoto=false,publicRead=false;
  if(reviewPostId!==undefined){
   uuid(reviewPostId);
   const staff=await this.auth.requireFreshAccount(req);
   // Authorization, exact post linkage and the access audit are one statement.
   // A review query parameter alone never grants access to the account library.
   const authorized=await this.db.query(`INSERT INTO audit_events(actor_id,account_id,action,resource_id,metadata)
    SELECT $1,$2,'admin.review_media_read',$3::text,jsonb_build_object('postId',p.id,'assetKind',$5::text,'narrationVisibility',p.narration_visibility)
    FROM posts p WHERE p.id=$4
     AND (p.narration_asset_id=$3::uuid OR EXISTS(SELECT 1 FROM post_media pm WHERE pm.post_id=p.id AND pm.asset_id=$3::uuid))
     AND EXISTS(SELECT 1 FROM staff_roles WHERE identity_id=$1 AND role IN('admin','moderator')) RETURNING id`,
    [staff.identityId,a.account_id,id,reviewPostId,a.kind]);
   if(!authorized.rows.length)throw new NotFoundException();
  }else{
   let accountId:string|undefined;
   try{accountId=(await this.auth.requireAccount(req)).accountId;}
   catch(error){if(!(error instanceof HttpException)||![401,403].includes(error.getStatus()))throw error;}
   const publicRef=await this.db.query<{allowed:boolean;blocked:boolean}>(PUBLIC_REF_SQL,[id,accountId??null,a.account_id,linkParam(key)]);
   // M-037: the item's own setting applies first. Shared with one account or by its own
   // link, it opens on its own; otherwise it also needs a public use such as a post.
   // A file that follows its post is treated like a public one here: the post decides.
   const visibility=a.privacy_from==='post'?'public':a.visibility??'public';
   const sharedWithViewer=visibility==='person'&&Boolean(accountId)&&(await this.db.query('SELECT 1 FROM media_shares WHERE asset_id=$1 AND account_id=$2',[id,accountId])).rows.length>0;
   const opened=sharedWithViewer||(visibility==='link'&&linkParam(mediaKey)!==null&&a.link_token===mediaKey);
   const direct=opened&&(await deactivatedAmong(this.db,[a.account_id])).size===0;
   const seen=visibility==='public'?Boolean(publicRef.rows[0]?.allowed):direct&&!publicRef.rows[0]?.blocked;
   if(!canReadAsset(a.account_id,accountId,seen))throw new NotFoundException();
   // M-118: a public read (no link key) may go to the file's fixed public copy when it has one.
   publicRead=visibility==='public'&&Boolean(publicRef.rows[0]?.allowed)&&linkParam(key)===null&&linkParam(mediaKey)===null;
   // M-059: a photo that anyone signed out could open right now may stay on the device for a day.
   // Private, shared, link-only, staff-review and owner-only reads stay uncached.
   if(a.kind==='image'&&visibility==='public'&&publicRef.rows[0]?.allowed&&linkParam(key)===null&&linkParam(mediaKey)===null){
    publicPhoto=Boolean((await this.db.query<{allowed:boolean}>(PUBLIC_REF_SQL,[id,null,a.account_id,null])).rows[0]?.allowed);
   }
  }
  // ?size=small serves the Data Saver rendition when it exists, otherwise the normal one.
  // ?size=share serves the link-preview JPEG (M-085), falling back to the small rendition.
  const photo=a as Asset&{small_key?:string|null;share_key?:string|null};
  const share=size==='share'&&a.kind==='image'?photo.share_key??null:null;
  // ?size=poster serves a clip's first-frame still, which the worker keeps in the same small slot.
  const small=!share&&(((size==='small'||size==='share')&&a.kind==='image')||(size==='poster'&&a.kind==='video'))?photo.small_key??null:null;
  const caching=mediaCaching(publicPhoto);
  const objectKey=share||small||a.derivative_key,contentType=share?'image/jpeg':small?'image/webp':a.rendered_content_type||a.content_type;
  // M-118: a public file whose rendition has a fixed public copy (R2 behind Cloudflare) goes there.
  // The placement exists only while the file is public to signed-out visitors (media-edge.ts).
  const edge=publicRead?edgeConfig():null;
  if(edge){
   const address=await edgeAddressFor(this.db,edge,id,objectKey).catch(()=>null);
   if(address){res.setHeader('Cache-Control',mediaCaching(true).redirect);return res.redirect(302,address);}
  }
  // Photos and clip stills come from the server's own copy when one is kept (media-cache.ts), so a
  // view is not a storage download. Clips and voice notes keep the redirect: players ask for ranges.
  const cache=mediaCacheConfig();
  if(cache&&(a.kind==='image'||small!==null)&&contentType.startsWith('image/')){
   const path=await cachedObject(cache,storageClient(),process.env.B2_BUCKET!,objectKey)
    .catch(()=>{process.stderr.write(JSON.stringify({event:'media_cache_fetch_failed',assetId:id})+'\n');return null;});
   if(path){
    res.setHeader('Content-Type',contentType);res.setHeader('Content-Disposition','inline');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control',caching.object);
    return new Promise<void>((resolve,reject)=>res.sendFile(path,{cacheControl:false,lastModified:false,dotfiles:'allow'},error=>error&&!res.headersSent?reject(new NotFoundException()):resolve()));
   }
  }
  const url=await getSignedUrl(storageClient(),new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:objectKey,ResponseContentType:contentType,ResponseCacheControl:caching.object,ResponseContentDisposition:'inline'}),{expiresIn:caching.linkSeconds});
  res.setHeader('Cache-Control',caching.redirect);return res.redirect(302,url);
 }
}
@Controller('media')
class MediaController {
 constructor(private readonly media:MediaService){}
 @Get() list(@Req() req:Request,@Query() query:Record<string,unknown>){return this.media.list(req,typeof query.cursor==='string'?query.cursor:undefined,query);}
 @Get('usage') usage(@Req() req:Request){return this.media.usage(req);}
 @Post('uploads') begin(@Req() req:Request,@Body() body:unknown){return this.media.begin(req,body);}
 @Post(':id/resume') resume(@Req() req:Request,@Param('id') id:string){return this.media.resume(req,id);}
 @Post(':id/complete') complete(@Req() req:Request,@Param('id') id:string){return this.media.complete(req,id);}
 @Get(':id/content') content(@Req() req:Request,@Res() res:Response,@Param('id') id:string,@Query('reviewPostId') reviewPostId?:string,@Query('size') size?:string,@Query('key') key?:string,@Query('mediaKey') mediaKey?:string){return this.media.content(req,res,id,reviewPostId,size,key,mediaKey);}
 @Patch(':id/visibility') setVisibility(@Req() req:Request,@Param('id') id:string,@Body() body:unknown){return this.media.setVisibility(req,id,body);}
 @Delete(':id') remove(@Req() req:Request,@Param('id') id:string){return this.media.remove(req,id);}
}
@Module({imports:[AuthModule],providers:[MediaService],controllers:[MediaController],exports:[MediaService]})
export class MediaModule {}

