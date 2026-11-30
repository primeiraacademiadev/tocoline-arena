import assert from 'node:assert/strict';
import {randomInt,randomUUID} from 'node:crypto';

const api='http://127.0.0.1:8080';
// This standalone example deliberately targets only a disposable local Arena.
const clientId='synthetic-a', secret='synthetic-secret-a';
const call=(path,opts={})=>fetch(new URL(path,api),{...opts,redirect:'manual',signal:AbortSignal.timeout(10000)});
const fixture=await fetch('http://127.0.0.1:3000/virtual-hosts/default/database/accounts/one?filter='+encodeURIComponent(JSON.stringify({client_id:clientId})),{signal:AbortSignal.timeout(10000)});
assert.equal(fixture.status,200);
const account=await fixture.json();
assert.ok(account?.redirect_uri);
const query=new URLSearchParams({client_id:clientId,redirect_uri:account.redirect_uri,response_type:'code',scope:'commercial'});
const auth=await call('/oauth/auth?'+query);
assert.equal(auth.status,302);
const code=new URL(auth.headers.get('location')).searchParams.get('code');
assert.ok(code);
async function token(fields){
 const r=await call('/oauth/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from(clientId+':'+secret).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,scope:'commercial'})});
 assert.equal(r.status,200);return r.json();
}
let tokens=await token({grant_type:'authorization_code',code});
async function commercial(path,body){
 const r=await call(path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+tokens.access_token,'content-type':'application/vnd.api+json'},...(body?{body:JSON.stringify(body)}:{})});
 assert.equal(r.status,200,path);return r.json();
}
const nif=String(randomInt(1,1000000000)).padStart(9,'0');
const customer=(await commercial('/api/customers',{data:{type:'customers',attributes:{tax_registration_number:nif,business_name:'Synthetic customer'}}})).data.id;
const invoices='/api/v1/commercial_sales_documents',receipts='/api/v1/commercial_sales_receipts',ref=randomUUID();
const invoice=await commercial(invoices,{document_type:'FT',date:'2026-01-01',finalize:1,customer_id:customer,currency_iso_code:'EUR',vat_included_prices:false,external_reference:ref,lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:2,unit_price:10,tax_code:'NOR',tax_percentage:23}]});
assert.equal(invoice.gross_total,24.6);
assert.equal(invoice.pending_total,24.6);
for(const amount of [10,14.6])await commercial(receipts,{date:'2026-01-02',customer_id:customer,payment_mechanism:'TR',lines:[{receivable_type:'Document',receivable_id:invoice.id,received_value:amount}]});
assert.equal((await commercial(invoices+'/'+invoice.id)).pending_total,0);
const found=await commercial(invoices+'?'+new URLSearchParams({'filter[external_reference]':ref}));
assert.ok(found.data.some(x=>x.id===invoice.id));
const link=await commercial('/api/url_for_print/'+invoice.id+'?'+new URLSearchParams({'filter[type]':'Document','filter[copies]':'1'}));
const url=new URL(link.data.attributes.url);
assert.equal(url.origin,new URL(api).origin);
const pdf=await call(url.pathname);
assert.equal(pdf.status,200);assert.match(pdf.headers.get('content-type'),/^application\/pdf/);
assert.ok(Buffer.from(await pdf.arrayBuffer()).toString('ascii').startsWith('%PDF-1.4'));
tokens=await token({grant_type:'refresh_token',refresh_token:tokens.refresh_token});
assert.equal((await commercial(invoices+'/'+invoice.id)).pending_total,0);
console.log('Synthetic invoice, two receipts, reconciliation, PDF and refresh: PASS');
