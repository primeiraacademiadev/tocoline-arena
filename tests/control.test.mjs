import test from 'node:test';
import assert from 'node:assert/strict';
import fiscal from '../arena/functions/fiscal.mjs';
import validateState from '../arena/functions/validate-state.mjs';

// The synthetic control route (createSyntheticSalesDocument), at handler level: an in-memory host
// database, no engine. The HTTP path through the Management API Explorer is in control-http.test.mjs.

const state=()=>({accounts:[{id:'a',client_id:'a'},{id:'b',client_id:'b'}],countries:[{id:'pt'}],customers:[],addresses:[],products:[],services:[],invoices:[],receipts:[],sequences:[],sessions:[{account:'a',access_token:'a',expires_at:Date.now()+60000}]});
function memory(c){
 const match=(row,query)=>Object.entries(query).every(([k,v])=>row[k]===v);
 return {collection(name){
  const rows=c[name]??(c[name]=[]);
  return {
   find:(query={})=>structuredClone(rows.filter(r=>match(r,query))),
   findOne:(query={})=>structuredClone(rows.find(r=>match(r,query))??null),
   insert(row){rows.push(structuredClone(row));return structuredClone(row)},
   update(query,patch){let n=0;for(const row of rows)if(match(row,query)){Object.assign(row,structuredClone(patch));n++}return n},
   delete(query){let n=0;for(let i=rows.length-1;i>=0;i--)if(match(rows[i],query)){rows.splice(i,1);n++}return n}
  };
 }};
}
function call(c,operationId,{body,params={},query={},headers={},virtualClient='synthetic-control'}={}){
 return fiscal({database:memory(c),operationId,request:{method:body?'POST':'GET',path:'/synthetic',rawPath:'/synthetic',params,query,headers,body},operation:{},client:{virtualClient,testUuid:null},virtualHost:'default',transactionId:'synthetic',signal:new AbortController().signal,logger:()=>{}});
}
const document=(reference='E2E:REF:1',extra={})=>({document_type:'FT',date:'2026-12-03',due_date:'2026-12-17',vat_included_prices:true,external_reference:reference,tax_exemption_reason_id:'M07',customer_tax_registration_number:'599000001',customer_business_name:'Encarregado Sintético',lines:[{item_type:'Service',item_id:'s1',item_code:'MENS',description:'Mensalidade',quantity:1,unit_price:140,tax_code:'ISE',tax_percentage:0}],...extra});
const control=(c,body,options={})=>call(c,'createSyntheticSalesDocument',{body,params:{account:'a'},...options});
const ok=response=>{assert.equal(response.status,200,JSON.stringify(response.body));return response.body};

test('creates a finalized document for the named account, numbered and persisted as createInvoice would',()=>{
 const c=state();
 const first=ok(control(c,document('E2E:REF:1')));
 assert.equal(first.document_no,'FT SYN/1');assert.equal(first.status,1);
 assert.equal(first.customer_tax_registration_number,'599000001');assert.equal(first.gross_total,140);assert.equal(first.pending_total,140);
 assert.equal(first.external_reference,'E2E:REF:1');assert.equal(first.lines[0].item_code,'MENS');
 assert.equal(c.invoices[0].account,'a');assert.equal(c.customers.length,1,'inline customer, as in createInvoice');
 // The provider consumer, with its OAuth session, sees it and continues the same sequence.
 const listed=call(c,'listInvoice',{query:{'filter[external_reference]':'E2E:REF:1'},headers:{authorization:'Bearer a'},virtualClient:null});
 assert.equal(listed.body.data.length,1);assert.equal(listed.body.data[0].id,first.id);
 const consumer=ok(call(c,'createInvoice',{body:document('SUB:other'),headers:{authorization:'Bearer a'},virtualClient:null}));
 assert.equal(consumer.document_no,'FT SYN/2');
 validateState(c);
});

test('refused without an associated virtual client: Default Host consumers cannot reach it',()=>{
 const c=state();
 const refused=control(c,document(),{virtualClient:null,headers:{authorization:'Bearer a'}});
 assert.equal(refused.status,403);assert.equal(refused.body.errors[0].code,'ARENA_CONTROL_PATH_ONLY');
 assert.equal(c.invoices.length,0);assert.equal(c.sequences.length,0);
});

test('idempotent by external reference within the account; a retry never creates a second document',()=>{
 const c=state();
 const first=ok(control(c,document('E2E:REF:1')));
 const again=ok(control(c,document('E2E:REF:1',{date:'2026-12-04'})));
 assert.equal(again.id,first.id);assert.equal(again.document_no,'FT SYN/1');
 assert.equal(c.invoices.length,1);assert.equal(c.sequences[0].last_number,1);
 // The same reference in another account is another document.
 const other=ok(control(c,document('E2E:REF:1'),{params:{account:'b'}}));
 assert.notEqual(other.id,first.id);assert.equal(other.document_no,'FT SYN/1');
 validateState(c);
});

test('the external reference is required, and an already ambiguous reference is a conflict',()=>{
 const c=state();
 const {external_reference,...withoutReference}=document();
 assert.equal(control(c,withoutReference).status,422);
 assert.equal(control(c,document('  ')).status,422);
 ok(call(c,'createInvoice',{body:document('DUP'),headers:{authorization:'Bearer a'},virtualClient:null}));
 ok(call(c,'createInvoice',{body:document('DUP'),headers:{authorization:'Bearer a'},virtualClient:null}));
 const conflict=control(c,document('DUP'));
 assert.equal(conflict.status,409);assert.equal(c.invoices.length,2);
});

test('unknown account is 404 and nothing is written; createInvoice validation applies unchanged',()=>{
 const c=state();
 assert.equal(control(c,document(),{params:{account:'nope'}}).status,404);
 assert.equal(control(c,document('E2E:REF:2',{date:'2026-13-01'})).status,422);
 assert.equal(control(c,document('E2E:REF:3',{customer_tax_registration_number:'123'})).status,422);
 assert.equal(control(c,document('E2E:REF:4',{lines:[]})).status,422);
 assert.equal(c.invoices.length,0);assert.equal(c.customers.length,0);assert.equal(c.sequences.length,0);
});

test('the control route never authenticates: a bearer token does not select another account',()=>{
 const c=state();
 const created=ok(control(c,document('E2E:REF:5'),{params:{account:'b'},headers:{authorization:'Bearer a'}}));
 assert.equal(c.invoices.find(r=>r.id===created.id).account,'b');
});
