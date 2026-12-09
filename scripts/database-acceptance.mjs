import {createRequire} from 'node:module';
import {readFile, readdir} from 'node:fs/promises';
import {createHash, randomUUID} from 'node:crypto';
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));
const {Pool}=require('pg');
const pool=new Pool({connectionString:process.env.DATABASE_URL,connectionTimeoutMillis:5000});
const c=await pool.connect();
try {
 const rows=(await c.query('SELECT name,sha256 FROM schema_migrations ORDER BY name')).rows;
 const dir=new URL('../apps/api/migrations/',import.meta.url);
 const names=(await readdir(dir)).filter(n=>/^\d+.*\.sql$/.test(n)).sort();
 if(rows.length!==names.length)throw new Error('Migration set is incomplete');
 for(const name of names){
  const sha=createHash('sha256').update(await readFile(new URL(name,dir))).digest('hex');
  if(rows.find(r=>r.name===name)?.sha256!==sha)throw new Error('Migration identity mismatch');
 }
 await c.query('BEGIN');
 const accountId=randomUUID();
 await c.query("INSERT INTO accounts(id,kind,display_name) VALUES($1,'personal','Acceptance fixture')",[accountId]);
 const account=(await c.query('SELECT plan FROM accounts WHERE id=$1',[accountId])).rows[0];
 if(account.plan!=='Free')throw new Error('New accounts must start Free');
 await c.query('SAVEPOINT invalid_reference');
 let refused=false;
 try {
  await c.query("INSERT INTO collections(id,account_id,name) VALUES($1,$2,'Invalid owner')",[randomUUID(),randomUUID()]);
 } catch(error) {refused=error.code==='23503';await c.query('ROLLBACK TO SAVEPOINT invalid_reference');}
 if(!refused)throw new Error('Ownership foreign key was not enforced');
 await c.query('ROLLBACK');
 console.log('Real PostgreSQL migrations, exact checksums, Free default and ownership foreign key verified.');
} finally {c.release();await pool.end();}

