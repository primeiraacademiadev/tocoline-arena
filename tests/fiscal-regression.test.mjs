import test from 'node:test';
import assert from 'node:assert/strict';
import fiscal from '../arena/functions/fiscal.mjs';
import master from '../arena/functions/master.mjs';
import validateState from '../arena/functions/validate-state.mjs';

const nif='000000001', otherNif='000000002';
const customer=(account,id,number=nif,name='Original name')=>({account,id,attributes:{tax_registration_number:number,business_name:name}});
const state=()=>({accounts:[{id:'a',client_id:'a'},{id:'b',client_id:'b'}],countries:[{id:'pt'}],customers:[],addresses:[],products:[],services:[],invoices:[],receipts:[],sequences:[],sessions:['a','b'].map(account=>({account,access_token:account,expires_at:Date.now()+60000}))});
function memory(c,{failInvoice=false}={}){
 const match=(row,query)=>Object.entries(query).every(([k,v])=>row[k]===v);
 return {collection(name){
  const rows=c[name]??(c[name]=[]);
  return {
   find:(query={})=>structuredClone(rows.filter(r=>match(r,query))),
   findOne:(query={})=>structuredClone(rows.find(r=>match(r,query))??null),
   insert(row){if(failInvoice&&name==='invoices')throw Error('Synthetic storage failure');rows.push(structuredClone(row));return structuredClone(row)},
   update(query,patch){let n=0;for(const row of rows)if(match(row,query)){Object.assign(row,structuredClone(patch));n++}return n},
   delete(query){let n=0;for(let i=rows.length-1;i>=0;i--)if(match(rows[i],query)){rows.splice(i,1);n++}return n}
  };
 }};
}
function call(c,handler,operationId,{account='a',body,params={},query={},db=memory(c)}={}){
 return handler({database:db,operationId,request:{method:body?'POST':'GET',path:'/synthetic',rawPath:'/synthetic',params,query,headers:{authorization:'Bearer '+account},body},operation:{},client:{virtualClient:null,testUuid:null},virtualHost:'default',transactionId:'synthetic',signal:new AbortController().signal,logger:()=>{}});
}
const ok=response=>{assert.equal(response.status,200,JSON.stringify(response.body));return response.body};
const invoice=(number=nif,name='Inline name')=>({document_type:'FT',date:'2026-01-01',customer_tax_registration_number:number,customer_business_name:name,lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:10,tax_code:'NOR',tax_percentage:23}]});
const create=(c,body,options={})=>call(c,fiscal,'createInvoice',{body,...options});
const getCustomer=(c,id,account='a')=>ok(call(c,master,'getCustomer',{params:{id},account})).data;
const findCustomer=(c,number=nif,account='a')=>ok(call(c,master,'listCustomer',{query:{'filter[tax_registration_number]':number},account})).data;
const settle=(c,ft,account='a',customer_id=ft.customer_id)=>call(c,fiscal,'createReceipt',{account,body:{date:'2026-01-02',customer_id,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:ft.id,received_value:ft.pending_total}]}});

test('A1: resolve existing customer by NIF, preserve ID, name and master data',()=>{
 const c=state();c.customers.push(customer('a','existing'));
 const before=structuredClone(c.customers);
 const ft=ok(create(c,invoice()));
 assert.equal(ft.customer_id,'existing');assert.equal(ft.customer_business_name,'Original name');
 assert.deepEqual(c.customers,before);assert.equal(findCustomer(c)[0].id,'existing');
 assert.equal(getCustomer(c,'existing').attributes.business_name,'Original name');
 validateState(c);
});
test('A1: create customer inline, subsequent emission and explicit ID reuse, receipt settlement',()=>{
 const c=state();const ft=ok(create(c,invoice()));
 assert.ok(typeof ft.customer_id==='string'&&ft.customer_id.length>0);
 const original=getCustomer(c,ft.customer_id);
 assert.equal(original.attributes.tax_registration_number,nif);assert.equal(original.attributes.business_name,'Inline name');
 assert.equal(findCustomer(c).length,1);assert.equal(findCustomer(c)[0].id,ft.customer_id);
 const second=ok(create(c,invoice(nif,'Different name')));assert.equal(second.customer_id,ft.customer_id);
 assert.equal(second.customer_business_name,'Inline name');assert.deepEqual(getCustomer(c,ft.customer_id),original);
 const {customer_tax_registration_number,customer_business_name,...payload}=invoice();
 const explicit=ok(create(c,{...payload,customer_id:ft.customer_id}));assert.equal(explicit.customer_id,ft.customer_id);
 assert.equal(c.customers.length,1);
 const duplicate=call(c,master,'createCustomer',{body:{data:{type:'customers',attributes:{tax_registration_number:nif,business_name:'Duplicate'}}}});
 assert.equal(duplicate.status,403);
 const rc=ok(settle(c,ft));assert.equal(rc.customer_id,ft.customer_id);assert.equal(rc.gross_total,12.3);
 assert.equal(ok(call(c,fiscal,'getInvoice',{params:{id:ft.id}})).pending_total,0);
 validateState(c);
});
test('A1: identical NIF is isolated by authenticated account, no cross-account receipt',()=>{
 const c=state();c.customers.push(customer('b','foreign'));
 const a=ok(create(c,invoice())), b=ok(create(c,invoice(),{account:'b'}));
 assert.notEqual(a.customer_id,'foreign');assert.equal(b.customer_id,'foreign');
 assert.equal(findCustomer(c,nif,'a').length,1);assert.equal(findCustomer(c,nif,'b').length,1);
 assert.equal(call(c,master,'getCustomer',{account:'b',params:{id:a.customer_id}}).status,404);
 assert.equal(settle(c,a,'b','foreign').status,422);validateState(c);
});
test('A1: invalid explicit ID, NIF, name or invoice lines never create a customer',()=>{
 const c=state();c.customers.push(customer('b','foreign'));
 const before=structuredClone(c.customers);
 for(const body of [{...invoice(),customer_id:'missing'},{...invoice(),customer_id:'foreign'},invoice('invalid'),invoice(nif,'  '),{...invoice(),lines:[]},{...invoice(),lines:[{...invoice().lines[0],quantity:0}]}]){
  assert.equal(create(c,body).status,422);assert.deepEqual(c.customers,before);assert.equal(c.invoices.length,0);assert.equal(c.sequences.length,0);
 }
});
test('A1: draft resolves identity but consumes no document number',()=>{
 const c=state();const draft=ok(create(c,{...invoice(),finalize:0}));assert.equal(draft.status,0);assert.equal(draft.document_no,null);
 assert.ok(draft.customer_id);assert.equal(c.sequences.length,0);assert.equal(ok(create(c,invoice())).customer_id,draft.customer_id);
 validateState(c);
});
test('A1: failed invoice storage removes newly created customer; existing identity remains',()=>{
 const c=state();assert.throws(()=>create(c,invoice(),{db:memory(c,{failInvoice:true})}),/Synthetic storage failure/);
 assert.equal(c.customers.length,0);assert.equal(c.invoices.length,0);assert.equal(c.sequences[0].last_number,1);
 c.customers.push(customer('a','existing'));
 assert.throws(()=>create(c,invoice(),{db:memory(c,{failInvoice:true})}),/Synthetic storage failure/);
 assert.equal(c.customers.length,1);assert.equal(c.customers[0].id,'existing');
 const ft=ok(create(c,invoice()));assert.equal(ft.document_no,'FT SYN/3');validateState(c);
});

for(const [kind,suffix] of [['products','Product'],['services','Service']]){
 test('A2: '+kind+' project VAT and exemption attributes on list and get without mutation',()=>{
  const c=state();const item=(id,attrs,account='a')=>({id,account,attributes:{item_code:id,...attrs}});
  c[kind].push(item('vat',{tax_code:'NOR'}),item('exempt',{tax_code:'ISE',tax_exemption_reason_id:'m01'}),item('numeric',{tax_code:'ISE',tax_exemption_reason_id:7}),item('applied',{tax_code:'ISE',tax_exemption_reason_id:'m01',applied_tax_code:'ISE',applied_tax_exemption_reason_id:'m02'}),item('no-reason',{tax_code:'ISE'}),item('stale',{tax_code:'INT',tax_exemption_reason_id:'m01',applied_tax_exemption_reason_id:'m02'}),item('foreign',{tax_code:'ISE',tax_exemption_reason_id:'m01'},'b'));
  const before=structuredClone(c[kind]);
  const list=ok(call(c,master,'list'+suffix)).data;assert.equal(list.length,6);
  const expected={vat:['NOR',null],exempt:['ISE','m01'],numeric:['ISE',7],applied:['ISE','m02'],'no-reason':['ISE',null],stale:['INT',null]};
  for(const [id,[code,reason]] of Object.entries(expected)){
   const resource=list.find(r=>r.id===id);
   assert.equal(resource.attributes.applied_tax_code,code);assert.equal(resource.attributes.applied_tax_exemption_reason_id,reason);
   assert.deepEqual(ok(call(c,master,'get'+suffix,{params:{id}})).data,resource);
   for(const [k,v] of Object.entries(before.find(r=>r.id===id).attributes))if(!k.startsWith('applied_tax_'))assert.equal(resource.attributes[k],v);
  }
  assert.deepEqual(c[kind],before);
  validateState(c);
 });
 test('A2: '+kind+' create and update responses use the same projection, legacy raw rows preserved',()=>{
  const c=state();const body={data:{type:kind,attributes:{item_code:'X',tax_code:'ISE',tax_exemption_reason_id:'m01'}}};
  const result=ok(call(c,master,'create'+suffix,{body})).data;
  assert.equal(result.attributes.applied_tax_exemption_reason_id,'m01');assert.equal(c[kind][0].attributes.applied_tax_exemption_reason_id,undefined);
  const changed=ok(call(c,master,'update'+suffix,{body:{data:{type:kind,id:result.id,attributes:{tax_code:'RED'}}}})).data;
  assert.equal(changed.id,result.id);assert.equal(changed.attributes.applied_tax_code,'RED');assert.equal(changed.attributes.applied_tax_exemption_reason_id,null);
  assert.equal(c[kind][0].attributes.tax_exemption_reason_id,'m01');assert.equal(c[kind][0].attributes.applied_tax_code,undefined);
  assert.deepEqual(ok(call(c,master,'get'+suffix,{params:{id:result.id}})).data,changed);
 });
}

test('Persistence: four historical documents including an unlinked finalized FT remain valid and unchanged; new identity and RC survive serialization',()=>{
 const c=state();c.customers.push(customer('a','old-c',otherNif),customer('b','old-b',otherNif));
 const historical={account:'a',id:'legacy',customer_id:null,customer_tax_registration_number:nif,customer_business_name:'Legacy',document_type:'FT',document_no:'FT SYN/1',status:1,lines:[{id:'legacy-line',document_id:'legacy'}],gross_total:10,pending_total:10,remaining_cents:1000};
 c.invoices.push(historical);c.sequences.push({account:'a',document_type:'FT',series:'SYN',last_number:1});
 const a=ok(create(c,invoice(otherNif))), b=ok(create(c,invoice(otherNif),{account:'b'}));
 ok(settle(c,a));assert.equal(c.invoices.length+c.receipts.length,4);assert.equal(b.document_no,'FT SYN/1');
 c.services.push({account:'a',id:'legacy-service',attributes:{item_code:'S1',tax_code:'ISE',tax_exemption_reason_id:'m01'}});
 validateState(c);
 const restored=JSON.parse(JSON.stringify(c));validateState(restored);assert.deepEqual(restored,c);
 const baseline=structuredClone({invoices:restored.invoices,receipts:restored.receipts,services:restored.services});
 const projected=ok(call(restored,master,'listService')).data[0];assert.equal(projected.attributes.applied_tax_exemption_reason_id,'m01');
 const ft=ok(create(restored,invoice()));assert.equal(ft.document_no,'FT SYN/3');assert.ok(ft.customer_id);
 const rc=ok(settle(restored,ft));assert.equal(rc.document_no,'RC SYN/2');
 assert.deepEqual(restored.invoices.slice(0,3),baseline.invoices);assert.deepEqual(restored.receipts.slice(0,1),baseline.receipts);assert.deepEqual(restored.services,baseline.services);
 assert.equal(restored.invoices[0].customer_id,null);
 validateState(restored);const secondRestore=JSON.parse(JSON.stringify(restored));validateState(secondRestore);
 assert.equal(findCustomer(secondRestore)[0].id,ft.customer_id);assert.equal(ok(create(secondRestore,invoice())).customer_id,ft.customer_id);validateState(secondRestore);
});
