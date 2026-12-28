import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';

// This harness intentionally accepts no environment URL or container name.
const image='tocoline-arena:ci';
const suffix=randomUUID();
const volume='arena-persistence-'+suffix;
const name='arena-persistence-'+suffix;
const docker=(...args)=>execFileSync('/usr/bin/docker',args,{encoding:'utf8',timeout:60000,stdio:['ignore','pipe','pipe']}).trim();
const remove=()=>{try{docker('rm','-f',name)}catch{/* already absent */}};
let api,management;
function port(internal){
 const value=docker('port',name,internal+'/tcp');
 const match=/^127\.0\.0\.1:(\d+)$/.exec(value);
 assert.ok(match,'expected dynamically allocated loopback port');
 return 'http://127.0.0.1:'+match[1];
}
function start(mode,allowInit){
 docker('run','-d','--name',name,'-p','127.0.0.1::8080','-p','127.0.0.1::3000',
  '-v',volume+':/state','-e','PERSISTENCE_MODE='+mode,'-e','PERSISTENCE_DIRECTORY=/state',
  '-e','PERSISTENCE_ALLOW_INIT='+allowInit,'-e','PERSISTENCE_INTERVAL_SECONDS=1',
  '-e','PERSISTENCE_RETENTION=3',image);
 api=port(8080);management=port(3000);
}
const call=(base,path,opts={})=>fetch(base+path,{...opts,redirect:'manual',signal:AbortSignal.timeout(5000)});
async function json(base,path,opts={},expected=200){
 const response=await call(base,path,opts);
 assert.equal(response.status,expected,path+' expected '+expected);
 return response.json();
}
const status=()=>json(management,'/persistence/status');
// Waits are bounded by a deadline, not a number of attempts: a slow engine start (a loaded host) is
// waited for, a terminal wrong state fails at once. ARENA_ACCEPTANCE_WAIT_MS: 1000–600000, default 120000.
const waitMs=(()=>{
 const raw=process.env.ARENA_ACCEPTANCE_WAIT_MS??'120000';
 const value=Number(raw);
 if(!/^\d+$/.test(raw)||value<1000||value>600000)throw Error('ARENA_ACCEPTANCE_WAIT_MS must be an integer between 1000 and 600000');
 return value;
})();
class Unrecoverable extends Error{}
async function eventually(fn,label){
 const deadline=Date.now()+waitMs;
 let last;
 while(true){
  try{const result=await fn();if(result)return result}catch(e){if(e instanceof Unrecoverable)throw e;last=e}
  const left=deadline-Date.now();
  if(left<=0)throw Error('Timed out after '+waitMs+' ms: '+label,{cause:last});
  await delay(Math.min(250,left));
 }
}
// READY and FAILED are terminal engine states: once reached, the other one will not follow.
async function ready(expected='READY'){
 await eventually(async()=>{
  const response=await call(management,'/ready');
  const body=await response.json();
  if(body.status!==expected){
   if(['READY','FAILED'].includes(body.status))throw new Unrecoverable('Expected '+expected+', engine is '+body.status);
   return false;
  }
  assert.equal(response.status,expected==='READY'?200:503);
  assert.equal(body.openForRequests,expected==='READY');return true;
 },expected);
}
const login=async(account,client)=>{
 const headers=client?{'virtual-client':client}:{};
 const clientId='synthetic-'+account;
 const fixture=await json(management,'/virtual-hosts/default/database/accounts/one?'+new URLSearchParams({filter:JSON.stringify({client_id:clientId})}));
 assert.ok(fixture?.redirect_uri);
 const q=new URLSearchParams({client_id:clientId,redirect_uri:fixture.redirect_uri,response_type:'code',scope:'commercial'});
 const auth=await call(api,'/oauth/auth?'+q,{headers});assert.equal(auth.status,302);
 const code=new URL(auth.headers.get('location')).searchParams.get('code');assert.ok(code);
 return json(api,'/oauth/token',{method:'POST',headers:{...headers,authorization:'Basic '+Buffer.from('synthetic-'+account+':synthetic-secret-'+account).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,scope:'commercial'})});
};
const request=(token,path,body,client)=>call(api,path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token.access_token,'content-type':'application/vnd.api+json',...(client?{'virtual-client':client}:{})},...(body?{body:JSON.stringify(body)}:{})});
async function commercial(token,path,body,client){
 const response=await request(token,path,body,client);assert.equal(response.status,200,path);return response.json();
}
const master=(type,attributes)=>({data:{type,attributes}});
const invoices='/api/v1/commercial_sales_documents',receipts='/api/v1/commercial_sales_receipts';
const invoicePayload=(customer,ref)=>({document_type:'FT',date:'2026-01-01',customer_id:customer,currency_iso_code:'EUR',vat_included_prices:false,external_reference:ref,lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:2,unit_price:10,tax_code:'NOR',tax_percentage:23}]});
const receiptPayload=(customer,invoice,amount)=>({date:'2026-01-02',customer_id:customer,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:invoice,received_value:amount}]});
const list=()=>json(management,'/persistence/dumps');
const save=()=>json(management,'/persistence/save',{method:'POST'},201);
async function latest(){const ids=await list();assert.ok(ids.length);return json(management,'/persistence/dumps/'+ids[0]);}
const collection=(n)=>json(management,'/virtual-hosts/default/database/'+n);
async function recovered(expected){
 const current=await latest();assert.deepEqual(current,expected);
 for(const [name,rows] of Object.entries(expected.collections))assert.deepEqual(await collection(name),rows,name);
 for(const name of ['sessions','codes','print_tickets'])assert.deepEqual(await collection(name),[],name+' must be empty after restore');
}
try{
 docker('volume','create',volume);
 docker('run','--rm','--user','0','-v',volume+':/state','--entrypoint','sh',image,'-c','chown node:node /state');
 // Missing state without initialization: fail closed.
 start('manual','false');await ready('FAILED');
 assert.equal((await call(api,'/api/customers')).status,503);
 assert.equal((await list()).length,0);remove();

 start('manual','true');await ready();
 const a=await login('a'),b=await login('b');
 const customer=(await commercial(a,'/api/customers',master('customers',{tax_registration_number:'000000001',business_name:'Synthetic A'}))).data;
 const address=(await commercial(a,'/api/addresses',master('addresses',{addressable_type:'Customer',addressable_id:customer.id,address_detail:'Synthetic street',country_id:'pt'}))).data;
 const product=(await commercial(a,'/api/products',master('products',{type:'Product',item_code:'P1',item_description:'Synthetic product',sales_price:10,tax_code:'NOR'}))).data;
 const service=(await commercial(a,'/api/services',master('services',{type:'Service',item_code:'S1',item_description:'Synthetic service',sales_price:10,tax_code:'NOR'}))).data;
 const other=(await commercial(b,'/api/customers',master('customers',{tax_registration_number:'000000001',business_name:'Synthetic B'}))).data;
 const ref=randomUUID();
 const invoice=await commercial(a,invoices,invoicePayload(customer.id,ref));
 const draft=await commercial(a,invoices,{...invoicePayload(customer.id,randomUUID()),finalize:0});
 const receipt=await commercial(a,receipts,receiptPayload(customer.id,invoice.id,10));
 const invoiceB=await commercial(b,invoices,invoicePayload(other.id,randomUUID()));
 assert.equal(invoice.document_no,'FT SYN/1');assert.equal(invoiceB.document_no,'FT SYN/1');
 assert.equal(receipt.document_no,'RC SYN/1');assert.equal(draft.document_no,null);
 const partiallyPaid=await commercial(a,invoices+'/'+invoice.id);
 assert.equal(partiallyPaid.pending_total,14.6);
 // Control path (Management API Explorer, client associated only for the request): a synthetic
 // external document in the persisted Default Host. It takes the account's next number, is saved
 // and restored like any other document, and leaves the consumer's OAuth session working.
 const controlClient=randomUUID(),controlRef='CTRL:'+randomUUID();
 const hostPath='/virtual-hosts/default';
 assert.equal((await call(management,hostPath+'/clients',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:controlClient})})).status,204);
 const explored=await json(management,hostPath+'/explore',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:controlClient,operationId:'createSyntheticSalesDocument',params:{account:'company-a'},body:{document_type:'FT',date:'2026-01-01',vat_included_prices:false,external_reference:controlRef,customer_tax_registration_number:'000000001',customer_business_name:'Synthetic A',lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:1,unit_price:10,tax_code:'NOR',tax_percentage:23}]}})});
 assert.equal(explored.status,200,explored.bodyText);
 const synthetic=JSON.parse(explored.bodyText);
 assert.equal(synthetic.document_no,'FT SYN/2');assert.equal(synthetic.customer_id,customer.id,'existing customer resolved by NIF');
 assert.equal((await call(management,hostPath+'/clients/'+controlClient,{method:'DELETE'})).status,204);
 assert.equal((await request(a,invoices+'/'+invoice.id)).status,200,'consumer session unaffected');
 const printLink=await commercial(a,'/api/url_for_print/'+invoice.id+'?'+new URLSearchParams({'filter[type]':'Document','filter[copies]':'1'}));
 const printPath=new URL(printLink.data.attributes.url).pathname;
 assert.equal((await call(api,printPath)).status,200);

 const host=await json(management,'/virtual-hosts',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'isolated',ttlSeconds:120})},201);
 const client=randomUUID();
 assert.equal((await call(management,'/virtual-hosts/'+host.id+'/clients',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({clientId:client})})).status,204);
 const isolated=await login('a',client);
 await commercial(isolated,'/api/customers',master('customers',{tax_registration_number:'000000099',business_name:'Isolated'}),client);
 assert.equal((await status()).dirty,true);
 await save();const saved=await latest();
 assert.deepEqual(Object.keys(saved.collections).sort((a,b)=>a.localeCompare(b,'en')),['addresses','customers','invoices','products','receipts','sequences','services']);
 assert.equal(saved.collections.customers.length,2);
 assert.equal((await status()).dirty,false);
 assert.equal((await call(management,'/virtual-hosts/default/reset',{method:'POST'})).status,409);
 assert.equal((await call(management,'/virtual-hosts/default/database',{method:'POST'})).status,409);

 // Simulate an interrupted write before publication, then restart the same container.
 docker('exec',name,'node','-e',"require('node:fs').writeFileSync('/state/.tmp-interrupted','{')");
 await commercial(a,'/api/customers',master('customers',{tax_registration_number:'000000002',business_name:'Not saved'}));
 docker('restart',name);api=port(8080);management=port(3000);await ready();
 await recovered(saved);
 assert.equal((await request(a,invoices+'/'+invoice.id)).status,401);
 assert.equal((await call(api,printPath)).status,404);
 assert.equal((await call(api,'/api/customers',{headers:{'virtual-client':client}})).status,409);
 const a2=await login('a'),b2=await login('b');
 assert.deepEqual(await commercial(a2,invoices+'/'+invoice.id),partiallyPaid);
 assert.deepEqual(await commercial(a2,receipts+'/'+receipt.id),receipt);
 assert.deepEqual(await commercial(a2,invoices+'/'+draft.id),draft);
 assert.deepEqual(await commercial(a2,invoices+'/'+synthetic.id),synthetic,'synthetic document restored');
 const found=await commercial(a2,invoices+'?'+new URLSearchParams({'filter[external_reference]':ref}));
 assert.equal(found.data.length,1);assert.equal(found.data[0].id,invoice.id);
 assert.equal((await commercial(a2,'/api/customers/'+customer.id)).data.relationships.main_address.data.id,address.id);
 assert.deepEqual((await commercial(a2,'/api/products/'+product.id)).data,product);
 assert.deepEqual((await commercial(a2,'/api/services/'+service.id)).data,service);
 assert.equal((await request(b2,invoices+'/'+invoice.id)).status,404);
 assert.deepEqual(await commercial(b2,invoices+'/'+invoiceB.id),invoiceB);
 const next=await commercial(a2,invoices,invoicePayload(customer.id,randomUUID()));
 assert.equal(next.document_no,'FT SYN/3');assert.notEqual(next.id,invoice.id);
 assert.notEqual(next.lines[0].id,invoice.lines[0].id);
 const nextReceipt=await commercial(a2,receipts,receiptPayload(customer.id,invoice.id,14.6));
 assert.equal(nextReceipt.document_no,'RC SYN/2');assert.notEqual(nextReceipt.id,receipt.id);
 assert.equal((await commercial(a2,invoices+'/'+invoice.id)).pending_total,0);
 const nextB=await commercial(b2,invoices,invoicePayload(other.id,randomUUID()));
 assert.equal(nextB.document_no,'FT SYN/2');
 await save();const saved2=await latest();assert.equal(saved2.stateId,saved.stateId);
 assert.ok(saved2.revision>saved.revision);

 // Recreate the container using the same volume, with automatic saving enabled.
 remove();start('auto','false');await ready();await recovered(saved2);
 const a3=await login('a');
 const autoInvoice=await commercial(a3,invoices,invoicePayload(customer.id,randomUUID()));
 assert.equal(autoInvoice.document_no,'FT SYN/4');
 const automatic=await eventually(async()=>{
  const d=await latest();return d.collections.invoices.some(x=>x.id===autoInvoice.id)?d:false;
 },'auto save');
 assert.equal((await list()).length,3);
 await delay(2300);
 assert.equal((await latest()).revision,automatic.revision,'clean state must not create another dump');
 assert.equal((await status()).dirty,false);
 // Corrupt the latest *published* dump with an unsupported format. Older valid dumps must not be used silently.
 const latestId=(await list())[0];
 assert.match(latestId,/^dump-\d{16}\.json$/);
 docker('exec',name,'node','-e',"const fs=require('node:fs');const p='/state/'+process.argv[1];const d=JSON.parse(fs.readFileSync(p,'utf8'));d.formatVersion=999;fs.writeFileSync(p,JSON.stringify(d))",latestId);
 docker('restart',name);api=port(8080);management=port(3000);await ready('FAILED');
 assert.equal((await call(api,invoices)).status,503);
 assert.equal((await call(management,'/persistence/save',{method:'POST'})).status,503);
 assert.equal((await list())[0],latestId);
 console.log('PASS: manual and automatic dumps, restart and recreation, identity and fiscal continuity, tenant/host isolation, retention, interrupted temporary file, missing/incompatible state, and readiness.');
}finally{
 try{console.log(docker('logs','--tail','30',name))}catch{/* container may already be absent */}
 remove();
 try{docker('volume','rm',volume)}catch{/* report original test failure */}
}
