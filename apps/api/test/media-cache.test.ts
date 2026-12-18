import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cachePath, cachedObject, mediaCacheConfig, pruneMediaCache } from '../dist/media-cache.js';

function fakeStorage(files:Record<string,Uint8Array>) {
 const calls:string[]=[];
 const s3={send:async(command:{input:{Key:string}})=>{
  calls.push(command.input.Key);
  await new Promise(resolve=>setTimeout(resolve,5));
  const bytes=files[command.input.Key];if(!bytes)throw new Error('missing');
  return {ContentLength:bytes.byteLength,Body:{transformToByteArray:async()=>bytes}};
 }};
 return {s3:s3 as any,calls};
}

test('media cache is off unless a folder is set', () => {
 assert.equal(mediaCacheConfig({}), null);
 assert.equal(mediaCacheConfig({MATLAO_MEDIA_CACHE_DIR:''}), null);
 assert.equal(mediaCacheConfig({MATLAO_MEDIA_CACHE_DIR:'/x',MATLAO_MEDIA_CACHE_MB:'0'}), null);
 assert.deepEqual(mediaCacheConfig({MATLAO_MEDIA_CACHE_DIR:'/x'}), {dir:'/x',maxBytes:1024*1024*1024});
});

test('a stored photo is downloaded once, however many views or at once', async () => {
 const dir=await mkdtemp(join(tmpdir(),'matlao-cache-test-'));
 try{
  const config={dir:join(dir,'c'),maxBytes:1024*1024};
  const {s3,calls}=fakeStorage({'rendered/a/1-sm.webp':new Uint8Array([1,2,3])});
  const paths=await Promise.all([1,2,3].map(()=>cachedObject(config,s3,'b','rendered/a/1-sm.webp')));
  assert.equal(new Set(paths).size,1);
  assert.deepEqual([...await readFile(paths[0]!)],[1,2,3]);
  await cachedObject(config,s3,'b','rendered/a/1-sm.webp');
  assert.equal(calls.length,1);
  await assert.rejects(cachedObject(config,s3,'b','rendered/missing'));
  assert.deepEqual((await readdir(config.dir)).filter(n=>n.endsWith('.part')),[]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('pruning removes the least recently served copies first', async () => {
 const dir=await mkdtemp(join(tmpdir(),'matlao-cache-test-'));
 try{
  const config={dir,maxBytes:250};
  for(const [i,key] of ['old','mid','new'].entries()){
   const path=cachePath(config,key);await writeFile(path,new Uint8Array(100));
   const when=new Date(Date.now()-(3-i)*60000);await utimes(path,when,when);
  }
  assert.equal(await pruneMediaCache(config),1);
  const left=await readdir(dir);
  assert.ok(!left.includes(cachePath(config,'old').split('/').pop()!));
  assert.equal(left.length,2);
 }finally{await rm(dir,{recursive:true,force:true});}
});
