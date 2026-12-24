import {randomBytes,createHash} from 'node:crypto';
import {db} from './db.mjs';
// Accept copied values with surrounding whitespace or one pair of quotes, not plaintext.
export function adminCredentials(env=process.env){
 const clean=v=>String(v||'').trim().replace(/^(['"])(.*)\1$/,'$2').trim();
 const email=clean(env.ADMIN_EMAIL).toLowerCase();
 const value=clean(env.ADMIN_PASSWORD_HASH);
 const hash=/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(value)?value:null;
 return {email,hash};
}
export const digest=v=>createHash('sha256').update(v).digest('hex');
export async function userFor(request){const token=request.cookies.get('mp_session')?.value;if(!token||!/^[a-f0-9]{64}$/.test(token))return null;const d=await db();const session=await d.collection('sessions').findOne({token:digest(token),expires:{$gt:new Date()}});if(!session)return null;if(session.role==='admin'){const {email,hash}=adminCredentials();if(!hash||session.email!==email||session.adminCredential!==digest(hash))return null;}return {email:session.email,role:session.role,name:session.name};}
export async function sessionFor(user,response){const token=randomBytes(32).toString('hex');const maxAge=60*60*24*14;const d=await db();await d.collection('sessions').createIndex({expires:1},{expireAfterSeconds:0});await d.collection('sessions').insertOne({token:digest(token),email:user.email,name:user.name,role:user.role,...(user.role==='admin'?{adminCredential:digest(adminCredentials().hash)}:{}),expires:new Date(Date.now()+maxAge*1000)});response.cookies.set('mp_session',token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge});return response;}
export async function limit(key,max=10,seconds=600){const d=await db();const slot=Math.floor(Date.now()/(seconds*1000));await d.collection('limits').createIndex({expires:1},{expireAfterSeconds:0});const result=await d.collection('limits').findOneAndUpdate({_id:`${key}:${slot}`},{$inc:{count:1},$setOnInsert:{expires:new Date((slot+2)*seconds*1000)}},{upsert:true,returnDocument:'after'});return result.count<=max;}
