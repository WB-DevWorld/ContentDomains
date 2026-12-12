const origin=process.argv[2];
if(!origin)throw new Error('Pass the HTTPS app origin.');
const url=new URL(origin);
if(url.protocol!=='https:'&&url.hostname!=='localhost')throw new Error('Use HTTPS.');
const revisionIndex=process.argv.indexOf('--expect-revision');
const expectedRevision=revisionIndex===-1?undefined:process.argv[revisionIndex+1];
if(revisionIndex!==-1&&!/^[a-f0-9]{40}$/.test(expectedRevision??''))throw new Error('--expect-revision requires the exact 40-character source SHA.');
const paths=process.argv.includes('--api-only')?['/api/health/live','/api/health/ready']:['/','/api/health/live','/api/health/ready'];
for(const path of paths){
 const r=await fetch(new URL(path,url),{signal:AbortSignal.timeout(10000),redirect:'manual'});
 if(r.status!==200)throw new Error(path+' returned '+r.status);
 if(expectedRevision&&path.startsWith('/api/health/')){
  const health=await r.json();
  if(health.revision!==expectedRevision)throw new Error(path+' returned a different source revision; check routing and deployed release.');
 }
 console.log(path+' returned 200');
}
if(expectedRevision)console.log('Both health endpoints returned the expected source revision.');
const me=await fetch(new URL('/api/auth/me',url),{signal:AbortSignal.timeout(10000),redirect:'manual'});
if(me.status!==401)throw new Error('Anonymous session check must return401, received '+me.status);
console.log('Anonymous session rejected. Real login, two-account isolation and restore remain separate acceptance checks.');

