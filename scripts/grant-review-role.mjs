import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
const [identityId,role,operatorReference]=process.argv.slice(2);
if(!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(identityId||''))throw new Error('Pass the exact verified local identity UUID.');
if(!['admin','moderator','account_manager','finance','campaigns','shop'].includes(role))throw new Error('Role must be admin, moderator, account_manager, finance, campaigns or shop.');
if(!operatorReference||operatorReference.trim().length<10||operatorReference.length>1000)throw new Error('Pass a meaningful operator approval reference.');
if(!process.env.MIGRATION_DATABASE_URL)throw new Error('Use the protected operator environment with MIGRATION_DATABASE_URL; the app runtime cannot grant staff roles.');
const require=createRequire(new URL('../apps/api/package.json',import.meta.url));
const {Pool}=require('pg');
const pool=new Pool({connectionString:process.env.MIGRATION_DATABASE_URL,connectionTimeoutMillis:5000});
const c=await pool.connect();
try {
 await c.query('BEGIN');
 const found=await c.query('SELECT id,account_id FROM identities WHERE id=$1 FOR SHARE',[identityId]);
 if(found.rows.length!==1)throw new Error('The verified identity must sign in before a grant can be assigned.');
 await c.query('INSERT INTO staff_roles(identity_id,role) VALUES($1,$2) ON CONFLICT DO NOTHING',[identityId,role]);
 await c.query('INSERT INTO audit_events(id,actor_id,account_id,action,resource_id,metadata) VALUES($1,NULL,$2,$3,$4,$5::jsonb)',[randomUUID(),found.rows[0].account_id,'operator.staff_role_granted',identityId,JSON.stringify({role,operatorReference,method:'protected_operator_cli'})]);
 await c.query('COMMIT');
 console.log('Operator grant recorded. Reload the intended user session and verify the staff capability.');
} catch(error) {await c.query('ROLLBACK');throw error;}
finally{c.release();await pool.end();}

