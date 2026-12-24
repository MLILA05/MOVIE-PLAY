import {reelplexiSource,providerCatalog,providerDetail,providerGrant,parseProviderId,providerEnabled} from '../../../lib/reelplexi.mjs';
import {NextResponse} from 'next/server';
import bcrypt from 'bcryptjs';
import {ObjectId} from 'mongodb';
import {db} from '../../../lib/db.mjs';
import {digest,userFor,sessionFor,limit,adminCredentials} from '../../../lib/auth.mjs';
import {tmdb,catalogRoute,detailRoute} from '../../../lib/tmdb.mjs';
import {sourceKey,normalizeSource,approvedEmbed} from '../../../lib/validation.mjs';
export const runtime='nodejs';
const json=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status)=>json({error},status);
const safeError=e=>{if(e.message==='REELPLEXI_UNAVAILABLE'){console.warn('Reelplexi request:',e.code||e.name);return fail(e.code==='HTTP_401'?'PLAYBACK_PROVIDER_AUTH_FAILED':'PLAYBACK_PROVIDER_UNAVAILABLE',503);}if(['DATABASE_NOT_CONFIGURED','TMDB_NOT_CONFIGURED','TMDB_UNAVAILABLE'].includes(e.message))return fail(e.message,503);console.error('API failure:',e.name,e.code||'');return fail('SERVICE_UNAVAILABLE',503)};
const validEmail=e=>typeof e==='string'&&e.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
function originOK(req){const origin=req.headers.get('origin');return !origin||origin===req.nextUrl.origin||origin===`https://${req.headers.get('host')}`;}
async function current(req){return await userFor(req)}
export async function GET(req,ctx){try{const {path}=await ctx.params;const route=path.join('/');const p=req.nextUrl.searchParams;
 if(route==='catalog'&&p.get('provider')==='reelplexi'){if(!providerEnabled())return fail('PLAYBACK_PROVIDER_UNAVAILABLE',503);const type=p.get('type');if(!['movie','tv'].includes(type))return fail('INVALID_REQUEST',400);return json(await providerCatalog(type,Math.max(1,Math.min(100,Math.floor(Number(p.get('page'))||1))),p.get('q')));}
 if(route==='catalog'){const args=catalogRoute(p);if(!args)return fail('INVALID_REQUEST',400);const result=await tmdb(...args);return json({results:(result.results||[]).filter(x=>!x.adult),total_pages:Math.min(result.total_pages||1,100)});}
 if(route==='detail'&&parseProviderId(p.get('id'))){const type=p.get('type');if(!['movie','tv'].includes(type)||!providerEnabled())return fail('INVALID_REQUEST',400);const result=await providerDetail(type,parseProviderId(p.get('id')),p.get('season'));return result?json(result):fail('NOT_FOUND',404);}
 if(route==='detail'){const detail=detailRoute(p.get('type'),p.get('id'),p.get('season'));if(!detail)return fail('INVALID_REQUEST',400);const result=await tmdb(detail,{language:p.get('lang')==='sw'?'sw-TZ':'en-US'});if(result.adult)return fail('NOT_FOUND',404);return json(result);}
 if(route==='sources'){
 const type=p.get('type'),id=p.get('id'),season=p.get('season'),episode=p.get('episode');const providerId=parseProviderId(id);const key=sourceKey(type,providerId||id,season,episode);if(!key)return fail('INVALID_REQUEST',400);
 let sources=[],status='NO_AUTHORIZED_SOURCE';
 if(!providerId&&process.env.MONGODB_URI){const d=await db();const rows=await d.collection('sources').find({key,enabled:true}).sort({priority:1}).limit(20).toArray();sources=rows.filter(x=>approvedEmbed(x.url,process.env.APPROVED_EMBED_HOSTS)).map(({name,url})=>({name,url}));}
 if(process.env.REELPLEXI_API_KEY&&process.env.REELPLEXI_RIGHTS_CONFIRMED==='true'){
 try{const ip=(req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown').trim();
 if(!await limit('reelplexi:'+digest(ip),30))status='TRY_LATER';
 else if(providerId){const source=await providerGrant(type,providerId,season,episode);if(source)sources.push(source);}else{const detail=await tmdb(detailRoute(type,id,null),{language:'en-US'});if(!detail.adult){const source=await reelplexiSource(type,detail,season,episode);if(source)sources.push(source);}}
 }catch(e){status=e.code==='HTTP_401'?'PLAYBACK_PROVIDER_AUTH_FAILED':'PLAYBACK_PROVIDER_UNAVAILABLE';console.warn('Reelplexi resolver:',e.code||e.name);}
 }
 return json({sources,status:sources.length?'READY':status});
 }
 if(route==='me'){if(!process.env.MONGODB_URI)return json({user:null});return json({user:await current(req)});}
 if(route==='list'){const user=await current(req);if(!user)return fail('SIGN_IN_REQUIRED',401);const d=await db();return json({items:await d.collection('watchlist').find({email:user.email},{projection:{_id:0,email:0}}).limit(300).toArray()});}
 if(route==='admin'){const user=await current(req);if(user?.role!=='admin')return fail('FORBIDDEN',403);const d=await db();const [sources,feedback,users]=await Promise.all([d.collection('sources').find().sort({createdAt:-1}).limit(200).toArray(),d.collection('feedback').find().sort({createdAt:-1}).limit(100).toArray(),d.collection('users').countDocuments()]);return json({sources,feedback,users});}
 return fail('NOT_FOUND',404);
 }catch(e){return safeError(e)}}
export async function POST(req,ctx){try{if(!originOK(req))return fail('FORBIDDEN',403);const {path}=await ctx.params;const route=path.join('/');const raw=await req.text();if(raw.length>16000)return fail('TOO_LARGE',413);let b;try{b=JSON.parse(raw||'{}')}catch{return fail('INVALID_REQUEST',400)}if(!b||typeof b!=='object'||Array.isArray(b))return fail('INVALID_REQUEST',400);
 if(['register','login'].includes(route)){const email=String(b.email||'').trim().toLowerCase(),password=b.password;if(!validEmail(email)||typeof password!=='string'||Buffer.byteLength(password,'utf8')>72||password.length<1)return fail('INVALID_CREDENTIALS',400);const ip=req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';if(!await limit('ip:'+digest(ip),30)||!await limit('auth:'+digest(email),8))return fail('TRY_LATER',429);const d=await db();const {email:admin,hash:adminHash}=adminCredentials();let user;
 if(route==='register'){if(email===admin||password.length<12)return fail('INVALID_CREDENTIALS',400);const name=String(b.name||'').trim().slice(0,80);if(!name)return fail('NAME_REQUIRED',400);await d.collection('users').createIndex({email:1},{unique:true});try{await d.collection('users').insertOne({email,name,passwordHash:await bcrypt.hash(password,12),createdAt:new Date()})}catch(e){if(e.code===11000)return fail('EMAIL_ALREADY_USED',409);throw e;}user={email,name,role:'user'};}
 else if(email===admin){if(!adminHash){console.error('Admin password hash is missing or invalid');return fail('ADMIN_LOGIN_NOT_CONFIGURED',503);}if(!await bcrypt.compare(password,adminHash))return fail('INVALID_CREDENTIALS',401);user={email,name:'Admin',role:'admin'};}
 else{const row=await d.collection('users').findOne({email});if(!row||!await bcrypt.compare(password,row.passwordHash))return fail('INVALID_CREDENTIALS',401);user={email,name:row.name,role:'user'};}
 return await sessionFor(user,json({user}));}
 if(route==='logout'){const token=req.cookies.get('mp_session')?.value;if(token&&process.env.MONGODB_URI){const d=await db();await d.collection('sessions').deleteOne({token:digest(token)})}const r=json({ok:true});r.cookies.delete('mp_session');return r;}
 const user=await current(req);
 if(route==='list'){if(!user)return fail('SIGN_IN_REQUIRED',401);const key=sourceKey(b.type==='tv'?'movie':b.type,parseProviderId(b.id)||b.id);if(!key||!['movie','tv'].includes(b.type))return fail('INVALID_REQUEST',400);const d=await db();const filter={email:user.email,type:b.type,id:String(b.id)};if(b.remove){await d.collection('watchlist').deleteOne(filter)}else{await d.collection('watchlist').createIndex({email:1,type:1,id:1},{unique:true});await d.collection('watchlist').updateOne(filter,{$set:{title:String(b.title||'').slice(0,200),poster:/^\/[\w.-]+$/.test(b.poster||'')|| (parseProviderId(b.id)&&/^https:\/\//.test(b.poster||'')) ? String(b.poster).slice(0,2000):null,updatedAt:new Date()}},{upsert:true})}return json({ok:true});}
 if(route==='feedback'){const message=String(b.message||'').trim().slice(0,1000);if(!message||!['request','report'].includes(b.kind))return fail('INVALID_REQUEST',400);const ip=req.headers.get('x-real-ip')||req.headers.get('x-forwarded-for')?.split(',')[0]||'unknown';if(!await limit('feedback:'+digest(ip),10))return fail('TRY_LATER',429);const d=await db();await d.collection('feedback').insertOne({kind:b.kind,message,email:user?.email||null,createdAt:new Date()});return json({ok:true});}
 if(route.startsWith('admin/')){if(user?.role!=='admin')return fail('FORBIDDEN',403);const d=await db();if(route==='admin/source'){const s=normalizeSource(b,process.env.APPROVED_EMBED_HOSTS);if(!s)return fail('INVALID_SOURCE_OR_RIGHTS',400);await d.collection('sources').createIndex({key:1,url:1},{unique:true});await d.collection('sources').updateOne({key:s.key,url:s.url},{$set:{...s,updatedAt:new Date()},$setOnInsert:{createdAt:new Date()}},{upsert:true});return json({ok:true});}if(route==='admin/remove'||route==='admin/toggle'){if(!ObjectId.isValid(b.id)||typeof b.id!=='string')return fail('INVALID_REQUEST',400);const filter={_id:new ObjectId(b.id)};if(route.endsWith('remove'))await d.collection('sources').deleteOne(filter);else await d.collection('sources').updateOne(filter,{$set:{enabled:b.enabled===true}});return json({ok:true});}}
 return fail('NOT_FOUND',404);
 }catch(e){return safeError(e)}}
