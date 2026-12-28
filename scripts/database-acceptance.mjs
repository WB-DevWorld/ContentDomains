import {createRequire} from 'node:module';
import {readFile, readdir} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));
const {Pool}=require('pg');
const pool=new Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
const c=await pool.connect();
let transaction=false;
try {
 const identity=(await c.query('SELECT current_user AS role,session_user AS login')).rows[0];
 assert.equal(identity.role,'matlao_runtime','Run acceptance with the application runtime role');
 assert.equal(identity.login,'matlao_runtime','Do not substitute an administrator connection');
 const rows=(await c.query('SELECT name,sha256 FROM schema_migrations ORDER BY name')).rows;
 const dir=new URL('../apps/api/migrations/',import.meta.url);
 const names=(await readdir(dir)).filter(n=>/^\d+.*\.sql$/.test(n)).sort();
 if(rows.length!==names.length)throw new Error('Migration set is incomplete');
 for(const name of names){
  const sha=createHash('sha256').update(await readFile(new URL(name,dir))).digest('hex');
  if(rows.find(r=>r.name===name)?.sha256!==sha)throw new Error('Migration identity mismatch');
 }
 await c.query('BEGIN');
 transaction=true;
 const accountId=randomUUID();
 await c.query("INSERT INTO accounts(id,kind,display_name) VALUES($1,'personal','Acceptance fixture')",[accountId]);
 const account=(await c.query('SELECT plan FROM accounts WHERE id=$1',[accountId])).rows[0];
 if(account.plan!=='Free')throw new Error('New accounts must start Free');
 // M-131: post, profile and offer queries call these helpers as the runtime role.
 const shown=(await c.query("SELECT matlao_service_shown('Free',$1::uuid,$2::uuid) AS shown, matlao_free_service_slots() AS slots",[randomUUID(),accountId])).rows[0];
 if(shown.shown!==false||typeof shown.slots!=='number')throw new Error('The runtime role cannot use the service-visibility helpers');
 await c.query('SAVEPOINT invalid_reference');
 let refused=false;
 try {
  await c.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Invalid owner')",[randomUUID(),randomUUID()]);
 } catch(error) {refused=error.code==='23503';await c.query('ROLLBACK TO SAVEPOINT invalid_reference');}
 if(!refused)throw new Error('Ownership foreign key was not enforced');

 // Exercise the new tables through the actual runtime login, not a schema owner.
 // Every fixture and mutation below is rolled back, including on failure. This
 // checks database grants and constraints; API ownership/visibility checks have
 // their own tests and must not be inferred from direct SQL acceptance.
 const peerId=randomUUID();
 const collectionId=randomUUID();
 const placeId=randomUUID();
 const narrationId=randomUUID();
 const postId=randomUUID();
 await c.query("INSERT INTO accounts(id,kind,display_name) VALUES($1,'personal','Social acceptance fixture')",[peerId]);
 await c.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Social acceptance fixture')",[collectionId,accountId]);
 await c.query("INSERT INTO places(id,name,country_code,source) VALUES($1,'Disposable acceptance locality','GH','ci-fixture')",[placeId]);
 await c.query(`INSERT INTO media_assets(id,account_id,kind,file_name,object_key,upload_key,content_type,byte_length,upload_expires_at)
   VALUES($1,$2,'audio','acceptance.wav',$3,$4,'audio/wav',1,now()+interval '1 hour')`,
 [narrationId,accountId,'ci-original/'+narrationId,'ci-upload/'+narrationId]);
 await c.query(`INSERT INTO posts(id,account_id,client_request_id,request_fingerprint,collection_id,place_id,narration_asset_id,status)
   VALUES($1,$2,$3,'disposable-social-fixture',$4,$5,$6,'draft')`,
 [postId,accountId,randomUUID(),collectionId,placeId,narrationId]);

 await c.query('INSERT INTO account_follows(follower_account_id,followee_account_id) VALUES($1,$2)',[accountId,peerId]);
 await c.query("INSERT INTO account_follow_grace(account_id,until_at) VALUES($1,now()+interval '1 hour')",[accountId]);
 await c.query('INSERT INTO post_likes(account_id,post_id) VALUES($1,$2)',[accountId,postId]);
 await c.query('INSERT INTO post_saves(account_id,post_id) VALUES($1,$2)',[accountId,postId]);
 const socialTables=[
  {table:'account_follows',where:'follower_account_id=$1 AND followee_account_id=$2',values:[accountId,peerId],update:"created_at=created_at+interval '1 second'"},
  {table:'account_follow_grace',where:'account_id=$1',values:[accountId],update:"until_at=until_at+interval '1 hour'"},
  {table:'post_likes',where:'account_id=$1 AND post_id=$2',values:[accountId,postId],update:"created_at=created_at+interval '1 second'"},
  {table:'post_saves',where:'account_id=$1 AND post_id=$2',values:[accountId,postId],update:"created_at=created_at+interval '1 second'"},
 ];
 for(const {table,where,values,update} of socialTables){
  // Identifiers and clauses above are fixed source constants; only IDs are bound.
  assert.equal((await c.query(`SELECT 1 FROM ${table} WHERE ${where}`,values)).rowCount,1,table+' runtime read');
  assert.equal((await c.query(`UPDATE ${table} SET ${update} WHERE ${where}`,values)).rowCount,1,table+' runtime update');
  assert.equal((await c.query(`DELETE FROM ${table} WHERE ${where}`,values)).rowCount,1,table+' runtime delete');
  assert.equal((await c.query(`SELECT 1 FROM ${table} WHERE ${where}`,values)).rowCount,0,table+' removal');
 }
 // M-167: the runtime role cannot store two paid bookings for one seller and time.
 const serviceId=randomUUID();
 await c.query(`INSERT INTO content_offerings(id,account_id,client_request_id,request_fingerprint,kind,name,description,place_id)
   VALUES($1,$2,$3,'disposable-booking-fixture','service','Acceptance service','Disposable.',$4)`,[serviceId,accountId,randomUUID(),placeId]);
 const book=(hours,status)=>c.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,status,
     currency,fee_minor,basis_minor,fee_reason,new_client,simulated,paid_at,payment_expires_at)
   VALUES($1,$2,$3,$4,$5,'{"name":"Acceptance service","durationMinutes":60}'::jsonb,'salon',now()+make_interval(hours=>$6),$7,'GHS',100,1000,'intro_free',true,true,now(),now())`,
 [randomUUID(),peerId,accountId,serviceId,randomUUID(),hours,status]);
 await book(48,'requested');
 await book(49,'confirmed');
 await c.query('SAVEPOINT taken_time');
 let taken=false;
 try{await book(48,'requested');}catch(error){taken=error.code==='23P01';await c.query('ROLLBACK TO SAVEPOINT taken_time');}
 if(!taken)throw new Error('Two paid bookings for one time were not refused');
 // M-169: a seller with two people keeps two clients at once, never three.
 const together=(client)=>c.query(`INSERT INTO bookings(id,client_account_id,seller_account_id,offering_id,client_request_id,offering_snapshot,mode,starts_at,status,
     currency,fee_minor,basis_minor,fee_reason,new_client,simulated,paid_at,payment_expires_at,team_size,clients_at_once)
   VALUES($1,$2,$3,$4,$5,'{"name":"Acceptance service","durationMinutes":60}'::jsonb,'salon',now()+make_interval(hours=>72),'requested','GHS',100,1000,'intro_free',true,true,now(),now(),2,2)`,
 [randomUUID(),client,accountId,serviceId,randomUUID()]);
 await together(peerId); await together(peerId);
 await c.query('SAVEPOINT full_time');
 let full=false;
 try{await together(peerId);}catch(error){full=error.code==='23P01';await c.query('ROLLBACK TO SAVEPOINT full_time');}
 if(!full)throw new Error('A third client was accepted for two people');
 await c.query('ROLLBACK');
 transaction=false;
 console.log('Real PostgreSQL migrations, exact checksums, Free default, ownership foreign key, booking limits and runtime DML on all four social tables verified; fixtures rolled back.');
} finally {if(transaction)await c.query('ROLLBACK').catch(()=>{});c.release();await pool.end();}

