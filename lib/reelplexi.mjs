// Server-only authorized provider integration. Never expose a master key.
const base='https://api.reelplexi.com/v1';
const providerId=v=>/^\d{1,10}$/.test(String(v))&&Number(v)>0;
export const parseProviderId=v=>/^rp:[1-9]\d{0,9}$/.test(String(v))?String(v).slice(3):null;
export function providerKey(env=process.env){
 let key=String(env.REELPLEXI_API_KEY||'').trim().replace(/^(['"])(.*)\1$/,'$2').trim();
 key=key.replace(/^(?:X-API-Key\s*:\s*|Authorization\s*:\s*Bearer\s+|Bearer\s+)/i,'').trim();
 return key;
}
export function providerEnabled(env=process.env){return Boolean(providerKey(env))&&env.REELPLEXI_RIGHTS_CONFIRMED==='true';}
function providerError(code){const e=new Error('REELPLEXI_UNAVAILABLE');e.code=code;return e;}
async function request(path,fetcher=fetch,method='GET'){
 if(!providerEnabled())throw providerError('PROVIDER_DISABLED');
 const key=providerKey();
 const options={method,cache:'no-store',redirect:'error'};
 const send=headers=>fetcher(base+path,{...options,headers:{...headers,accept:'application/json'},signal:AbortSignal.timeout(10000)});
 let r=await send({'X-API-Key':key});
 // Both header forms are documented. Retry only a rejected authentication request.
 if(r.status===401)r=await send({Authorization:'Bearer '+key});
 if(!r.ok)throw providerError('HTTP_'+r.status);
 return r.json();
}
function imagePath(value){try{const u=new URL(value);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href;}catch{}return null;}
function normalizeItem(row,type){
 if(!row||!providerId(row.id)||row.adult===true)return null;
 const title=String(row.title||row.name||'').trim();if(!title)return null;
 const date=String(row.release_date||row.first_air_date||'');
 return {id:'rp:'+row.id,title,overview:String(row.overview||''),release_date:date,poster_path:imagePath(row.poster_url),backdrop_path:imagePath(row.backdrop_url),genres:(Array.isArray(row.genres)?row.genres:[]).map((g,i)=>({id:i,name:typeof g==='string'?g:String(g?.name||'')})).filter(g=>g.name),vote_average:Number(row.vote_average)||0,
 seasons:type==='tv'?(Array.isArray(row.seasons)?row.seasons:[]).map((s,i)=>({id:i,season_number:Number(s.season_number||s.number||s.season||s),name:s.name})).filter(s=>providerId(s.season_number)):undefined};
}
export async function providerCatalog(type,page,q,fetcher=fetch){
 const kind=type==='tv'?'series':'movies';const params=new URLSearchParams({page:String(page),per_page:'20'});
 if(q)params.set('q',String(q).slice(0,100));
 const result=await request('/'+kind+(q?'/search':'')+'?'+params,fetcher);
 const rows=Array.isArray(result.data)?result.data:[];
 return {results:rows.map(row=>normalizeItem(row,type)).filter(Boolean),total_pages:Math.max(1,Math.min(100,Number(result.pagination?.total_pages)||1))};
}
export async function providerDetail(type,id,season,fetcher=fetch){
 const kind=type==='tv'?'series':'movies';
 if(season!==null&&season!==undefined){
 if(type!=='tv'||!providerId(season))return null;
 const result=await request('/series/'+id+'/seasons/'+season+'/episodes',fetcher);
 return {episodes:(Array.isArray(result.data)?result.data:[]).filter(e=>providerId(e.episode_number)).map(e=>({id:e.episode_number,episode_number:Number(e.episode_number),name:String(e.title||e.name||'Episode '+e.episode_number),still_path:imagePath(e.still_url)}))};
 }
 const result=await request('/'+kind+'/'+id,fetcher);const item=normalizeItem(result.data||result,type);
 if(item&&type==='tv'&&!item.seasons.length){const n=Math.min(100,Number(result.data?.number_of_seasons||result.number_of_seasons)||1);item.seasons=Array.from({length:n},(_,i)=>({id:i+1,season_number:i+1,name:'Season '+(i+1)}));}
 return item;
}
export async function providerGrant(type,id,season,episode,fetcher=fetch){
 if(!providerEnabled()||!providerId(id)||!['movie','tv'].includes(type))return null;
 if(type==='tv'&&(!providerId(season)||!providerId(episode)))return null;
 const params=new URLSearchParams({content_id:String(id),content_type:type==='movie'?'movie':'series'});
 if(type==='tv'){params.set('season_number',String(season));params.set('episode_number',String(episode));}
 let grant;
 try{grant=await request('/embed/token?'+params,fetcher,'POST');}
 catch(e){
 // The official direct streaming API performs its own plan/rights checks.
 // Only use it after a server-side failure, never after a denied request.
 if(!/^HTTP_5\d\d$/.test(e.code||''))throw e;
 const path=type==='movie'?'/stream/movie/'+id:'/stream/tv/'+id+'/'+season+'/'+episode;
 const data=await request(path,fetcher);
 let stream;try{stream=new URL(data.stream_url);}catch{throw providerError('NO_SIGNED_STREAM');}
 const expiry=Date.parse(data.expires_at);
 if(stream.protocol!=='https:'||stream.username||stream.password||stream.searchParams.has('key')||!Number.isFinite(expiry)||expiry<=Date.now()||stream.href.includes(providerKey())||[...stream.searchParams.values()].some(value=>value.includes(providerKey())))throw providerError('INVALID_SIGNED_STREAM');
 return {name:'Reelplexi',url:stream.href,kind:'video',expiresAt:expiry};
 }
 let url;try{url=new URL(grant.embed_url);}catch{return null;}
 const expected=type==='movie'?'/v1/embed/movie/'+id:'/v1/embed/tv/'+id+'/'+season+'/'+episode;
 if(url.origin!=='https://api.reelplexi.com'||url.pathname!==expected||url.username||url.password||!url.searchParams.get('token')||url.searchParams.has('key'))return null;
 url.searchParams.set('theme','#eab308');
 return {name:'Reelplexi',url:url.href};
}
export async function reelplexiSource(type,detail,season,episode,fetcher=fetch){
 if(!providerEnabled())return null;
 const title=detail.original_title||detail.original_name||detail.title||detail.name;
 const year=(detail.release_date||detail.first_air_date||'').slice(0,4);
 if(!title||!year)return null;
 const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
 const kind=type==='movie'?'movies':'series';
 const q=new URLSearchParams({q:title,year,per_page:'20'});
 const result=await request('/'+kind+'/search?'+q,fetcher);
 const matches=(Array.isArray(result.data)?result.data:[]).filter(x=>norm(x.title||x.name)===norm(title)&&String(x.release_date||x.first_air_date||'').slice(0,4)===year&&providerId(x.id));
 if(matches.length!==1)return null;
 return providerGrant(type,String(matches[0].id),season,episode,fetcher);
}
