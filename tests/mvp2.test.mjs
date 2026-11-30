import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {VirtualApiClient} from '@virtual-api/client-sdk';
const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
test('MVP2: OAuth lifecycle, account and host isolation, master data',{timeout:45000},async()=>{
 const hosts=[];
 try{
  for(let i=0;i<2;i++){const h=await sdk.createHost({name:'mvp2-'+i,ttlSeconds:120});hosts.push(h);h.clientId=randomUUID();await sdk.associate(h.id,h.clientId)}
  const call=(h,path,options={})=>fetch(api+path,{...options,redirect:'manual',headers:{'virtual-client':h.clientId,...options.headers},signal:AbortSignal.timeout(10000)});
  const basic=a=>'Basic '+Buffer.from('synthetic-'+a+':synthetic-secret-'+a).toString('base64');
  const token=(h,a,fields)=>call(h,'/oauth/token',{method:'POST',headers:{authorization:basic(a),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,scope:'commercial'})});
  async function login(h,a){
   const q=new URLSearchParams({client_id:'synthetic-'+a,redirect_uri:'http://example.invalid/callback',response_type:'code',scope:'commercial',state:'state-1'});
   const r=await call(h,'/oauth/auth?'+q);assert.equal(r.status,302);const location=new URL(r.headers.get('location'));assert.equal(location.searchParams.get('state'),'state-1');const code=location.searchParams.get('code');assert.ok(code);
   const t=await token(h,a,{grant_type:'authorization_code',code});assert.equal(t.status,200);const result=await t.json();
   assert.equal((await token(h,a,{grant_type:'authorization_code',code})).status,400);return result;
  }
  const a=await login(hosts[0],'a'),b=await login(hosts[0],'b'),other=await login(hosts[1],'a');
  const commercial=(h,t,path,method='GET',data)=>call(h,path,{method,headers:{authorization:'Bearer '+t.access_token,'content-type':'application/vnd.api+json'},...(data?{body:JSON.stringify(data)}:{})});
  assert.equal((await call(hosts[0],'/api/customers')).status,400);
  const invalid=await commercial(hosts[1],a,'/api/customers');assert.equal(invalid.status,401);assert.equal(invalid.headers.get('www-authenticate'),'Bearer');
  const write=(type,attributes,id)=>({data:{type,attributes,...(id?{id}:{})}});
  const create=await commercial(hosts[0],a,'/api/customers','POST',write('customers',{tax_registration_number:'000000001',business_name:'Synthetic A'}));assert.equal(create.status,200);const customer=(await create.json()).data;
  assert.equal((await commercial(hosts[0],a,'/api/customers','POST',write('customers',{tax_registration_number:'000000001'}))).status,403);
  for(const [h,t] of [[hosts[0],b],[hosts[1],other]]){assert.equal((await commercial(h,t,'/api/customers/'+customer.id)).status,404);assert.deepEqual((await(await commercial(h,t,'/api/customers')).json()).data,[])}
  assert.equal((await commercial(hosts[0],a,'/api/customers/'+customer.id,'PATCH',write('customers',{business_name:'Updated'}))).status,200);
  const address=await commercial(hosts[0],a,'/api/addresses','POST',write('addresses',{addressable_type:'Customer',addressable_id:customer.id,address_detail:'Synthetic street',country_id:'pt'}));assert.equal(address.status,200);const addr=(await address.json()).data;
  const updated=(await(await commercial(hosts[0],a,'/api/customers/'+customer.id)).json()).data;assert.equal(updated.relationships.main_address.data.id,addr.id);assert.equal(updated.attributes.business_name,'Updated');
  for(const [kind,type] of [['products','Product'],['services','Service']]){
   for(const code of ['A','B'])assert.equal((await commercial(hosts[0],a,'/api/'+kind,'POST',write(kind,{type,item_code:code,item_description:'Synthetic',sales_price:12,tax_code:'NOR'}))).status,200);
   const page=await(await commercial(hosts[0],a,'/api/'+kind+'?page%5Bsize%5D=1')).json();assert.equal(page.data.length,1);assert.ok(page.links.next);
   const next=await(await commercial(hosts[0],a,page.links.next)).json();assert.equal(next.data.length,1);assert.equal(next.links.next,null);
   const filtered=await(await commercial(hosts[0],a,'/api/'+kind+'?filter%5Bitem_code%5D=A')).json();assert.equal(filtered.data.length,1);
   assert.equal((await commercial(hosts[0],a,'/api/'+kind,'PATCH',write(kind,{sales_price:15},filtered.data[0].id))).status,200);
  }
  const countries=await(await commercial(hosts[0],a,'/api/countries?filter%5Biso_alpha_2%5D=PT')).json();assert.equal(countries.data[0].id,'pt');
  const refresh=await token(hosts[0],'a',{grant_type:'refresh_token',refresh_token:a.refresh_token});assert.equal(refresh.status,200);const rotated=await refresh.json();
  assert.equal((await commercial(hosts[0],a,'/api/customers')).status,401);assert.equal((await commercial(hosts[0],rotated,'/api/customers')).status,200);
  assert.equal((await token(hosts[0],'a',{grant_type:'refresh_token',refresh_token:a.refresh_token})).status,400);
 }finally{for(const h of hosts)await sdk.removeHost(h.id)}
});
