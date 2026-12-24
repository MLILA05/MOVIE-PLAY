export const validId = value => /^\d{1,10}$/.test(String(value)) && Number(value)>0;
export const validType = value => ['movie','tv'].includes(value);
export function sourceKey(type,id,season,episode){if(!validType(type)||!validId(id))return null;if(type==='movie')return `movie:${id}`;if(!validId(season)||!validId(episode))return null;return `tv:${id}:${season}:${episode}`;}
export function approvedEmbed(value, extra=''){
 try{const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port||u.hash)return null;
 if(['www.youtube.com','www.youtube-nocookie.com'].includes(u.hostname)){if(!/^\/embed\/[\w-]{11}$/.test(u.pathname))return null;return `https://www.youtube-nocookie.com${u.pathname}`;}
 if(u.hostname==='archive.org'){if(!/^\/embed\/[A-Za-z0-9_.-]+$/.test(u.pathname))return null;return `https://archive.org${u.pathname}`;}
 if(extra.split(',').map(s=>s.trim().toLowerCase()).filter(Boolean).includes(u.hostname))return u.href;
 }catch{}return null;
}
export function normalizeSource(body,extra=''){const key=sourceKey(body.type,body.id,body.season,body.episode);const url=approvedEmbed(body.url,extra);const name=String(body.name||'').trim().slice(0,80);const rights=String(body.rights||'').trim().slice(0,1000);if(!key||!url||!name||rights.length<12||body.confirmed!==true) return null;return {key,url,name,rights,priority:Math.max(0,Math.min(1000,Number(body.priority)||0)),enabled:body.enabled!==false};}
