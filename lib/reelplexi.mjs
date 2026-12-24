// Server-only Reelplexi integration. Provider IDs are not TMDB IDs.
export async function reelplexiSource(type, detail, season, episode, fetcher=fetch){
 const key=process.env.REELPLEXI_API_KEY;
 if(!key||process.env.REELPLEXI_RIGHTS_CONFIRMED!=='true')return null;
 const base='https://api.reelplexi.com/v1';
 const title=detail.original_title||detail.original_name||detail.title||detail.name;
 const year=(detail.release_date||detail.first_air_date||'').slice(0,4);
 if(!title||!year)return null;
 const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
 const request=async(path,method='GET')=>{
  const r=await fetcher(base+path,{method,headers:{'X-API-Key':key},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw new Error('REELPLEXI_UNAVAILABLE');
  return r.json();
 };
 const kind=type==='movie'?'movies':'series';
 const q=new URLSearchParams({q:title,year,per_page:'20'});
 const result=await request('/'+kind+'/search?'+q);
 const matches=(Array.isArray(result.data)?result.data:[]).filter(x=>norm(x.title||x.name)===norm(title)&&String(x.release_date||x.first_air_date||'').slice(0,4)===year&&/^\d{1,10}$/.test(String(x.id)));
 if(matches.length!==1)return null;
 const id=String(matches[0].id);
 const params=new URLSearchParams({content_id:id,content_type:type==='movie'?'movie':'series'});
 if(type==='tv'){params.set('season_number',season);params.set('episode_number',episode);}
 const grant=await request('/embed/token?'+params,'POST');
 const url=new URL(grant.embed_url);
 const expected=type==='movie'?'/v1/embed/movie/'+id:'/v1/embed/tv/'+id+'/'+season+'/'+episode;
 if(url.origin!=='https://api.reelplexi.com'||url.pathname!==expected||url.username||url.password||!url.searchParams.get('token')||url.searchParams.has('key'))return null;
 url.searchParams.set('theme','#eab308');
 return {name:'Reelplexi',url:url.href};
}
