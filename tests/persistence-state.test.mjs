import test from 'node:test';
import assert from 'node:assert/strict';
import {nextNumber} from '../arena/functions/sequences.mjs';
import validateState from '../arena/functions/validate-state.mjs';
const state=()=>({accounts:[{id:'a',client_id:'a'},{id:'b',client_id:'b'}],customers:[{id:'c',account:'a',attributes:{tax_registration_number:'000000001'}},{id:'c',account:'b',attributes:{tax_registration_number:'000000001'}}],countries:[{id:'pt'}],addresses:[],products:[],services:[],invoices:[],receipts:[],sequences:[]});
function memory(c){const match=(r,q)=>Object.entries(q).every(([k,v])=>r[k]===v);return {collection(n){const data=c[n]??(c[n]=[]);return {find:(q={})=>structuredClone(data.filter(r=>match(r,q))),insert(r){data.push(structuredClone(r));return r},update(q,p){let count=0;for(const r of data)if(match(r,q)){Object.assign(r,p);count++}return count}}}}}
function invoice(c,account='a',id='invoice'){
 const n=nextNumber(memory(c),account,'FT');c.invoices.push({account,id,customer_id:'c',document_type:'FT',document_no:'FT SYN/'+n,status:1,lines:[{id:'line-'+id,document_id:id}],gross_total:100,pending_total:100,remaining_cents:10000});return n;
}
function receipt(c){const n=nextNumber(memory(c),'a','RC');c.receipts.push({account:'a',id:'receipt',customer_id:'c',document_no:'RC SYN/'+n,status:1,deleted:false,gross_total:40,net_total:40,lines:[{receivable_id:'invoice',received_value:40}]});c.invoices[0].pending_total=60;c.invoices[0].remaining_cents=6000;}
test('preserve identities, partial settlement and tenant-specific sequences after serialization',()=>{
 const c=state();assert.equal(invoice(c),1);receipt(c);assert.equal(invoice(c,'b','b-invoice'),1);validateState(c);
 const restored=JSON.parse(JSON.stringify(c));validateState(restored);assert.deepEqual(restored,c);
 assert.equal(invoice(restored,'a','next'),2);assert.equal(invoice(restored,'b','b-next'),2);validateState(restored);assert.equal(restored.invoices[0].remaining_cents,6000);
});
test('number does not regress after deletion, sequence scoped by tenant/type',()=>{
 const c=state();invoice(c);c.invoices=[];assert.equal(invoice(c,'a','new'),2);assert.equal(invoice(c,'b','other'),1);assert.equal(nextNumber(memory(c),'a','FR'),1);validateState(c);
});
test('duplicate number, regression, cross-tenant relation and inconsistent balance rejected',()=>{
 const c=state();invoice(c);receipt(c);validateState(c);
 for(const mutate of [s=>{s.sequences[0].last_number=0},s=>{s.invoices.push({...s.invoices[0],id:'duplicate',lines:[{id:'different',document_id:'duplicate'}]})},s=>{s.receipts[0].account='b'},s=>{s.invoices[0].pending_total=99}]){
  const copy=structuredClone(c);mutate(copy);assert.throws(()=>validateState(copy),/Invalid Arena state/);
 }
});
test('draft and invoice without pre-existing customer are valid',()=>{
 const c=state();c.invoices.push({account:'a',id:'draft',customer_id:null,document_type:'FT',document_no:null,status:0,lines:[{id:'draft-line',document_id:'draft'}],gross_total:10,pending_total:10,remaining_cents:1000});validateState(c);
});
