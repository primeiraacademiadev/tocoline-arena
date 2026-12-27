import test from 'node:test';
import assert from 'node:assert/strict';
import fiscal from '../arena/functions/fiscal.mjs';

// V4 (read-only production probes, 2026-12-27), at handler level: an in-memory host database, no
// engine. The quoted filter expression, the receipt collection's refusal of filter[customer_id],
// the v1 number filter and the presented status codes. Synthetic data only.

const state=()=>({accounts:[{id:'a',client_id:'a'}],customers:[{id:'c1',account:'a',attributes:{tax_registration_number:'599000001',business_name:'Synthetic'}},{id:'c2',account:'a',attributes:{tax_registration_number:'599000002',business_name:'Other'}}],invoices:[],receipts:[],sequences:[],sessions:[{account:'a',access_token:'a',expires_at:Date.now()+60000}]});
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
const call=(c,operationId,{body,params={},query={}}={})=>fiscal({database:memory(c),operationId,request:{method:body?'POST':'GET',path:'/synthetic',rawPath:'/synthetic',params,query,headers:{authorization:'Bearer a'},body},operation:{},client:{virtualClient:null,testUuid:null},virtualHost:'default',transactionId:'synthetic',signal:new AbortController().signal,logger:()=>{}});
const ok=response=>{assert.equal(response.status,200,JSON.stringify(response.body));return response.body};
const line={item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:100,tax_code:'ISE',tax_percentage:0,tax_exemption_reason_id:'M07'};
const invoice=(c,extra)=>ok(call(c,'createInvoice',{body:{document_type:'FT',date:'2026-11-02',customer_id:'c1',currency_iso_code:'EUR',vat_included_prices:true,tax_exemption_reason_id:'M07',lines:[line],...extra}}));
const receipt=(c,id,value,customer='c1')=>ok(call(c,'createReceipt',{body:{date:'2026-11-10',customer_id:customer,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:id,received_value:value}]}}));
const ids=response=>ok(response).data.map(x=>x.id).sort();
const ja011=(response,parameter)=>{assert.equal(response.status,400);assert.equal(response.body.errors[0].code,'JA011');assert.match(response.body.errors[0].detail,/pedido inválido/);assert.equal(response.body.errors[0].source.parameter,parameter)};

test('the filter expression is applied only between double quotes; bare it is refused with JA011',()=>{
 const c=state(),ft=invoice(c);
 for(const filter of ["documents.date>'2026-11-01'::date","documents.document_no='"+ft.document_no+"'",'unsupported'])ja011(call(c,'listInvoiceCollection',{query:{filter}}),'filter');
 assert.deepEqual(ids(call(c,'listInvoiceCollection',{query:{filter:"\"documents.date>'2026-11-01'::date\""}})),[ft.id]);
});

test('key equality, IN, BETWEEN, escaped quotes and AND combine with the temporal conditions',()=>{
 const c=state(),first=invoice(c,{external_reference:"it's synthetic"}),second=invoice(c,{date:'2026-11-05'}),other=invoice(c,{customer_id:'c2'});
 const q=filter=>ids(call(c,'listInvoiceCollection',{query:{filter:'"'+filter+'"'}}));
 assert.deepEqual(q("documents.customer_tax_registration_number='599000001'"),[first.id,second.id].sort());
 assert.deepEqual(q("documents.customer_tax_registration_number='599000001' AND documents.document_no='"+second.document_no+"' AND documents.updated_at>'2020-01-01 00:00:00'"),[second.id]);
 assert.deepEqual(q("documents.external_reference='it''s synthetic'"),[first.id]);
 assert.deepEqual(q("documents.document_no IN ('"+first.document_no+"','"+other.document_no+"')"),[first.id,other.id].sort());
 assert.deepEqual(q("documents.date BETWEEN '2026-11-03' AND '2026-11-05'"),[second.id]);
 assert.deepEqual(q("documents.date>='2026-11-05'::date AND documents.date<='2026-11-05'::date"),[second.id]);
 // Still refused: casts to text, OR, unknown fields, ranges over key fields, trailing garbage.
 for(const filter of ["documents.created_at::text='2026-11-02'","documents.date::date='2026-11-02' OR 1=1","documents.pending_total>0","documents.document_no>'FT'","documents.date='2026-11-02' AND"]){
  ja011(call(c,'listInvoiceCollection',{query:{filter:'"'+filter+'"'}}),'filter');
 }
});

test('the receipt collection refuses filter[customer_id]; the customer goes in the quoted expression',()=>{
 const c=state(),ft=invoice(c),foreign=invoice(c,{customer_id:'c2'}),rc=receipt(c,ft.id,40);receipt(c,foreign.id,10,'c2');
 ja011(call(c,'listReceiptCollection',{query:{'filter[customer_id]':'c1'}}),'filter[customer_id]=c1');
 assert.deepEqual(ids(call(c,'listReceiptCollection',{query:{filter:"\"receipts.customer_id='c1' AND receipts.updated_at>'2020-01-01 00:00:00'\""}})),[rc.id]);
 assert.deepEqual(ids(call(c,'listReceiptCollection',{query:{'filter[document_no]':rc.document_no}})),[rc.id]);
});

test('filter[document_no] on the v1 document listing is applied',()=>{
 const c=state(),ft=invoice(c);invoice(c);
 assert.deepEqual(ids(call(c,'listInvoice',{query:{'filter[document_no]':ft.document_no}})),[ft.id]);
});

test('a settled document is presented as 3 (FR, paid FT), the stored status stays 1; receipts carry no status',()=>{
 const c=state(),ft=invoice(c),fr=invoice(c,{document_type:'FR'});
 assert.equal(ft.status,1);assert.equal(fr.status,3);assert.equal(fr.pending_total,0);
 const rc=receipt(c,ft.id,60);assert.equal(rc.status,undefined);assert.equal(rc.deleted,false);
 assert.equal(ok(call(c,'getInvoice',{params:{id:ft.id}})).status,1);
 receipt(c,ft.id,40);
 assert.equal(ok(call(c,'getInvoice',{params:{id:ft.id}})).status,3);
 assert.equal(ok(call(c,'getReceipt',{params:{id:rc.id}})).status,undefined);
 assert.ok(c.invoices.every(row=>row.status===1));assert.ok(c.receipts.every(row=>row.status===1));
 assert.deepEqual(ids(call(c,'listInvoiceCollection',{query:{'filter[status]':'3'}})),[ft.id,fr.id].sort());
 assert.ok(ok(call(c,'listReceiptCollection')).data.every(row=>row.status===undefined));
});
