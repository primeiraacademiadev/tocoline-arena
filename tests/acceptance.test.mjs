import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {VirtualApiClient} from '@virtual-api/client-sdk';

const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
test('published image and SDKs: independent Arena, parallel isolated state, injected fault and cleanup',{timeout:30000},async()=>{
 assert.equal((await sdk.health()).status,'ok');
 const project=await sdk.project();
 assert.equal(project.manifest.name,'TOConline Arena');
 const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(project.manifest.version,pkg.version);
 const owned=new Set();
 async function scenario(marker){
  const host=await sdk.createHost({name:marker,ttlSeconds:60});
  owned.add(host.id);
  const clientId=randomUUID(),testUuid=randomUUID();
  try{
   await sdk.associate(host.id,clientId);
   const call=()=>fetch(api+'/__arena/smoke',{method:'POST',headers:{'content-type':'application/json','virtual-client':clientId,'test-uuid':testUuid},body:JSON.stringify({marker}),signal:AbortSignal.timeout(10000)});
   await sdk.addHook({virtualHost:host.id,phase:'BEFORE',operationId:'smoke',remainingMatches:1,action:{type:'ERROR',status:503}});
   assert.equal((await call()).status,503);
   const response=await call();assert.equal(response.status,201);assert.deepEqual(await response.json(),{marker});
   assert.deepEqual(await sdk.find(host.id,'markers'),[{marker}]);
   const stats=await sdk.statistics({virtualHost:host.id,testUuid});assert.equal(stats.requests,2);assert.equal(stats.statuses['503'],1);
   assert.equal((await sdk.transactions({virtualHost:host.id,testUuid})).entries.length,2);
  }finally{await sdk.removeHost(host.id)}
 }
 const results=await Promise.allSettled([scenario('synthetic-a'),scenario('synthetic-b')]);
 assert.deepEqual((await sdk.hosts()).filter(h=>owned.has(h.id)),[]);
 for(const result of results)if(result.status==='rejected')throw result.reason;
 assert.deepEqual(await sdk.find('default','markers'),[]);
});

test('published engine loads all provider operations plus the synthetic smoke and control routes',async()=>{
 const response=await fetch((process.env.MANAGEMENT_URL??'http://127.0.0.1:3000')+'/endpoints');
 assert.equal(response.status,200);const endpoints=await response.json();
 const contract=JSON.parse(await readFile(new URL('../contracts/toconline.openapi.json',import.meta.url),'utf8'));
 const expected=Object.values(contract.paths).flatMap(p=>Object.values(p).map(o=>o.operationId));
 assert.equal(endpoints.length,expected.length+2);for(const id of [...expected,'smoke','createSyntheticSalesDocument'])assert.ok(endpoints.some(e=>e.id===id),id);
});
