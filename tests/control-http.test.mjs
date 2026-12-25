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
