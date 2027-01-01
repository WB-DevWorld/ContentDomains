import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GetObjectCommand, type S3Client } from '@aws-sdk/client-s3';

/**
 * A copy of stored photos on the API server's own disk (16 Dec 2026).
 *
 * Every photo view used to be a redirect to a signed Backblaze link, so each view on each device
 * was one Backblaze download. Staging hit the account's daily download cap and every photo broke.
 * Rendered photo files never change (each key carries the job's lease token), so a copy kept by
 * key is always right. Who may see a file is still checked on every request before this is used.
 *
 * Turned on by MATLAO_MEDIA_CACHE_DIR. MATLAO_MEDIA_CACHE_MB caps the folder (default 1024);
 * the least recently served files go first.
 */
export type MediaCacheConfig={dir:string;maxBytes:number};

export function mediaCacheConfig(env:NodeJS.ProcessEnv=process.env):MediaCacheConfig|null {
 const dir=env.MATLAO_MEDIA_CACHE_DIR?.trim();
 if(!dir)return null;
 const mb=Number(env.MATLAO_MEDIA_CACHE_MB??1024);
 if(!Number.isFinite(mb)||mb<=0)return null;
 return {dir,maxBytes:Math.floor(mb*1024*1024)};
}

export function cachePath(config:MediaCacheConfig,key:string):string {
 return join(config.dir,createHash('sha256').update(key).digest('hex'));
}

/** Files bigger than this are not copied; they keep the signed redirect. */
export const MAX_CACHED_FILE_BYTES=15*1024*1024;

const inFlight=new Map<string,Promise<string|null>>();
let writesSincePrune=0;

/**
 * The path of a local copy of `key`, fetching it from storage once if needed.
 * Returns null when the file is too large to keep; storage errors are thrown.
 */
export function cachedObject(config:MediaCacheConfig,s3:S3Client,bucket:string,key:string):Promise<string|null> {
 return cachedFile(config,key,async()=>{
  const result=await s3.send(new GetObjectCommand({Bucket:bucket,Key:key}),{abortSignal:AbortSignal.timeout(45000)});
  if(Number(result.ContentLength??0)>MAX_CACHED_FILE_BYTES){result.Body?.transformToWebStream().cancel().catch(()=>{});return null;}
  const bytes=await result.Body?.transformToByteArray();
  if(!bytes)throw new Error('Stored file unavailable.');
  return bytes;
 });
}

/** The path of the copy kept under `key`, which `make` makes when there is none. Asked for twice at once, it is made once. */
export async function cachedFile(config:MediaCacheConfig,key:string,make:()=>Promise<Uint8Array|null>):Promise<string|null> {
 const path=cachePath(config,key);
 const found=await stat(path).catch(()=>null);
 if(found?.isFile()){
  // Mark it as recently served so pruning keeps it.
  const now=new Date();utimes(path,now,now).catch(()=>{});
  return path;
 }
 const running=inFlight.get(path);
 if(running)return running;
 const fetching=(async()=>{
  const bytes=await make();
  if(!bytes||bytes.byteLength>MAX_CACHED_FILE_BYTES)return null;
  await mkdir(config.dir,{recursive:true,mode:0o700});
  // Write then rename, so another API process never serves half a file.
  const temp=path+'.'+randomUUID()+'.part';
  await writeFile(temp,bytes,{flag:'wx',mode:0o600});
  await rename(temp,path);
  if(++writesSincePrune>=25){writesSincePrune=0;pruneMediaCache(config).catch(()=>{});}
  return path;
 })();
 inFlight.set(path,fetching);
 try{return await fetching;}finally{inFlight.delete(path);}
}

/** Deletes the least recently served copies until the folder is under its cap. */
export async function pruneMediaCache(config:MediaCacheConfig):Promise<number> {
 const names=await readdir(config.dir).catch(()=>[] as string[]);
 const files:{path:string;size:number;used:number}[]=[];
 for(const name of names){
  const path=join(config.dir,name);
  const info=await stat(path).catch(()=>null);
  if(!info?.isFile())continue;
  // Leftover partial writes older than ten minutes are always removed.
  if(name.endsWith('.part')){if(Date.now()-info.mtimeMs>600000)await rm(path,{force:true});continue;}
  files.push({path,size:info.size,used:info.mtimeMs});
 }
 let total=files.reduce((sum,f)=>sum+f.size,0),removed=0;
 if(total<=config.maxBytes)return 0;
 files.sort((a,b)=>a.used-b.used);
 for(const file of files){
  if(total<=config.maxBytes*0.9)break;
  await rm(file.path,{force:true});total-=file.size;removed++;
 }
 return removed;
}
