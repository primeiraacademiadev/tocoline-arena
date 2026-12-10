import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {VirtualApiClient} from '@virtual-api/client-sdk';
const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
const invoices='/api/v1/commercial_sales_documents',receipts='/api/v1/commercial_sales_receipts';

test('Fiscal regression over HTTP: inline customer, receipt, effective article taxes and account isolation',{timeout:45000},async()=>{
 const host=await sdk.createHost({name:'fiscal-regression-'+randomUUID(),ttlSeconds:120}),client=randomUUID();
 try{
  await sdk.associate(host.id,client);
  const call=(path,opts={})=>fetch(api+path,{...opts,redirect:'manual',headers:{'virtual-client':client,...opts.headers},signal:AbortSignal.timeout(10000)});
  async function login(account){
   const q=new URLSearchParams({client_id:'synthetic-'+account,redirect_uri:'http://example.invalid/callback',response_type:'code',scope:'commercial'});
   const response=await call('/oauth/auth?'+q);assert.equal(response.status,302);
   const code=new URL(response.headers.get('location')).searchParams.get('code');assert.ok(code);
   const token=await call('/oauth/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from('synthetic-'+account+':synthetic-secret-'+account).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,scope:'commercial'})});
   assert.equal(token.status,200);return (await token.json()).access_token;
  }
  const a=await login('a'),b=await login('b');
  const req=(token,path,body,method=body?'POST':'GET')=>call(path,{method,headers:{authorization:'Bearer '+token,'content-type':'application/vnd.api+json'},...(body?{body:JSON.stringify(body)}:{})});
  const ok=async(token,path,body,method)=>{const response=await req(token,path,body,method);assert.equal(response.status,200,path+' '+response.status);return response.json()};
  const write=(type,attributes,id)=>({data:{type,attributes,...(id?{id}:{})}});
  const payload={document_type:'FT',date:'2026-01-01',currency_iso_code:'EUR',vat_included_prices:false,customer_tax_registration_number:'000000001',customer_business_name:'Inline synthetic',lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:10,tax_code:'NOR',tax_percentage:23,tax_country_region:'PT'}]};
  const first=await ok(a,invoices,payload);assert.ok(first.customer_id);assert.equal(first.gross_total,12.3);
  const filter='/api/customers?'+new URLSearchParams({'filter[tax_registration_number]':payload.customer_tax_registration_number});
  const customer=(await ok(a,filter)).data;assert.equal(customer.length,1);assert.equal(customer[0].id,first.customer_id);
  assert.equal(customer[0].attributes.business_name,'Inline synthetic');
  const second=await ok(a,invoices,{...payload,customer_business_name:'Different name'});
  assert.equal(second.customer_id,first.customer_id);assert.equal((await ok(a,filter)).data.length,1);
  assert.deepEqual((await ok(a,'/api/customers/'+first.customer_id)).data,customer[0]);
  const rc=await ok(a,receipts,{date:'2026-01-02',customer_id:first.customer_id,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:first.id,received_value:12.3}]});
  assert.equal(rc.customer_id,first.customer_id);assert.equal((await ok(a,invoices+'/'+first.id)).pending_total,0);
  assert.deepEqual((await ok(b,filter)).data,[]);
  const foreign=await ok(b,invoices,payload);assert.notEqual(foreign.customer_id,first.customer_id);
  assert.equal((await req(b,invoices+'/'+first.id)).status,404);
  const reason=(await ok(a,'/api/tax_exemption_reasons')).data[0];assert.ok(reason?.id);
  for(const [kind,type] of [['products','Product'],['services','Service']]){
   const path='/api/'+kind;
   const taxable=(await ok(a,path,write(kind,{type,item_code:'T',item_description:'Taxable',sales_price:10,tax_code:'NOR'}))).data;
   const exempt=(await ok(a,path,write(kind,{type,item_code:'E',item_description:'Exempt',sales_price:10,tax_code:'ISE',tax_exemption_reason_id:reason.id}))).data;
   const list=(await ok(a,path)).data;
   for(const [item,code,exemption] of [[taxable,'NOR',null],[exempt,'ISE',reason.id]]){
    const resource=list.find(r=>r.id===item.id);assert.ok(resource);
    assert.equal(resource.attributes.applied_tax_code,code);assert.equal(resource.attributes.applied_tax_exemption_reason_id,exemption);
    assert.deepEqual((await ok(a,path+'/'+item.id)).data,resource);
   }
  }
 }finally{await sdk.removeHost(host.id)}
});
