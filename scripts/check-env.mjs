// Run: node --env-file=/protected/path/.env scripts/check-env.mjs --publishing
//      node --env-file=/etc/matlao/production.env scripts/check-env.mjs --production
// --production (M-121) adds the production rules below and implies --publishing.
//   --expect-origin <https origin>  only for a rehearsal: the origin production must use
//                                    (default https://matlao.com)
//   --part=app                     work split over servers (M-217): the app server's settings only
//   --allow-open-signup             once the owner opens sign-up (pilot is invite-only)
// Prints missing/invalid variable names only. Never prints secret values.
const problems=[];
const production=process.argv.includes('--production');
// --part=app: only this server's settings (M-217, work split over servers). What belongs to the database
// and the workers server is typed there and is not known here.
const part=process.argv.find(a=>a.startsWith('--part='))?.slice(7);
if(part!==undefined&&part!=='app'){console.error('--part can only be app');process.exit(2);}
const elsewhere=/^(POSTGRES_PASSWORD|MATLAO_MIGRATOR_PASSWORD|MATLAO_RUNTIME_PASSWORD|MATLAO_BACKUP_[A-Z0-9_]+|Database admin)/;
const required=['APP_ORIGIN','DATABASE_URL','MIGRATION_DATABASE_URL','POSTGRES_PASSWORD','MATLAO_MIGRATOR_PASSWORD','MATLAO_RUNTIME_PASSWORD','AUTH_MODE','ACCESSLOBBY_ISSUER','ACCESSLOBBY_API_URL','ACCESSLOBBY_CLIENT_ID','AUTH_ENCRYPTION_KEY'];
if(production||process.argv.includes('--publishing'))required.push('B2_ENDPOINT','B2_REGION','B2_BUCKET','B2_ACCESS_KEY_ID','B2_SECRET_ACCESS_KEY');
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
  if(password.length<32||(!part&&password!==process.env[passwordName]))problems.push(name+' password must match its distinct bootstrap password of at least 32 characters (percent-encode URL characters)');
  if(part&&u.searchParams.get('sslmode')!=='no-verify')problems.push(name+' needs ?sslmode=no-verify at its end: the database on its own server refuses plain connections');
  databaseUrls[name]=u;
 }catch{problems.push(name+' must use its assigned non-superuser role and cannot override connection identity in query parameters');}
}
const runtime=databaseUrls.DATABASE_URL,migration=databaseUrls.MIGRATION_DATABASE_URL;
if(runtime&&migration&&(runtime.hostname!==migration.hostname||(runtime.port||'5432')!==(migration.port||'5432')||runtime.pathname!==migration.pathname))problems.push('Database connections must identify the same Matlao host, port and database');
const passwords=['POSTGRES_PASSWORD','MATLAO_MIGRATOR_PASSWORD','MATLAO_RUNTIME_PASSWORD'].map(k=>process.env[k]);
if(passwords.some(p=>!p||p.length<32)||new Set(passwords).size!==3)problems.push('Database admin, migrator and runtime passwords must be distinct values of at least 32 characters');
if(production)checkProduction();
function checkProduction(){
 const env=process.env;
 const set=k=>Boolean(env[k])&&!/CHANGE_ME|REPLACE_ME/.test(env[k]);
 const need=k=>{if(!set(k))problems.push(k+' is missing or a placeholder');};
 const originIndex=process.argv.indexOf('--expect-origin');
 const expectedOrigin=originIndex===-1?'https://matlao.com':process.argv[originIndex+1];
 if(!/^https:\/\/[a-z0-9.-]+$/.test(expectedOrigin||''))problems.push('--expect-origin needs a bare https origin');
 else if(env.APP_ORIGIN&&env.APP_ORIGIN.replace(/\/$/,'')!==expectedOrigin)problems.push('APP_ORIGIN must be '+expectedOrigin+' in production');
 ['ACCESSLOBBY_CLIENT_SECRET','MATLAO_SETTINGS_ENCRYPTION_KEY','PROMOTION_TOKEN_SECRET','APP_REVISION','MATLAO_API_IMAGE','MATLAO_WEB_IMAGE','POSTGRES_IMAGE',
  'MATLAO_MAIL_FROM',
  'MATLAO_BACKUP_S3_ENDPOINT','MATLAO_BACKUP_S3_BUCKET','MATLAO_BACKUP_S3_ACCESS_KEY_ID','MATLAO_BACKUP_S3_SECRET_ACCESS_KEY','MATLAO_BACKUP_PASSPHRASE_FILE'].forEach(need);
 const settingsKey=env.MATLAO_SETTINGS_ENCRYPTION_KEY||'';
 if(settingsKey&&(Buffer.from(settingsKey,'base64').length!==32||Buffer.from(settingsKey,'base64').toString('base64')!==settingsKey))problems.push('MATLAO_SETTINGS_ENCRYPTION_KEY must be canonical base64 for 32 random bytes');
 if(settingsKey&&settingsKey===env.AUTH_ENCRYPTION_KEY)problems.push('MATLAO_SETTINGS_ENCRYPTION_KEY and AUTH_ENCRYPTION_KEY must be different keys');
 if(set('PROMOTION_TOKEN_SECRET')&&env.PROMOTION_TOKEN_SECRET.length<32)problems.push('PROMOTION_TOKEN_SECRET must be at least 32 characters');
 if(set('APP_REVISION')&&!/^[0-9a-f]{40}$/.test(env.APP_REVISION))problems.push('APP_REVISION must be the full 40-character source SHA');
 for(const k of ['MATLAO_API_IMAGE','MATLAO_WEB_IMAGE','POSTGRES_IMAGE'])if(set(k)&&!/@sha256:[0-9a-f]{64}$/.test(env[k]))problems.push(k+' must be pinned to an image digest (@sha256:...)');
 if(set('POSTGRES_IMAGE')&&!/^(docker\.io\/)?(library\/)?postgres:17/.test(env.POSTGRES_IMAGE))problems.push('POSTGRES_IMAGE must be a postgres:17 image');
 // Sign-up: invite-only pilot (M-066, M-121). The production compose default is invite.
 if(env.MATLAO_SIGNUP_MODE&&env.MATLAO_SIGNUP_MODE!=='invite'&&!(env.MATLAO_SIGNUP_MODE==='open'&&process.argv.includes('--allow-open-signup')))problems.push('MATLAO_SIGNUP_MODE must be invite (or empty) for the pilot');
 const staffSeconds=Number(env.STAFF_SESSION_LIFETIME_SECONDS||3600);
 if(!(staffSeconds>0&&staffSeconds<=3600))problems.push('STAFF_SESSION_LIFETIME_SECONDS must be at most 3600 in production');
 // Payments (M-056, M-119). simulate is staging only; live needs live keys.
 const mode=env.MATLAO_BILLING_MODE||'';
 if(mode==='simulate')problems.push('MATLAO_BILLING_MODE=simulate is refused in production');
 else if(!['','test','live'].includes(mode))problems.push('MATLAO_BILLING_MODE must be empty, test or live');
 const provider=env.MATLAO_BILLING_PROVIDER||'';
 if(!['','woocommerce','paystack','medusa'].includes(provider))problems.push('MATLAO_BILLING_PROVIDER must be empty, woocommerce, paystack or medusa');
 const secretKey=env.PAYSTACK_SECRET_KEY||'',publicKey=env.PAYSTACK_PUBLIC_KEY||'';
 if(mode==='live'&&(/^sk_test_/.test(secretKey)||/^pk_test_/.test(publicKey)))problems.push('Paystack test keys are refused with MATLAO_BILLING_MODE=live');
 if(provider==='paystack'&&mode==='live'){
  if(!/^sk_live_[A-Za-z0-9]+$/.test(secretKey))problems.push('PAYSTACK_SECRET_KEY must be a live secret key (sk_live_...) in live mode');
  if(publicKey&&!/^pk_live_[A-Za-z0-9]+$/.test(publicKey))problems.push('PAYSTACK_PUBLIC_KEY must be a live public key (pk_live_...) in live mode');
 }
 if(provider==='paystack'&&mode==='test')console.warn('Note: production is set to Paystack test mode; no real money moves until the owner sets live keys.');
 if(provider==='medusa'&&mode==='test'&&secretKey)console.warn('Note: members can top up wallets with test money while PAYSTACK_SECRET_KEY is set; leave it empty in production.');
 // Plan payments through Medusa (M-150): its address and the shared secret, right whenever either is set.
 if(provider==='medusa'||env.MATLAO_PLANS_SECRET||env.MATLAO_PLANS_MEDUSA_URL){
  need('MATLAO_PLANS_MEDUSA_URL');need('MATLAO_PLANS_SECRET');
  if(set('MATLAO_PLANS_MEDUSA_URL')){try{const u=new URL(env.MATLAO_PLANS_MEDUSA_URL);if(u.protocol!=='https:')throw 0;if(/staging/i.test(u.hostname))problems.push('MATLAO_PLANS_MEDUSA_URL points at staging');}catch{problems.push('MATLAO_PLANS_MEDUSA_URL must be an https URL');}}
  if(set('MATLAO_PLANS_SECRET')&&env.MATLAO_PLANS_SECRET.length<32)problems.push('MATLAO_PLANS_SECRET must be at least 32 characters');
 }
 // Wallet top-ups through Medusa (M-150): real money only, and only once the owner has opened them.
 const topUps=env.MATLAO_WALLET_TOPUPS||'';
 if(topUps&&topUps!=='live')problems.push('MATLAO_WALLET_TOPUPS must be empty or live in production');
 if(topUps==='live'){
  if(mode!=='live')problems.push('MATLAO_WALLET_TOPUPS=live needs MATLAO_BILLING_MODE=live');
  need('MATLAO_PLANS_MEDUSA_URL');need('MATLAO_PLANS_SECRET');
  console.warn("Note: wallet top-ups take real money. This needs the wallet's legal check and the owner's yes.");
 }
 // Mail (M-104, M-120): SMTP, or Forward Email's HTTPS API where mail ports are blocked.
 if(!set('MATLAO_SMTP_URL')&&!set('FORWARDEMAIL_API_TOKEN'))problems.push('MATLAO_SMTP_URL is missing (or set FORWARDEMAIL_API_TOKEN)');
 if(set('MATLAO_SMTP_URL')){try{if(!['smtp:','smtps:'].includes(new URL(env.MATLAO_SMTP_URL).protocol))throw 0;}catch{problems.push('MATLAO_SMTP_URL must be an smtp:// or smtps:// address');}}
 // Backups go off the host, encrypted, to a bucket of their own.
 if(set('MATLAO_BACKUP_S3_ENDPOINT')){try{if(new URL(env.MATLAO_BACKUP_S3_ENDPOINT).protocol!=='https:')throw 0;}catch{problems.push('MATLAO_BACKUP_S3_ENDPOINT must be an https URL');}}
 if(set('MATLAO_BACKUP_PASSPHRASE_FILE')&&!env.MATLAO_BACKUP_PASSPHRASE_FILE.startsWith('/'))problems.push('MATLAO_BACKUP_PASSPHRASE_FILE must be an absolute path to a root-only file');
 const backupBucket=env.MATLAO_BACKUP_S3_BUCKET||'';
 if(backupBucket&&[env.B2_BUCKET,env.R2_BUCKET].includes(backupBucket))problems.push('MATLAO_BACKUP_S3_BUCKET must be separate from the media buckets');
 if(set('MATLAO_BACKUP_S3_ACCESS_KEY_ID')&&[env.B2_ACCESS_KEY_ID,env.R2_ACCESS_KEY_ID].includes(env.MATLAO_BACKUP_S3_ACCESS_KEY_ID))problems.push('MATLAO_BACKUP_S3_ACCESS_KEY_ID must be a key of its own, not a media key');
 // The second copy of members' files (M-172) is all or nothing, in a bucket and with a key of its own.
 const copy=['MATLAO_MEDIA_COPY_S3_ENDPOINT','MATLAO_MEDIA_COPY_S3_BUCKET','MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID','MATLAO_MEDIA_COPY_S3_SECRET_ACCESS_KEY'];
 if(copy.every(k=>!env[k]))console.warn('Note: members\' files have one copy only; set MATLAO_MEDIA_COPY_S3_* to keep a second one.');
 else if(!copy.every(set))problems.push('Set all of '+copy.join(', ')+' or none');
 if(set('MATLAO_MEDIA_COPY_S3_ENDPOINT')){try{if(new URL(env.MATLAO_MEDIA_COPY_S3_ENDPOINT).protocol!=='https:')throw 0;}catch{problems.push('MATLAO_MEDIA_COPY_S3_ENDPOINT must be an https URL');}}
 if(set('MATLAO_MEDIA_COPY_S3_BUCKET')&&[env.B2_BUCKET,env.R2_BUCKET,backupBucket].includes(env.MATLAO_MEDIA_COPY_S3_BUCKET))problems.push('MATLAO_MEDIA_COPY_S3_BUCKET must be separate from the media and backup buckets');
 if(set('MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID')&&[env.B2_ACCESS_KEY_ID,env.R2_ACCESS_KEY_ID].includes(env.MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID))problems.push('MATLAO_MEDIA_COPY_S3_ACCESS_KEY_ID must be a key of its own, not a media key');
 // Public media on R2 (M-118) is all or nothing.
 const r2=['R2_ENDPOINT','R2_BUCKET','R2_ACCESS_KEY_ID','R2_SECRET_ACCESS_KEY','MATLAO_MEDIA_PUBLIC_BASE_URL'];
 if(r2.some(k=>env[k])&&!r2.every(set))problems.push('Set all of '+r2.join(', ')+' or none');
 // Without these two a photo that was removed or made private stays in Cloudflare's cache.
 if(set('R2_BUCKET')){need('CLOUDFLARE_API_TOKEN');need('CLOUDFLARE_ZONE_ID');}
 if(set('MATLAO_MEDIA_PUBLIC_BASE_URL')){try{if(new URL(env.MATLAO_MEDIA_PUBLIC_BASE_URL).protocol!=='https:')throw 0;}catch{problems.push('MATLAO_MEDIA_PUBLIC_BASE_URL must be an https URL');}}
 // Sending members' requests to purchasing (M-184) needs both the address and the login.
 if(Boolean(env.MATLAO_PURCHASING_URL)!==Boolean(env.MATLAO_PURCHASING_LOGIN))problems.push('Set both MATLAO_PURCHASING_URL and MATLAO_PURCHASING_LOGIN, or neither');
 if(env.MATLAO_PURCHASING_LOGIN&&!/^[A-Za-z0-9]{8,64}:[A-Za-z0-9]{8,64}$/.test(env.MATLAO_PURCHASING_LOGIN.trim()))problems.push('MATLAO_PURCHASING_LOGIN must be the key and the secret with a colon between them');
 // Nothing may point at staging: hosts, buckets, shop or identity.
 for(const k of ['APP_ORIGIN','ACCESSLOBBY_ISSUER','ACCESSLOBBY_API_URL','ACCESSLOBBY_ACCOUNT_URL','B2_BUCKET','R2_BUCKET','MATLAO_MEDIA_PUBLIC_BASE_URL','MATLAO_BACKUP_S3_BUCKET','MATLAO_BACKUP_S3_PREFIX','MATLAO_MEDIA_COPY_S3_BUCKET','WOOCOMMERCE_URL','MATLAO_SHOP_STORES','MATLAO_PURCHASING_URL','MATLAO_MAIL_FROM'])
  if(env[k]&&/staging|localhost|127\.0\.0\.1/i.test(env[k]))problems.push(k+' points at staging or a local address');
 for(const k of ['MATLAO_TRAEFIK_ENABLE','AUTH_TRUST_CF_CONNECTING_IP'])if(env[k]!==undefined&&env[k]!==''&&!['true','false'].includes(env[k]))problems.push(k+' must be true or false');
}
if(part)problems.splice(0,problems.length,...problems.filter(p=>!elsewhere.test(p)));
if(problems.length){for(const p of [...new Set(problems)])console.error(p);process.exitCode=1;}
else console.log('Required configuration shape is valid. This does not prove provider credentials or a live login.');

