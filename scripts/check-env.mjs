// Run: node --env-file=/protected/path/.env scripts/check-env.mjs --publishing
// Prints missing/invalid variable names only. Never prints secret values.
const problems=[];
const required=['APP_ORIGIN','DATABASE_URL','MIGRATION_DATABASE_URL','POSTGRES_PASSWORD','MATLAO_MIGRATOR_PASSWORD','MATLAO_RUNTIME_PASSWORD','AUTH_MODE','ACCESSLOBBY_ISSUER','ACCESSLOBBY_API_URL','ACCESSLOBBY_CLIENT_ID','AUTH_ENCRYPTION_KEY'];
if(process.argv.includes('--publishing'))required.push('B2_ENDPOINT','B2_REGION','B2_BUCKET','B2_ACCESS_KEY_ID','B2_SECRET_ACCESS_KEY');
for(const key of required)if(!process.env[key]||/CHANGE_ME|REPLACE_ME/.test(process.env[key]))problems.push(key+' is missing or a placeholder');
if(process.env.AUTH_MODE!=='accesslobby')problems.push('AUTH_MODE must be accesslobby for a login release');
if(process.env.ACCESSLOBBY_SESSION_RENEWAL_ENABLED!==undefined&&!['true','false'].includes(process.env.ACCESSLOBBY_SESSION_RENEWAL_ENABLED))problems.push('ACCESSLOBBY_SESSION_RENEWAL_ENABLED must be true or false');
if(process.env.AUTH_TRUST_CF_CONNECTING_IP!==undefined&&!['true','false'].includes(process.env.AUTH_TRUST_CF_CONNECTING_IP))problems.push('AUTH_TRUST_CF_CONNECTING_IP must be true or false');
if(process.env.MATLAO_AUTO_ARTICLES!==undefined&&!['true','false'].includes(process.env.MATLAO_AUTO_ARTICLES))problems.push('MATLAO_AUTO_ARTICLES must be true or false');
if(process.env.MATLAO_ORGANIZATIONS!==undefined&&!['true','false'].includes(process.env.MATLAO_ORGANIZATIONS))problems.push('MATLAO_ORGANIZATIONS must be true or false');
if(process.env.MATLAO_AUTO_ARTICLES==='true'){
 // Transcription always needs OpenAI. Claude needs its own key when an admin chooses it.
 const provider=process.env.MATLAO_ARTICLE_PROVIDER||'openai';
 if(!['openai','anthropic'].includes(provider))problems.push('MATLAO_ARTICLE_PROVIDER must be openai or anthropic');
 if(!process.env.OPENAI_API_KEY||/CHANGE_ME|REPLACE_ME/.test(process.env.OPENAI_API_KEY))problems.push('OPENAI_API_KEY is missing or a placeholder');
 if(provider==='anthropic'&&(!process.env.ANTHROPIC_API_KEY||/CHANGE_ME|REPLACE_ME/.test(process.env.ANTHROPIC_API_KEY)))problems.push('ANTHROPIC_API_KEY is missing or a placeholder');
}
for(const key of ['APP_ORIGIN','ACCESSLOBBY_ISSUER','ACCESSLOBBY_API_URL','B2_ENDPOINT']){
 if(!process.env[key])continue;
 try{
  const u=new URL(process.env[key]);
  if(u.protocol!=='https:'||u.username||u.password||u.hash||u.search)problems.push(key+' must be a clean HTTPS URL');
  if(key==='APP_ORIGIN'&&u.pathname!=='/')problems.push('APP_ORIGIN must not contain an app path');
 }catch{problems.push(key+' is not a URL');}
}
const key=process.env.AUTH_ENCRYPTION_KEY||'';
if(Buffer.from(key,'base64').length!==32||Buffer.from(key,'base64').toString('base64')!==key)problems.push('AUTH_ENCRYPTION_KEY must be canonical base64 for 32 random bytes');
if(process.env.NODE_ENV!=='production')problems.push('NODE_ENV must be production on staging and production hosts');
if(process.env.NEXT_PUBLIC_MATLAO_MODE&&process.env.NEXT_PUBLIC_MATLAO_MODE!=='connected')problems.push('NEXT_PUBLIC_MATLAO_MODE must be connected');
const databaseUrls={};
for(const [name,role,passwordName] of [['DATABASE_URL','matlao_runtime','MATLAO_RUNTIME_PASSWORD'],['MIGRATION_DATABASE_URL','matlao_migrator','MATLAO_MIGRATOR_PASSWORD']]){
 try{
  const u=new URL(process.env[name]||'');
  if(!['postgres:','postgresql:'].includes(u.protocol)||u.username!==role)throw new Error();
  if(['user','password','host','port','dbname','database','options'].some(k=>u.searchParams.has(k)))throw new Error();
  const password=decodeURIComponent(u.password);
  if(password.length<32||password!==process.env[passwordName])problems.push(name+' password must match its distinct bootstrap password of at least 32 characters (percent-encode URL characters)');
  databaseUrls[name]=u;
 }catch{problems.push(name+' must use its assigned non-superuser role and cannot override connection identity in query parameters');}
}
const runtime=databaseUrls.DATABASE_URL,migration=databaseUrls.MIGRATION_DATABASE_URL;
if(runtime&&migration&&(runtime.hostname!==migration.hostname||(runtime.port||'5432')!==(migration.port||'5432')||runtime.pathname!==migration.pathname))problems.push('Database connections must identify the same Matlao host, port and database');
const passwords=['POSTGRES_PASSWORD','MATLAO_MIGRATOR_PASSWORD','MATLAO_RUNTIME_PASSWORD'].map(k=>process.env[k]);
if(passwords.some(p=>!p||p.length<32)||new Set(passwords).size!==3)problems.push('Database admin, migrator and runtime passwords must be distinct values of at least 32 characters');
if(problems.length){for(const p of [...new Set(problems)])console.error(p);process.exitCode=1;}
else console.log('Required configuration shape is valid. This does not prove provider credentials or a live login.');

