import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {VirtualApiClient} from '@virtual-api/client-sdk';

// The control route over HTTP, as the E2E harness uses it: through the Management API Explorer
// (the engine sets virtual-client to an associated client), never through the provider listener
// without association. Needs a running Arena (MANAGEMENT_URL / SIMULATION_URL), as the other
// HTTP acceptance suites.
const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
const body=reference=>({document_type:'FT',date:'2026-12-03',vat_included_prices:true,external_reference:reference,customer_tax_registration_number:'599000002',customer_business_name:'Synthetic customer',lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:10,tax_code:'NOR',tax_percentage:23}]});

test('Explorer creates a synthetic document idempotently; the provider listener refuses it without association',{timeout:45000},async()=>{
 const host=await sdk.createHost({name:'control-'+randomUUID(),ttlSeconds:120}),client=randomUUID(),reference='CTRL:'+randomUUID();
 try{
  await sdk.associate(host.id,client);
  const explore=()=>sdk.explore(host.id,{clientId:client,operationId:'createSyntheticSalesDocument',params:{account:'company-a'},body:body(reference)});
  const first=await explore();assert.equal(first.status,200,first.bodyText);
  const created=JSON.parse(first.bodyText);assert.match(created.document_no,/^FT SYN\/\d+$/);
  const again=await explore();assert.equal(again.status,200);assert.equal(JSON.parse(again.bodyText).id,created.id);
  const stored=await sdk.find(host.id,'invoices',{external_reference:reference});assert.equal(stored.length,1);assert.equal(stored[0].account,'company-a');
  // Default Host, no virtual-client: the consumer path. The control route is not available there.
  const direct=await fetch(api+'/__arena/accounts/company-a/sales-documents',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body('CTRL:'+randomUUID())),signal:AbortSignal.timeout(10000)});
  assert.equal(direct.status,403);
  // An unassociated virtual-client is refused by the engine before the handler.
  const unknown=await fetch(api+'/__arena/accounts/company-a/sales-documents',{method:'POST',headers:{'content-type':'application/json','virtual-client':randomUUID()},body:JSON.stringify(body('CTRL:'+randomUUID())),signal:AbortSignal.timeout(10000)});
  assert.equal(unknown.status,409);
 }finally{await sdk.removeHost(host.id)}
});

// As the E2E harness does it: a client associated with the Default Host only for the request, then
// detached. The consumer's OAuth session, the shared numbering and the other documents must be
// unaffected; the provider listener refuses the route and writes nothing.
const login=async account=>{
 const [fixture]=await sdk.find('default','accounts',{id:account});assert.ok(fixture?.redirect_uri);
 const q=new URLSearchParams({client_id:fixture.client_id,redirect_uri:fixture.redirect_uri,response_type:'code',scope:'commercial'});
 const auth=await fetch(api+'/oauth/auth?'+q,{redirect:'manual',signal:AbortSignal.timeout(10000)});assert.equal(auth.status,302);
 const code=new URL(auth.headers.get('location')).searchParams.get('code');assert.ok(code);
 const token=await fetch(api+'/oauth/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from(fixture.client_id+':'+fixture.client_secret).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,scope:'commercial'}),signal:AbortSignal.timeout(10000)});
 assert.equal(token.status,200);return (await token.json()).access_token;
};
const invoices='/api/v1/commercial_sales_documents';
const consumer=(token,body)=>fetch(api+invoices,{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/vnd.api+json'},body:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
const sequence=no=>Number(/^FT SYN\/(\d+)$/.exec(no)?.[1]);

test('Default Host: the control route preserves OAuth sessions, numbering and the other documents',{timeout:45000},async()=>{
 const token=await login('company-a');
 const before=await consumer(token,body('SUB:'+randomUUID()));assert.equal(before.status,200);
 const previous=await before.json();
 const snapshot=await sdk.find('default','invoices');
 const sessions=await sdk.find('default','sessions');
 const client=randomUUID(),reference='CTRL:'+randomUUID();
 await sdk.associate('default',client);
 let synthetic;
 try{
  const explore=()=>sdk.explore('default',{clientId:client,operationId:'createSyntheticSalesDocument',params:{account:'company-a'},body:body(reference)});
  const first=await explore();assert.equal(first.status,200,first.bodyText);synthetic=JSON.parse(first.bodyText);
  const again=await explore();assert.equal(again.status,200);assert.equal(JSON.parse(again.bodyText).id,synthetic.id);
 }finally{await sdk.detach('default',client)}
 // One sequence per account and document type: the synthetic document takes the next number and
 // the consumer continues after it.
 assert.equal(sequence(synthetic.document_no),sequence(previous.document_no)+1);
 const after=await consumer(token,body('SUB:'+randomUUID()));assert.equal(after.status,200,'the existing OAuth session still works');
 assert.equal(sequence((await after.json()).document_no),sequence(synthetic.document_no)+1);
 const listed=await fetch(api+invoices+'?'+new URLSearchParams({'filter[external_reference]':reference}),{headers:{authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
 assert.equal(listed.status,200);const found=(await listed.json()).data;assert.equal(found.length,1);assert.equal(found[0].id,synthetic.id);
 // Every document that existed is unchanged; exactly one synthetic document was added.
 const current=await sdk.find('default','invoices');
 for(const row of snapshot)assert.deepEqual(current.find(r=>r.id===row.id),row);
 assert.equal(current.filter(r=>r.external_reference===reference).length,1);
 // Sessions are untouched by the control path (no session created, none revoked).
 const nowSessions=await sdk.find('default','sessions');
 for(const row of sessions)assert.ok(nowSessions.some(s=>s.access_token===row.access_token),'session preserved');
 assert.equal(nowSessions.length,sessions.length);
 // The provider listener without association: refused, and nothing written.
 const count=(await sdk.find('default','invoices')).length;
 const refused=await fetch(api+'/__arena/accounts/company-a/sales-documents',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify(body('CTRL:'+randomUUID())),signal:AbortSignal.timeout(10000)});
 assert.equal(refused.status,403);assert.equal((await refused.json()).errors[0].code,'ARENA_CONTROL_PATH_ONLY');
 assert.equal((await sdk.find('default','invoices')).length,count);
});
