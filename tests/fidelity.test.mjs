import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import fiscal,{derivedId} from '../arena/functions/fiscal.mjs';
import validateState from '../arena/functions/validate-state.mjs';
import master from '../arena/functions/master.mjs';

// 0.2.5 behavioural fidelity (read-only production probes of 2026-12-27, Bruno 08): document status
// against settlement, the FR's own non-standalone receipt, receipts_ids, receipt representation and
// the JSON:API collection envelope -- all derived on read from persisted facts. Handler level, an
// in-memory host database, no engine. Synthetic data only.

const snapshot=()=>{const s=JSON.parse(readFileSync(new URL('./fixtures/state-0.2.4.json',import.meta.url),'utf8'));delete s._comment;s.print_tickets=[];
 // Reference data from the image's fixture (not persisted state): what the engine loads at startup.
 s.currencies=JSON.parse(readFileSync(new URL('../arena/database/currencies.json',import.meta.url),'utf8'));return s};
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
const line={item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:180,tax_code:'ISE',tax_percentage:0};
const create=(c,extra={})=>ok(call(c,'createInvoice',{body:{document_type:'FT',date:'2026-12-10',customer_id:'c1',currency_iso_code:'EUR',payment_mechanism:'MO',lines:[line],...extra}}));
const pay=(c,id,value)=>ok(call(c,'createReceipt',{body:{date:'2026-12-11',customer_id:'c1',payment_mechanism:'MO',lines:[{receivable_type:'Document',receivable_id:id,received_value:value}]}}));
const doc=(c,id)=>ok(call(c,'getInvoice',{params:{id}}));
const rcpt=(c,id)=>ok(call(c,'getReceipt',{params:{id}}));
const docs=(c,query={})=>ok(call(c,'listInvoiceCollection',{query}));
const rcpts=(c,query={})=>ok(call(c,'listReceiptCollection',{query}));
const v1docs=c=>ok(call(c,'listInvoice')).data;
const byId=(list,id)=>list.find(x=>x.id===id);

test('status follows settlement: open and partial FT 1, settled FT and FR 3; stored status stays 1',()=>{
 const c=snapshot();
 const expected={'ft-open':[1,180,null],'ft-part':[1,60,['rc-1']],'ft-paid':[3,0,['rc-2']]};
 for(const [id,[status,pending,receipts]] of Object.entries(expected)){
  const d=doc(c,id);assert.deepEqual([d.status,d.pending_total,d.receipts_ids],[status,pending,receipts],id);
 }
 const fr=doc(c,'fr-1');assert.equal(fr.status,3);assert.equal(fr.pending_total,0);assert.equal(fr.receipts_ids.length,1);
 assert.equal(doc(c,'ft-draft').status,0);assert.equal(doc(c,'ft-draft').receipts_ids,null);
 assert.ok(c.invoices.every(r=>r.status===0||r.status===1));
});

test('a partial then a final receipt: 1 -> 1 -> 3, pending and receipts_ids follow, amounts unchanged',()=>{
 const c=snapshot(),ft=create(c);
 assert.deepEqual([ft.status,ft.gross_total,ft.pending_total,ft.receipts_ids],[1,180,180,null]);
 const first=pay(c,ft.id,80);
 assert.deepEqual([doc(c,ft.id).status,doc(c,ft.id).pending_total,doc(c,ft.id).receipts_ids],[1,100,[first.id]]);
 const second=pay(c,ft.id,100);
 const settled=doc(c,ft.id);
 assert.deepEqual([settled.status,settled.gross_total,settled.pending_total,settled.receipts_ids],[3,180,0,[first.id,second.id]]);
 // Nothing more can be allocated, and the FR (pending 0) accepts no receipt.
 assert.equal(call(c,'createReceipt',{body:{date:'2026-12-12',customer_id:'c1',payment_mechanism:'MO',lines:[{receivable_type:'Document',receivable_id:ft.id,received_value:0.01}]}}).status,422);
 assert.equal(call(c,'createReceipt',{body:{date:'2026-12-12',customer_id:'c1',payment_mechanism:'MO',lines:[{receivable_type:'Document',receivable_id:'fr-1',received_value:1}]}}).status,422);
 validateState(c);
});

test('an FR has its own non-standalone receipt: distinct id, RC FR<series>/<n>, same date, customer and total, positive line to the FR',()=>{
 const c=snapshot(),fr=doc(c,'fr-1'),[id]=fr.receipts_ids;
 assert.notEqual(id,fr.id);assert.ok(!c.receipts.some(r=>r.id===id),'the FR receipt is not stored');
 const r=rcpt(c,id);
 assert.deepEqual({no:r.document_no,date:r.date,customer:r.customer_id,gross:r.gross_total,standalone:r.standalone,deleted:r.deleted,mechanism:r.payment_mechanism},
  {no:'RC FRSYN/1',date:fr.date,customer:'c1',gross:125,standalone:false,deleted:false,mechanism:'TR'});
 assert.deepEqual(r.lines,[{receivable_type:'Document',receivable_id:'fr-1',received_value:125}]);
 assert.equal(r.status,undefined);assert.equal(r.currency_iso_code,undefined);assert.equal(r.account,undefined);
 // A new FR: the creation answer already names its receipt, which is listed and readable at once.
 const created=create(c,{document_type:'FR',payment_mechanism:'TR'});
 assert.deepEqual([created.status,created.pending_total],[3,0]);
 const own=rcpt(c,created.receipts_ids[0]);assert.equal(own.document_no,'RC '+created.document_no.replace(/\s+/g,''));
 assert.ok(rcpts(c).data.some(x=>x.id===own.id&&x.attributes.standalone===false));
});

test('the FR receipt id is stable across reads, restarts and restores, and never collides with a stored id',()=>{
 const c=snapshot(),id=doc(c,'fr-1').receipts_ids[0];
 assert.equal(doc(c,'fr-1').receipts_ids[0],id);
 const restored=JSON.parse(JSON.stringify(c));assert.equal(doc(restored,'fr-1').receipts_ids[0],id);
 assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 const other=snapshot();other.invoices.find(r=>r.id==='fr-1').id='fr-2';
 other.invoices.find(r=>r.id==='fr-2').lines[0].document_id='fr-2';
 assert.notEqual(doc(other,'fr-2').receipts_ids[0],id);
});

test('standalone RC: standalone:true, no status, no currency_iso_code, positive lines; the stored row keeps its fields',()=>{
 const c=snapshot(),r=rcpt(c,'rc-1');
 assert.equal(r.standalone,true);assert.equal(r.status,undefined);assert.equal(r.currency_iso_code,undefined);assert.equal(r.deleted,false);
 assert.ok(r.lines.every(l=>l.received_value>0));
 const stored=c.receipts.find(x=>x.id==='rc-1');assert.equal(stored.status,1);assert.equal(stored.currency_iso_code,'EUR');
 const fresh=pay(c,'ft-open',10);assert.equal(fresh.standalone,true);assert.equal(fresh.currency_iso_code,undefined);assert.equal(fresh.status,undefined);
});

test('detail, v1 listing and JSON:API collection agree on status, pending, receipts_ids and the customer',()=>{
 const c=snapshot(),list=v1docs(c),collection=docs(c).data;
 for(const row of c.invoices){
  const d=doc(c,row.id),v=byId(list,row.id),j=byId(collection,row.id);
  assert.deepEqual([v.status,v.pending_total,v.receipts_ids],[d.status,d.pending_total,d.receipts_ids],row.id+' v1');
  assert.deepEqual([j.attributes.status,j.attributes.pending_total,j.attributes.receipts_ids],[d.status,d.pending_total,d.receipts_ids],row.id+' collection');
  assert.equal(j.relationships.customer.data.id,d.customer_id);
 }
 const rlist=rcpts(c).data;
 for(const r of rlist){const d=rcpt(c,r.id);assert.deepEqual([r.attributes.document_no,r.attributes.gross_total,r.attributes.standalone],[d.document_no,d.gross_total,d.standalone])}
 // Every receipt named by a document exists, and every receipt line points back to that document.
 for(const d of collection)for(const id of d.attributes.receipts_ids??[])assert.ok(rcpt(c,id).lines.some(l=>l.receivable_id===d.id),d.id+' -> '+id);
});

test('JSON:API collections: {data} resources with relationships, no links, no meta; empty and past-the-end pages are 200 data:[]',()=>{
 const c=snapshot(),body=docs(c);
 assert.deepEqual(Object.keys(body),['data']);
 for(const item of body.data){
  assert.equal(item.type,'commercial_sales_documents');assert.equal(typeof item.id,'string');
  for(const k of ['id','customer_id','account','lines','remaining_cents'])assert.ok(!(k in item.attributes),k);
  assert.deepEqual(Object.keys(item.relationships),['customer','currency']);assert.equal(item.relationships.customer.data.type,'customers');
 }
 const r=rcpts(c);assert.deepEqual(Object.keys(r),['data']);assert.ok(r.data.every(x=>x.type==='commercial_sales_receipts'&&!('lines' in x.attributes)&&!('status' in x.attributes)&&!('currency_iso_code' in x.attributes)));
 assert.deepEqual(docs(c,{filter:"\"documents.external_reference='absent'\""}),{data:[]});
 assert.deepEqual(rcpts(c,{filter:"\"receipts.customer_id='none'\""}),{data:[]});
 const all=docs(c).data.map(x=>x.id),pages=[1,2,3].map(n=>docs(c,{'page[number]':String(n),'page[size]':'2'}).data.map(x=>x.id));
 assert.deepEqual(pages.flat(),all);assert.equal(new Set(pages.flat()).size,all.length);
 assert.deepEqual(docs(c,{'page[number]':'4','page[size]':'2'}),{data:[]});
 // The v1 listing keeps its 0.2.4 envelope (not used by the consumer; production's bare array is a documented gap).
 assert.ok('links' in ok(call(c,'listInvoice')));
});

test('receipts by customer list the RCs and the FR receipt; number search finds the FR receipt; filters still refuse bare expressions',()=>{
 const c=snapshot(),frReceipt=doc(c,'fr-1').receipts_ids[0];
 const ids=rcpts(c,{filter:"\"receipts.customer_id='c1'\""}).data.map(x=>x.id).sort();
 assert.deepEqual(ids,['rc-1','rc-2',frReceipt].sort());
 assert.deepEqual(rcpts(c,{'filter[document_no]':'RC FRSYN/1'}).data.map(x=>x.id),[frReceipt]);
 assert.deepEqual(rcpts(c,{filter:"\"receipts.date BETWEEN '2026-12-04' AND '2026-12-04'\""}).data.map(x=>x.id),[frReceipt]);
 assert.equal(call(c,'listReceiptCollection',{query:{filter:"receipts.customer_id='c1'"}}).status,400);
 assert.equal(call(c,'listReceiptCollection',{query:{'filter[customer_id]':'c1'}}).status,400);
 assert.deepEqual(docs(c,{filter:"\"documents.status=3\""}).data.map(x=>x.id).sort(),['fr-1','ft-paid']);
});

test('0.2.4 snapshot: valid, read without any write, sequences continue, the FR adds no RC number',()=>{
 const c=snapshot();validateState(c);const before=structuredClone(c);
 doc(c,'fr-1');docs(c);rcpts(c);v1docs(c);rcpt(c,'rc-2');rcpt(c,doc(c,'fr-1').receipts_ids[0]);
 assert.deepEqual(c,before,'reads changed the persisted state');
 const ft=create(c),fr=create(c,{document_type:'FR'}),rc=pay(c,ft.id,1);
 assert.deepEqual([ft.document_no,fr.document_no,rc.document_no],['FT SYN/4','FR SYN/2','RC SYN/3']);
 assert.equal(c.receipts.length,before.receipts.length+1,'only the RC is stored');
 validateState(c);validateState(JSON.parse(JSON.stringify(c)));
 // Persisted amounts and numbers of the original documents are untouched.
 for(const row of before.invoices)assert.deepEqual(c.invoices.find(r=>r.id===row.id),row);
});

// ---- 0.2.5 consolidation: derived identifiers, endpoint presence, bidirectional relations, currency.

const frRow=(account,id,n)=>({document_type:'FR',date:'2026-12-04',customer_id:'c1',lines:[{id:'l-'+account+'-'+id,document_id:id}],id,account,status:1,document_no:'FR SYN/'+n,created_at:'2026-12-04T10:00:00.000Z',updated_at:'2026-12-04T10:00:00.000Z',gross_total:1,pending_total:0,remaining_cents:0});

test('derived receipt ids: no collision over 10 000 FRs read through the collection, distinct across accounts for the same document id, never a stored id',()=>{
 const c=snapshot();c.accounts.push({id:'b',client_id:'b'});c.customers.push({id:'c1',account:'b',attributes:{tax_registration_number:'599000001'}});
 c.invoices.push(frRow('b','fr-1',1));
 const ids=new Set();
 // Same document id in two accounts (valid state): two different receipt ids.
 const a=doc(c,'fr-1').receipts_ids[0];
 const b=fiscal({database:memory(c),operationId:'getInvoice',request:{method:'GET',path:'/s',rawPath:'/s',params:{id:'fr-1'},query:{},headers:{authorization:'Bearer b'}},operation:{},client:{virtualClient:null,testUuid:null},virtualHost:'default',transactionId:'s',signal:new AbortController().signal,logger:()=>{}});
 assert.equal(b.status,401);// no session for b: read b's view through a session
 c.sessions.push({account:'b',access_token:'b',expires_at:4102444800000});
 const bid=fiscal({database:memory(c),operationId:'getInvoice',request:{method:'GET',path:'/s',rawPath:'/s',params:{id:'fr-1'},query:{},headers:{authorization:'Bearer b'}},operation:{},client:{virtualClient:null,testUuid:null},virtualHost:'default',transactionId:'s',signal:new AbortController().signal,logger:()=>{}}).body.receipts_ids[0];
 assert.notEqual(a,bid);
 // Many FRs in one account: all distinct, all version 8, none equal to a stored receipt id.
 const big=snapshot();big.invoices=Array.from({length:10000},(_,i)=>frRow('a',crypto.randomUUID(),i+1));big.receipts=[];big.sequences=[{account:'a',document_type:'FR',series:'SYN',last_number:10000}];
 const all=rcpts(big,{'page[size]':'1000','page[number]':'1'});assert.equal(all.data.length,1000);
 const listed=ok(call(big,'listReceipt')).data;// v1 listing pages by 100; collect every page
 for(let n=1;n<=10;n++)for(const r of rcpts(big,{'page[size]':'1000','page[number]':String(n)}).data){assert.ok(!ids.has(r.id),'collision '+r.id);ids.add(r.id);assert.match(r.id,/^[0-9a-f]{8}-[0-9a-f]{4}-8/)}
 assert.equal(ids.size,10000);assert.ok(listed.length>0);
 for(const stored of snapshot().receipts)assert.ok(!ids.has(stored.id));
});

test('derivedId: deterministic, version 8, no collision over 200 000 seeds (random and sequential ids, two accounts)',()=>{
 assert.equal(derivedId('invoice-receipt:a:x'),derivedId('invoice-receipt:a:x'));
 const seen=new Set();
 for(let i=0;i<50000;i++)for(const seed of ['invoice-receipt:a:'+crypto.randomUUID(),'invoice-receipt:b:'+crypto.randomUUID(),'invoice-receipt:a:fr-'+i,'invoice-receipt:b:fr-'+i]){
  const id=derivedId(seed);assert.match(id,/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);assert.ok(!seen.has(id),'collision '+seed);seen.add(id);
 }
 assert.equal(seen.size,200000);
});

test('the FR receipt is present in every relevant endpoint: v1 listing, collection (customer, number, date, standalone), detail and print link',()=>{
 const c=snapshot();c.print_config=[{id:'default',origin:'http://127.0.0.1:8080'}];
 const id=doc(c,'fr-1').receipts_ids[0];
 assert.ok(ok(call(c,'listReceipt')).data.some(r=>r.id===id),'v1 listing');
 for(const query of [{filter:"\"receipts.customer_id='c1'\""},{'filter[document_no]':'RC FRSYN/1'},{filter:"\"receipts.date='2026-12-04'::date\""},{filter:"\"receipts.standalone='false'\""}]){
  assert.deepEqual(rcpts(c,query).data.filter(r=>r.id===id).length,1,JSON.stringify(query));
 }
 assert.ok(!rcpts(c,{filter:"\"receipts.standalone='true'\""}).data.some(r=>r.id===id));
 assert.equal(rcpt(c,id).id,id);
 const link=ok(call(c,'printLink',{params:{id},query:{'filter[type]':'Receipt'}}));assert.match(link.data.attributes.url,/\/public-file\//);
 assert.equal(call(c,'getReceipt',{params:{id:'8'+id.slice(1)}}).status,404,'an unknown id stays 404');
});

test('bidirectional relations: FR.receipts_ids -> receipt, receipt line -> FR, on detail, v1 listing and collections',()=>{
 const c=snapshot(),created=create(c,{document_type:'FR',payment_mechanism:'MO'});
 for(const frId of ['fr-1',created.id]){
  const fromDetail=doc(c,frId).receipts_ids,fromList=byId(v1docs(c),frId).receipts_ids,fromCollection=byId(docs(c).data,frId).attributes.receipts_ids;
  assert.deepEqual(fromList,fromDetail);assert.deepEqual(fromCollection,fromDetail);assert.equal(fromDetail.length,1);
  const r=rcpt(c,fromDetail[0]);assert.deepEqual(r.lines.map(l=>l.receivable_id),[frId]);
  const listed=byId(rcpts(c).data,fromDetail[0]);assert.equal(listed.relationships.customer.data.id,doc(c,frId).customer_id);
 }
 // Every receipt line points to a document whose receipts_ids names the receipt back (RCs and FR receipts).
 for(const r of ok(call(c,'listReceipt')).data)for(const l of r.lines)assert.ok(doc(c,l.receivable_id).receipts_ids.includes(r.id),r.id);
});

test('currencies: documented reference resource; documents carry iso code + id, receipts only the id / relationship',()=>{
 const c=snapshot();
 const viaMaster=(operationId,params={})=>master({database:memory(c),operationId,request:{method:'GET',path:'/api/currencies',rawPath:'/api/currencies',params,query:{},headers:{authorization:'Bearer a'}},operation:{},client:{virtualClient:null,testUuid:null},virtualHost:'default',transactionId:'s',signal:new AbortController().signal,logger:()=>{}});
 const list=ok(viaMaster('listCurrency')).data;
 assert.deepEqual(ok(viaMaster('getCurrency',{id:'1'})).data,{id:'1',type:'currencies',attributes:{iso_code:'EUR',symbol:'€'},relationships:{country:{data:{type:'countries',id:'pt'}}}});
 assert.equal(viaMaster('getCurrency',{id:'99'}).status,404);
 assert.deepEqual(list.map(x=>[x.type,x.id,x.attributes.iso_code]),[['currencies','1','EUR'],['currencies','2','USD']]);
 assert.equal(c.currencies.length,2);
 const d=doc(c,'ft-paid');assert.deepEqual([d.currency_iso_code,d.currency_id],['EUR',1]);
 const r=rcpt(c,'rc-2');assert.equal(r.currency_iso_code,undefined);assert.equal(r.currency_id,1);
 const fr=rcpt(c,doc(c,'fr-1').receipts_ids[0]);assert.equal(fr.currency_iso_code,undefined);assert.equal(fr.currency_id,1);
 for(const item of rcpts(c).data){assert.equal(item.attributes.currency_iso_code,undefined);assert.equal(item.attributes.currency_id,undefined);assert.deepEqual(item.relationships.currency.data,{type:'currencies',id:'1'})}
 for(const item of docs(c).data){assert.equal(item.attributes.currency_iso_code,'EUR');assert.deepEqual(item.relationships.currency.data,{type:'currencies',id:'1'})}
 // A document stored without a code (allowed by the 0.2.x create path) is in the base currency.
 assert.equal(c.invoices.find(x=>x.id==='ft-draft').currency_iso_code,undefined);assert.deepEqual([doc(c,'ft-draft').currency_iso_code,doc(c,'ft-draft').currency_id],['EUR',1]);
});

test('currencies: a USD document gets a USD receipt (id 2); mixed currencies refused; unknown code -> null id and null relationship',()=>{
 const c=snapshot(),usd=create(c,{currency_iso_code:'USD'}),usdFr=create(c,{document_type:'FR',currency_iso_code:'USD'});
 assert.deepEqual([usd.currency_iso_code,usd.currency_id],['USD',2]);
 const rc=pay(c,usd.id,10);assert.equal(rc.currency_id,2);assert.equal(c.receipts.at(-1).currency_iso_code,'USD');
 assert.equal(rcpt(c,usdFr.receipts_ids[0]).currency_id,2);
 const mixed=call(c,'createReceipt',{body:{date:'2026-12-12',customer_id:'c1',payment_mechanism:'MO',lines:[{receivable_type:'Document',receivable_id:usd.id,received_value:1},{receivable_type:'Document',receivable_id:'ft-open',received_value:1}]}});
 assert.equal(mixed.status,422);assert.equal(c.receipts.length,3,'nothing written');
 const odd=create(c,{currency_iso_code:'XTS'});assert.deepEqual([odd.currency_iso_code,odd.currency_id],['XTS',null]);
 assert.equal(byId(docs(c).data,odd.id).relationships.currency.data,null);
 const oddRc=pay(c,odd.id,5);assert.equal(oddRc.currency_id,null);assert.equal(byId(rcpts(c).data,oddRc.id).relationships.currency.data,null);
 validateState(c);
});

test('0.2.4 snapshot and currency: stored receipts keep currency_iso_code EUR, presented as currency_id 1; reads write nothing',()=>{
 const c=snapshot(),before=structuredClone(c);
 assert.deepEqual([rcpt(c,'rc-1').currency_id,rcpt(c,'rc-1').currency_iso_code],[1,undefined]);rcpts(c);docs(c);
 assert.deepEqual(c,before);assert.ok(c.receipts.every(r=>r.currency_iso_code==='EUR'));
});
