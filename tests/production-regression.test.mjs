import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {VirtualApiClient} from '@virtual-api/client-sdk';
// V3 regressions: discrepancies observed against the real provider during legitimate production use
// (first production qualification of the consumer, 2026-12-20), revised by the read-only probes of
// 2026-12-27 (V4). Synthetic data only.
const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
const v1Documents='/api/v1/commercial_sales_documents',v1Receipts='/api/v1/commercial_sales_receipts';
const documents='/api/commercial_sales_documents',receipts='/api/commercial_sales_receipts';

test('Production V3/V4: receipt listing, number search and JSON:API collections',{timeout:45000},async()=>{
 const host=await sdk.createHost({name:'production-regression-'+randomUUID(),ttlSeconds:120}),client=randomUUID();
 try{
  await sdk.associate(host.id,client);
  const call=(path,opts={})=>fetch(api+path,{...opts,redirect:'manual',headers:{'virtual-client':client,...opts.headers},signal:AbortSignal.timeout(10000)});
  const q=new URLSearchParams({client_id:'synthetic-a',redirect_uri:'http://example.invalid/callback',response_type:'code',scope:'commercial'});
  const r=await call('/oauth/auth?'+q);assert.equal(r.status,302);
  const code=new URL(r.headers.get('location')).searchParams.get('code');
  const t=await call('/oauth/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from('synthetic-a:synthetic-secret-a').toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,scope:'commercial'})});
  const token=(await t.json()).access_token;
  const req=(path,body)=>call(path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/vnd.api+json'},...(body?{body:JSON.stringify(body)}:{})});
  const ok=async(path,body)=>{const response=await req(path,body);assert.equal(response.status,200,path+' '+response.status);return response.json()};
  const c=(await ok('/api/customers',{data:{type:'customers',attributes:{tax_registration_number:'000000002',business_name:'Synthetic'}}})).data.id;
  const ft=await ok(v1Documents,{document_type:'FT',date:'2026-11-02',customer_id:c,currency_iso_code:'EUR',lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:100,tax_code:'NOR',tax_percentage:23}]});
  const rc=await ok(v1Receipts,{date:'2026-11-10',customer_id:c,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:ft.id,received_value:50}]});

  // 1. The v1 receipt resource has no listing with parameters: 400 JA011, as observed.
  for(const query of [{'filter[customer_id]':c,'page[number]':'1','page[size]':'100'},{'page[number]':'1'},{filter:"\"receipts.date>'2026-10-31'::date\""}]){
   const response=await req(v1Receipts+'?'+new URLSearchParams(query));
   assert.equal(response.status,400);
   const body=await response.json();assert.equal(body.errors[0].code,'JA011');assert.match(body.errors[0].detail,/pedido inválido/);
  }
  // 2. The JSON:API receipt collection lists, filters and pages; lines are not embedded. V4: it
  //    refuses filter[customer_id] (400 JA011); the customer goes in the quoted expression.
  const refused=await req(receipts+'?'+new URLSearchParams({'filter[customer_id]':c,'page[number]':'1','page[size]':'100'}));
  assert.equal(refused.status,400);assert.equal((await refused.json()).errors[0].code,'JA011');
  const listed=await ok(receipts+'?'+new URLSearchParams({filter:`"receipts.customer_id='${c}'"`,'page[number]':'1','page[size]':'100'}));
  assert.deepEqual(listed.data.map(x=>x.id),[rc.id]);
  // 0.2.5: JSON:API resources (customer as relationship), no links/meta; no lines, status or currency.
  assert.deepEqual(Object.keys(listed),['data']);assert.equal(listed.data[0].type,'commercial_sales_receipts');assert.equal(listed.data[0].relationships.customer.data.id,c);
  for(const k of ['lines','status','currency_iso_code','customer_id'])assert.equal(listed.data[0].attributes[k],undefined,k);assert.equal(listed.data[0].attributes.standalone,true);
  assert.equal((await ok(receipts+'?'+new URLSearchParams({'filter[document_no]':rc.document_no}))).data.length,1);
  assert.equal((await ok(receipts+'?'+new URLSearchParams({filter:"\"receipts.date>'2026-11-09'::date AND receipts.date<'2026-11-11'::date\""}))).data.length,1);
  assert.equal((await req(receipts+'?'+new URLSearchParams({filter:"receipts.date>'2026-11-09'::date"}))).status,400);
  assert.deepEqual((await ok(receipts+'?'+new URLSearchParams({filter:"\"receipts.customer_id='none'\""}))).data,[]);
  // The read by id stays on v1 and carries the lines.
  assert.equal((await ok(v1Receipts+'/'+rc.id)).lines.length,1);

  // 3. V4: filter[document_no] works on the v1 listing too (FT 2026/647 found on 2026-12-27); the V3
  //    empty answer is not reproduced. The JSON:API collection stays the consumer's number search.
  assert.deepEqual((await ok(v1Documents+'?'+new URLSearchParams({'filter[document_no]':ft.document_no}))).data.map(x=>x.id),[ft.id]);
  const byNumber=await ok(documents+'?'+new URLSearchParams({'filter[document_no]':ft.document_no}));
  assert.deepEqual(byNumber.data.map(x=>x.id),[ft.id]);assert.equal(byNumber.data[0].attributes.lines,undefined);
  assert.deepEqual(byNumber.data[0].attributes.receipts_ids,[rc.id]);assert.equal(byNumber.data[0].attributes.status,1);assert.equal(byNumber.data[0].attributes.pending_total,73);
  assert.equal((await ok(documents+'?'+new URLSearchParams({'filter[customer_tax_registration_number]':'000000002'}))).data.length,1);
  assert.deepEqual((await ok(v1Documents+'/'+ft.id)).document_no,ft.document_no);
 }finally{await sdk.removeHost(host.id)}
});
