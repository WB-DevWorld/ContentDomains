import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { from, mergeMap, type Observable } from 'rxjs';
import type { SqlClient } from './database.js';
import { PUBLIC_REF_SQL } from './media.js';
import { logEvent } from './observability.js';
import { deleteStoredObjects, retryStorageDeletions, type DeletionTarget } from './storage-deletions.js';

/**
 * M-118 (owner, 18 Dec 2026): public media served from Cloudflare R2 at a fixed address.
 *
 * Rendered files never change (each key carries its job's lease token), so a copy of a public
 * rendition can be cached by browsers and Cloudflare for a year. The worker copies public
 * renditions from the private B2 bucket into R2 and records each copy in media_placements; the
 * API then embeds the fixed address instead of /api/media/<id>/content. Anything not public to a
 * signed-out visitor right now (private, shared, link-only, staff review) keeps the API path.
 *
 * Off unless R2_ENDPOINT, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY and
 * MATLAO_MEDIA_PUBLIC_BASE_URL are all set; then behaviour is exactly as before (B2 + disk copy).
 */
export type EdgeConfig = {
 endpoint:string;bucket:string;accessKeyId:string;secretAccessKey:string;
 /** https origin (and optional path) the bucket is served from, without a trailing slash. */
 publicBase:string;
 purge:{token:string;zoneId:string}|null;
};

export function edgeConfig(env:NodeJS.ProcessEnv=process.env):EdgeConfig|null {
 const value=(name:string)=>env[name]?.trim()||'';
 const endpoint=value('R2_ENDPOINT'),bucket=value('R2_BUCKET'),accessKeyId=value('R2_ACCESS_KEY_ID'),secretAccessKey=value('R2_SECRET_ACCESS_KEY'),base=value('MATLAO_MEDIA_PUBLIC_BASE_URL');
 if(!endpoint||!bucket||!accessKeyId||!secretAccessKey||!base)return null;
 let publicBase:URL;
 try{publicBase=new URL(base);}catch{return null;}
 if(publicBase.protocol!=='https:'||publicBase.username||publicBase.password||publicBase.search||publicBase.hash)return null;
 const token=value('CLOUDFLARE_API_TOKEN'),zoneId=value('CLOUDFLARE_ZONE_ID');
 return {endpoint,bucket,accessKeyId,secretAccessKey,publicBase:publicBase.href.replace(/\/+$/,''),purge:token&&zoneId?{token,zoneId}:null};
}

/** The served-copy names. A clip's still lives in small_key like a photo's small rendition. */
export type Rendition='full'|'small'|'poster'|'share';
export const IMMUTABLE_CACHE='public, max-age=31536000, immutable';

/**
 * Where served copies live. Provider-neutral so a future control plane can place copies elsewhere
 * (another bucket, another CDN) without touching the API or the worker's decisions.
 */
export interface PlacementStore {
 readonly provider:'r2';
 put(key:string,body:Uint8Array,contentType:string):Promise<void>;
 /** Removes the copy and purges its address from the CDN; failures are queued for retry. */
 remove(db:SqlClient,items:{key:string;url:string}[]):Promise<number>;
 /** Retries queued removals (storage_deletions rows with this provider). */
 retry(db:SqlClient):Promise<{deleted:number;failed:number}>;
 url(key:string):string;
}

type Fetch=(input:string,init:RequestInit)=>Promise<{ok:boolean;status:number}>;

/** Purges single URLs from the Cloudflare cache. Skipped with a log line when no token or zone is set. */
export function cloudflarePurge(config:EdgeConfig,fetcher:Fetch=fetch as Fetch){
 return async(urls:string[]):Promise<'purged'|'skipped'>=>{
  if(!urls.length)return 'purged';
  if(!config.purge){logEvent({level:'info',event:'media_edge_purge_skipped',reason:'CLOUDFLARE_API_TOKEN or CLOUDFLARE_ZONE_ID unset',count:urls.length});return 'skipped';}
  for(let i=0;i<urls.length;i+=30){
   const response=await fetcher(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(config.purge.zoneId)}/purge_cache`,{
    method:'POST',headers:{Authorization:'Bearer '+config.purge.token,'Content-Type':'application/json'},
    body:JSON.stringify({files:urls.slice(i,i+30)}),signal:AbortSignal.timeout(10000),
   });
   if(!response.ok)throw new Error('Cloudflare purge failed with status '+response.status);
  }
  return 'purged';
 };
}

/** The fixed public address of a stored key. */
export function edgeUrl(config:Pick<EdgeConfig,'publicBase'>,key:string):string {
 return config.publicBase+'/'+key.split('/').map(encodeURIComponent).join('/');
}

export function r2Client(config:EdgeConfig):S3Client {
 return new S3Client({endpoint:config.endpoint,region:'auto',forcePathStyle:true,credentials:{accessKeyId:config.accessKeyId,secretAccessKey:config.secretAccessKey},requestChecksumCalculation:'WHEN_REQUIRED',responseChecksumValidation:'WHEN_REQUIRED',maxAttempts:2});
}

export function r2PlacementStore(config:EdgeConfig,options:{s3?:Pick<S3Client,'send'>;fetch?:Fetch}={}):PlacementStore {
 const s3=options.s3??r2Client(config),purge=cloudflarePurge(config,options.fetch);
 const target:DeletionTarget={provider:'r2',bucket:config.bucket,purge:url=>purge([url])};
 return {
  provider:'r2',
  url:key=>edgeUrl(config,key),
  async put(key,body,contentType){
   await s3.send(new PutObjectCommand({Bucket:config.bucket,Key:key,Body:body,ContentType:contentType,CacheControl:IMMUTABLE_CACHE,ContentLength:body.byteLength}),{abortSignal:AbortSignal.timeout(120000)});
  },
  remove:(db,items)=>deleteStoredObjects(db,s3,items.map(i=>({Key:i.key,purgeUrl:i.url})),target),
  retry:db=>retryStorageDeletions(db,s3,100,target),
 };
}

type AssetRow={id:string;account_id:string;kind:'image'|'video'|'audio';status:string;visibility:string|null;privacy_from:string|null;
 derivative_key:string|null;small_key:string|null;share_key:string|null;content_type:string;rendered_content_type:string|null};
type Wanted={rendition:Rendition;key:string;contentType:string};

/** The renditions of an asset that should be served from the edge: none unless a signed-out visitor may open it now. */
export async function wantedRenditions(db:SqlClient,asset:AssetRow|undefined):Promise<Wanted[]> {
 if(!asset||asset.status!=='ready'||!asset.derivative_key)return [];
 const visibility=asset.privacy_from==='post'?'public':asset.visibility??'public';
 if(visibility!=='public')return [];
 const ref=await db.query<{allowed:boolean}>(PUBLIC_REF_SQL,[asset.id,null,asset.account_id,null]);
 if(!ref.rows[0]?.allowed)return [];
 const wanted:Wanted[]=[{rendition:'full',key:asset.derivative_key,contentType:asset.rendered_content_type||asset.content_type}];
 if(asset.small_key&&(asset.kind==='image'||asset.kind==='video'))wanted.push({rendition:asset.kind==='video'?'poster':'small',key:asset.small_key,contentType:'image/webp'});
 if(asset.share_key&&asset.kind==='image')wanted.push({rendition:'share',key:asset.share_key,contentType:'image/jpeg'});
 return wanted;
}

/** Files bigger than this keep the API path (the upload limit is 64 MB). */
export const MAX_PLACED_BYTES=100*1024*1024;

/**
 * Brings one asset's served copies in line with whether it is public now: copies that should no
 * longer be served are removed (and purged) first, then missing ones are copied from B2.
 */
export async function syncPlacements(db:SqlClient,store:PlacementStore,source:{s3:Pick<S3Client,'send'>;bucket:string},assetId:string):Promise<{placed:number;removed:number}> {
 const asset=(await db.query<AssetRow>('SELECT * FROM media_assets WHERE id=$1',[assetId])).rows[0];
 const wanted=await wantedRenditions(db,asset);
 const active=(await db.query<{id:string;rendition:Rendition;object_key:string;public_url:string}>(
  'SELECT id,rendition,object_key,public_url FROM media_placements WHERE asset_id=$1 AND removed_at IS NULL',[assetId])).rows;
 const stale=active.filter(p=>!wanted.some(w=>w.rendition===p.rendition&&w.key===p.object_key));
 if(stale.length){
  await db.query('UPDATE media_placements SET removed_at=now() WHERE id=ANY($1::uuid[])',[stale.map(p=>p.id)]);
  // The current address too, in case MATLAO_MEDIA_PUBLIC_BASE_URL changed since the copy was made.
  await store.remove(db,stale.map(p=>({key:p.object_key,url:p.public_url})));
  for(const p of stale){const now=store.url(p.object_key);if(now!==p.public_url)await store.remove(db,[{key:p.object_key,url:now}]);}
 }
 let placed=0;
 for(const w of wanted){
  if(active.some(p=>p.rendition===w.rendition&&p.object_key===w.key))continue;
  const result=await source.s3.send(new GetObjectCommand({Bucket:source.bucket,Key:w.key}),{abortSignal:AbortSignal.timeout(120000)});
  if(Number(result.ContentLength??0)>MAX_PLACED_BYTES){await result.Body?.transformToWebStream().cancel().catch(()=>{});continue;}
  const bytes=await result.Body?.transformToByteArray();
  if(!bytes||bytes.byteLength>MAX_PLACED_BYTES)continue;
  await store.put(w.key,bytes,w.contentType);
  const inserted=await db.query(`INSERT INTO media_placements(asset_id,account_id,rendition,provider,object_key,public_url,content_type,byte_length)
   VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (asset_id,rendition) WHERE removed_at IS NULL DO NOTHING RETURNING id`,
   [assetId,asset!.account_id,w.rendition,store.provider,w.key,store.url(w.key),w.contentType,bytes.byteLength]);
  placed+=inserted.rows.length;
 }
 return {placed,removed:stale.length};
}

/** Processes due checks; failures back off (1 minute doubling, at most an hour). */
export async function runPlacementChecks(db:SqlClient,store:PlacementStore,source:{s3:Pick<S3Client,'send'>;bucket:string},limit=20):Promise<{checked:number;failed:number}> {
 const due=(await db.query<{asset_id:string;queued_at:string;attempts:number}>(
  // queued_at goes out and back as text: a JS Date keeps only milliseconds, Postgres keeps
  // microseconds, so comparing with a Date never matched and the same checks ran for ever.
  'SELECT asset_id,queued_at::text AS queued_at,attempts FROM media_placement_checks WHERE next_at<=now() ORDER BY next_at LIMIT $1',[limit])).rows;
 let checked=0,failed=0;
 for(const row of due){
  try{
   await syncPlacements(db,store,source,row.asset_id);
   // A change made while this ran re-queued the asset with a newer time: keep that check.
   await db.query('DELETE FROM media_placement_checks WHERE asset_id=$1 AND queued_at=$2::timestamptz',[row.asset_id,row.queued_at]);
   checked++;
  }catch(error){
   failed++;
   logEvent({level:'warn',event:'media_edge_check_failed',assetId:row.asset_id,error:error instanceof Error?error.name:'Error'});
   await db.query('UPDATE media_placement_checks SET attempts=attempts+1,next_at=now()+make_interval(mins => $2) WHERE asset_id=$1',[row.asset_id,Math.min(60,2**Math.min(row.attempts,6))]);
  }
 }
 return {checked,failed};
}

/**
 * Backfill: queues existing ready files in batches, oldest first, remembering where it stopped in
 * platform_settings('media_edge_backfill'), so a restart resumes. New files after that are queued
 * by the triggers in migration 0071. Returns how many were queued (0 once finished).
 */
export async function backfillPlacements(db:SqlClient,batch=200):Promise<number> {
 const state=(await db.query<{value:{createdAt?:string;id?:string;done?:boolean}}>("SELECT value FROM platform_settings WHERE key='media_edge_backfill'")).rows[0]?.value??{};
 if(state.done)return 0;
 const rows=(await db.query<{id:string;created_at:Date|string}>(`SELECT id,created_at FROM media_assets
  WHERE status='ready' AND derivative_key IS NOT NULL AND (privacy_from='post' OR visibility='public')
   AND ($1::timestamptz IS NULL OR (created_at,id)>($1::timestamptz,$2::uuid))
  ORDER BY created_at,id LIMIT $3`,[state.createdAt??null,state.id??null,batch])).rows;
 if(rows.length)await db.query('INSERT INTO media_placement_checks(asset_id) SELECT unnest($1::uuid[]) ON CONFLICT (asset_id) DO NOTHING',[rows.map(r=>r.id)]);
 const last=rows.at(-1);
 const next=last?{createdAt:new Date(last.created_at).toISOString(),id:last.id,done:false}:{...state,done:true};
 await db.query(`INSERT INTO platform_settings(key,value) VALUES('media_edge_backfill',$1::jsonb)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_at=now()`,[JSON.stringify(next)]);
 return rows.length;
}

/** Tells the 0071 triggers whether to queue checks (they always do for assets that still have copies). */
export async function recordEdgeState(db:SqlClient,enabled:boolean):Promise<void> {
 await db.query(`INSERT INTO platform_settings(key,value) VALUES('media_edge',$1::jsonb)
  ON CONFLICT(key) DO UPDATE SET value=excluded.value,version=platform_settings.version+1,updated_at=now()`,[JSON.stringify({enabled,reportedAt:new Date().toISOString()})]);
}

// ---- API side -----------------------------------------------------------------------------------

const CONTENT_PATH=/^\/api\/media\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/content(?:\?([^#]*))?$/i;
const SIZE_RENDITION:Record<string,Rendition>={small:'small',poster:'poster',share:'share'};

/** The rendition an /api/media address asks for, or null when it must stay on the API (link keys, staff review). */
export function parseContentPath(value:string):{assetId:string;rendition:Rendition}|null {
 const match=CONTENT_PATH.exec(value);
 if(!match)return null;
 const query=new URLSearchParams(match[2]??'');
 for(const name of query.keys())if(!['postId','offeringId','size'].includes(name))return null;
 const size=query.get('size');
 const rendition=size===null?'full':SIZE_RENDITION[size];
 return rendition?{assetId:match[1].toLowerCase(),rendition}:null;
}

/** Active, unquestioned placements for these assets, keyed "<asset>:<rendition>", as current fixed addresses. */
export async function edgeAddresses(db:SqlClient,config:EdgeConfig,assetIds:string[]):Promise<Map<string,string>> {
 const found=new Map<string,string>();
 if(!assetIds.length)return found;
 const rows=(await db.query<{asset_id:string;rendition:string;object_key:string}>(`SELECT p.asset_id,p.rendition,p.object_key FROM media_placements p
  WHERE p.asset_id=ANY($1::uuid[]) AND p.removed_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM media_placement_checks c WHERE c.asset_id=p.asset_id)`,[assetIds])).rows;
 for(const row of rows)found.set(row.asset_id+':'+row.rendition,edgeUrl(config,row.object_key));
 return found;
}

/** The fixed address for one stored rendition, when it has an active placement. */
export async function edgeAddressFor(db:SqlClient,config:EdgeConfig,assetId:string,objectKey:string):Promise<string|null> {
 const row=(await db.query<{object_key:string}>(`SELECT p.object_key FROM media_placements p
  WHERE p.asset_id=$1 AND p.object_key=$2 AND p.removed_at IS NULL
   AND NOT EXISTS (SELECT 1 FROM media_placement_checks c WHERE c.asset_id=p.asset_id) LIMIT 1`,[assetId,objectKey])).rows[0];
 return row?edgeUrl(config,row.object_key):null;
}

/** Plain JSON-like values only: a handler that writes the response itself (@Res) returns Express's
 * Response, whose object graph is huge and circular, so walking it would pin the CPU. */
function plain(value:unknown):value is Record<string,unknown>|unknown[] {
 if(value===null||typeof value!=='object')return false;
 if(Array.isArray(value))return true;
 const proto=Object.getPrototypeOf(value);
 return proto===Object.prototype||proto===null;
}
function collect(value:unknown,found:Set<string>,depth=0,seen:WeakSet<object>=new WeakSet()):void {
 if(depth>40||!plain(value)||seen.has(value))return;
 seen.add(value);
 for(const item of Array.isArray(value)?value:Object.values(value)){
  if(typeof item==='string'){if(item.startsWith('/api/media/'))found.add(item);}
  else collect(item,found,depth+1,seen);
 }
}
function replace(value:unknown,swap:Map<string,string>,depth=0):unknown {
 if(depth>40||value===null||typeof value!=='object')return value;
 if(Array.isArray(value)){let changed=false;const next=value.map(item=>{const r=typeof item==='string'?swap.get(item)??item:replace(item,swap,depth+1);if(r!==item)changed=true;return r;});return changed?next:value;}
 if(!plain(value))return value;
 let out:Record<string,unknown>|null=null;
 for(const [key,item] of Object.entries(value)){
  const r=typeof item==='string'?swap.get(item)??item:replace(item,swap,depth+1);
  if(r!==item){out??={...(value as Record<string,unknown>)};out[key]=r;}
 }
 return out??value;
}

/**
 * Replaces /api/media/<id>/content addresses in an answer with their fixed public address when the
 * rendition has an active placement. Never mutates the answer (it may be a cached object).
 */
export async function embedEdgeUrls<T>(db:SqlClient,config:EdgeConfig,body:T):Promise<T> {
 if(!plain(body))return body;
 const found=new Set<string>();collect(body,found);
 if(!found.size)return body;
 const parsed=new Map<string,{assetId:string;rendition:Rendition}>();
 for(const value of found){const p=parseContentPath(value);if(p)parsed.set(value,p);}
 if(!parsed.size)return body;
 const addresses=await edgeAddresses(db,config,[...new Set([...parsed.values()].map(p=>p.assetId))]);
 const swap=new Map<string,string>();
 for(const [value,p] of parsed){const url=addresses.get(p.assetId+':'+p.rendition);if(url)swap.set(value,url);}
 return swap.size?replace(body,swap) as T:body;
}

/**
 * Global interceptor for GET answers (feed, post, profile, shop, Explore, page bundles). Link
 * previews (/api/share) keep API addresses: the web app prefixes them with its own origin, and the
 * content endpoint redirects public files to the fixed address anyway.
 */
export class MediaEdgeInterceptor implements NestInterceptor {
 constructor(private readonly db:SqlClient,private readonly config:()=>EdgeConfig|null=()=>edgeConfig()){}
 intercept(context:ExecutionContext,next:CallHandler):Observable<unknown> {
  const config=this.config();
  const req=context.switchToHttp().getRequest<{method?:string;originalUrl?:string;url?:string}>();
  const path=String(req?.originalUrl??req?.url??'');
  if(!config||req?.method!=='GET'||path.startsWith('/api/share')||path.startsWith('/api/media/'))return next.handle();
  return next.handle().pipe(mergeMap(body=>body===undefined||body===null?from([body]):from(embedEdgeUrls(this.db,config,body).catch(()=>{
   logEvent({level:'warn',event:'media_edge_embed_failed'});return body;
  }))));
 }
}
