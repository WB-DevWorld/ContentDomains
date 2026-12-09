import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Param, Post, Query, Req, Res, ServiceUnavailableException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { DatabaseService } from './database.js';
import { AuthModule } from './auth/auth.module.js';
import { AuthService } from './auth/auth.service.js';
import { canReadAsset, checkStoredLength, validateUpload } from './media-policy.js';

export interface Asset {
 id:string;account_id:string;kind:'image'|'video'|'audio';status:string;file_name:string;object_key:string;upload_key:string;derivative_key:string|null;content_type:string;rendered_content_type:string|null;byte_length:string|number;duration_seconds:string|number|null;upload_expires_at:Date;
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
@Injectable()
export class MediaService {
 constructor(private readonly db:DatabaseService,private readonly auth:AuthService){}
 async list(req:Request) {
  const actor=await this.auth.requireAccount(req);
  const result=await this.db.query<Asset>('SELECT * FROM media_assets WHERE account_id=$1 ORDER BY created_at DESC LIMIT 200',[actor.accountId]);
  return {items:result.rows.map(assetDto)};
 }
 async begin(req:Request,body:unknown) {
  const actor=await this.auth.assertMutation(req);
  let input:ReturnType<typeof validateUpload>;try{input=validateUpload(body);}catch(e){throw new BadRequestException((e as Error).message);}
  const s3=storageClient(),id=randomUUID(),key='originals/'+actor.accountId+'/'+id,uploadKey='incoming/'+actor.accountId+'/'+id;
  const quota=Number(process.env.MEDIA_STORAGE_QUOTA_BYTES||1073741824);
  if(!Number.isSafeInteger(quota)||quota<=0)throw new ServiceUnavailableException();
  const result=await this.db.transaction(async c=>{
   await c.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[actor.accountId]);
   // A failed or expired reservation may still retain an incoming object or a
   // server-copied original. Release capacity only after verified object cleanup
   // removes the retained record; changing its processing state is not deletion.
   const used=await c.query<{total:string}>('SELECT coalesce(sum(byte_length),0)::text AS total FROM media_assets WHERE account_id=$1',[actor.accountId]);
   if(Number(used.rows[0].total)+input.byteLength>quota)throw new BadRequestException('This account has reached its storage allowance.');
   const r=await c.query<Asset>("INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,now()+interval '15 minutes') RETURNING *",[id,actor.accountId,input.kind,input.fileName,key,uploadKey,input.contentType,input.byteLength]);
   return r.rows[0];
  });
  const uploadUrl=await getSignedUrl(s3,new PutObjectCommand({Bucket:process.env.B2_BUCKET,Key:uploadKey,ContentType:input.contentType,ContentLength:input.byteLength}),{expiresIn:600});
  return {id:result.id,uploadUrl,headers:{'Content-Type':input.contentType},expiresInSeconds:600};
 }
 async complete(req:Request,id:string) {
  const actor=await this.auth.assertMutation(req);uuid(id);
  const s3=storageClient();
  const asset=await this.db.transaction(async c=>{
   const r=await c.query<Asset>('SELECT * FROM media_assets WHERE id=$1 AND account_id=$2 FOR UPDATE',[id,actor.accountId]);
   const a=r.rows[0];if(!a)throw new NotFoundException();
   if(a.status!=='pending')return a;
   if(new Date(a.upload_expires_at).getTime()<Date.now())throw new BadRequestException('The upload reservation expired. Please upload again.');
   const head=await s3.send(new HeadObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.upload_key}),{abortSignal:AbortSignal.timeout(10000)});
   try{checkStoredLength(Number(a.byte_length),head.ContentLength);}catch(e){throw new BadRequestException((e as Error).message);}
   // Only the temporary incoming key is writable using the upload URL. Custody moves
   // to this server-only key before validation, preventing later signed-URL overwrites.
   await s3.send(new CopyObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.object_key,CopySource:encodeURIComponent(process.env.B2_BUCKET+'/'+a.upload_key),MetadataDirective:'REPLACE',ContentType:a.content_type}),{abortSignal:AbortSignal.timeout(15000)});
   const finalHead=await s3.send(new HeadObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.object_key}),{abortSignal:AbortSignal.timeout(10000)});
   try{checkStoredLength(Number(a.byte_length),finalHead.ContentLength);}catch(e){throw new BadRequestException((e as Error).message);}
   const changed=await c.query<Asset>("UPDATE media_assets SET status='uploaded',updated_at=now() WHERE id=$1 RETURNING *",[id]);
   await c.query("INSERT INTO jobs(kind,payload) VALUES('process-media',$1::jsonb)",[JSON.stringify({assetId:id})]);
   return changed.rows[0];
  });
  // Cleanup is best effort; an incoming-only lifecycle rule is the second cleanup path.
  await s3.send(new DeleteObjectCommand({Bucket:process.env.B2_BUCKET,Key:asset.upload_key}),{abortSignal:AbortSignal.timeout(5000)}).catch(()=>{});
  return {media:assetDto(asset)};
 }
 async content(req:Request,res:Response,id:string,reviewPostId?:string) {
  uuid(id);
  const r=await this.db.query<Asset>('SELECT * FROM media_assets WHERE id=$1',[id]);
  const a=r.rows[0];if(!a||a.status!=='ready'||!a.derivative_key)throw new NotFoundException();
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
   const publicRef=await this.db.query<{allowed:boolean}>(`SELECT EXISTS(
   SELECT 1 FROM post_media m JOIN posts p ON p.id=m.post_id WHERE m.asset_id=$1 AND p.status='published'
   UNION ALL SELECT 1 FROM posts p WHERE p.narration_asset_id=$1 AND p.status='published' AND p.narration_visibility='public'
   UNION ALL SELECT 1 FROM offering_media om JOIN content_offerings o ON o.id=om.offering_id
    JOIN accounts owner ON owner.id=o.account_id
    WHERE om.asset_id=$1 AND o.status='active'
     AND (o.kind='product' OR owner.plan IN ('Basic','Plus','Pro','Max','Ultra'))
     AND (om.kind='image' OR owner.plan IN ('Pro','Max','Ultra'))
  ) AS allowed`,[id]);
   let accountId:string|undefined;
   if(!publicRef.rows[0].allowed){try{accountId=(await this.auth.requireAccount(req)).accountId;}catch{throw new NotFoundException();}}
   if(!canReadAsset(a.account_id,accountId,publicRef.rows[0].allowed))throw new NotFoundException();
  }
  const url=await getSignedUrl(storageClient(),new GetObjectCommand({Bucket:process.env.B2_BUCKET,Key:a.derivative_key,ResponseContentType:a.rendered_content_type||a.content_type,ResponseCacheControl:'private, no-store'}),{expiresIn:60});
  res.setHeader('Cache-Control','private, no-store');return res.redirect(302,url);
 }
}
@Controller('media')
class MediaController {
 constructor(private readonly media:MediaService){}
 @Get() list(@Req() req:Request){return this.media.list(req);}
 @Post('uploads') begin(@Req() req:Request,@Body() body:unknown){return this.media.begin(req,body);}
 @Post(':id/complete') complete(@Req() req:Request,@Param('id') id:string){return this.media.complete(req,id);}
 @Get(':id/content') content(@Req() req:Request,@Res() res:Response,@Param('id') id:string,@Query('reviewPostId') reviewPostId?:string){return this.media.content(req,res,id,reviewPostId);}
}
@Module({imports:[AuthModule],providers:[MediaService],controllers:[MediaController],exports:[MediaService]})
export class MediaModule {}

