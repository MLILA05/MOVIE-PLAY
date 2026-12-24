import test from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcryptjs';
import {adminCredentials} from '../lib/auth.mjs';
import {providerCatalog,providerDetail,providerGrant,reelplexiSource,parseProviderId,providerEnabled,providerKey} from '../lib/reelplexi.mjs';
test('admin credentials normalize whitespace and quotes without accepting plaintext',async()=>{
 const password='Mock-admin-password!';const hash=await bcrypt.hash(password,4);
 const config=adminCredentials({ADMIN_EMAIL:' "Admin@Example.COM" ',ADMIN_PASSWORD_HASH:' "'+hash+'" '});
 assert.equal(config.email,'admin@example.com');assert.ok(await bcrypt.compare(password,config.hash));
 assert.equal(adminCredentials({ADMIN_PASSWORD_HASH:password}).hash,null);
});
test('provider requires key and rights and uses separate ID namespace',()=>{
 assert.equal(providerEnabled({REELPLEXI_API_KEY:'mock',REELPLEXI_RIGHTS_CONFIRMED:'false'}),false);
 assert.equal(parseProviderId('rp:123'),'123');assert.equal(parseProviderId('123'),null);
});
test('provider catalog, detail, exact matching and signed embed grants',async()=>{
 process.env.REELPLEXI_API_KEY='mock-key';process.env.REELPLEXI_RIGHTS_CONFIRMED='true';
 const response=data=>({ok:true,json:async()=>data});
 const calls=[];
 const fetcher=async(url,options)=>{calls.push([url,options]);if(url.includes('/embed/token'))return response({embed_url:'https://api.reelplexi.com/v1/embed/movie/123?token=mock-grant'});if(url.includes('/movies/123'))return response({id:123,title:'Example',release_date:'2024-01-01',stream_url:'secret'});return response({data:[{id:123,title:'Example',release_date:'2024-01-01',poster_url:'https://images.example/test.jpg',stream_url:'secret'}],pagination:{total_pages:2}})};
 const catalog=await providerCatalog('movie',1,'',fetcher);assert.equal(catalog.results[0].id,'rp:123');assert.equal(catalog.results[0].stream_url,undefined);assert.equal(catalog.total_pages,2);
 const detail=await providerDetail('movie','123',null,fetcher);assert.equal(detail.id,'rp:123');
 const result=await reelplexiSource('movie',{title:'Example',release_date:'2024-01-01'},null,null,fetcher);
 assert.equal(new URL(result.url).searchParams.get('token'),'mock-grant');assert.ok(!result.url.includes('mock-key'));
 assert.equal(calls.at(-1)[1].method,'POST');
 assert.equal(await providerGrant('movie','123',null,null,async()=>response({embed_url:'https://untrusted.example/v1/embed/movie/123?token=mock'})),null);
 assert.equal(await providerGrant('movie','123',null,null,async()=>response({embed_url:'https://api.reelplexi.com/v1/embed/movie/123?key=mock-key'})),null);
});

test('normalizes copied provider headers and retries documented Bearer authentication',async()=>{
 assert.equal(providerKey({REELPLEXI_API_KEY:' "Bearer mock-key" '}),'mock-key');
 const headers=[];
 const fetcher=async(url,options)=>{headers.push(options.headers);if(headers.length===1)return {ok:false,status:401}; return {ok:true,status:200,json:async()=>({data:[]})};};
 await providerCatalog('movie',1,'',fetcher);
 assert.equal(headers[0]['X-API-Key'],'mock-key');assert.equal(headers[1].Authorization,'Bearer mock-key');
});

test('uses expiring direct stream only on provider server failure, never on denied access',async()=>{
 const requests=[];
 const fetcher=async(url)=>{requests.push(url);if(url.includes('/embed/token'))return {ok:false,status:500};return {ok:true,status:200,json:async()=>({stream_url:'https://storage.example/movie.mp4?signature=example',expires_at:new Date(Date.now()+60000).toISOString()})};};
 const source=await providerGrant('movie','123',null,null,fetcher);assert.equal(source.kind,'video');assert.ok(source.expiresAt>Date.now());assert.ok(requests.at(-1).endsWith('/stream/movie/123'));
 let calls=0;await assert.rejects(providerGrant('movie','123',null,null,async()=>{calls++;return {ok:false,status:403}}));assert.equal(calls,1);
});
