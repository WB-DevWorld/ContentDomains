const origin=process.argv[2];
if(!origin)throw new Error('Pass the HTTPS app origin.');
const url=new URL(origin);
if(url.protocol!=='https:'&&url.hostname!=='localhost')throw new Error('Use HTTPS.');
const paths=process.argv.includes('--api-only')?['/api/health/live','/api/health/ready']:['/','/api/health/live','/api/health/ready'];
for(const path of paths){
 const r=await fetch(new URL(path,url),{signal:AbortSignal.timeout(10000),redirect:'manual'});
 if(r.status!==200)throw new Error(path+' returned '+r.status);
 console.log(path+' returned 200');
}
const me=await fetch(new URL('/api/auth/me',url),{signal:AbortSignal.timeout(10000),redirect:'manual'});
if(me.status!==401)throw new Error('Anonymous session check must return401, received '+me.status);
console.log('Anonymous session rejected. Real login, two-account isolation and restore remain separate acceptance checks.');

