import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {VirtualApiClient} from '@virtual-api/client-sdk';
const sdk=new VirtualApiClient(process.env.MANAGEMENT_URL??'http://127.0.0.1:3000');
const api=process.env.SIMULATION_URL??'http://127.0.0.1:8080';
const invoices='/api/v1/commercial_sales_documents',receipts='/api/v1/commercial_sales_receipts';
// Receipts are listed on the JSON:API collection (the v1 resource has no listing with parameters).
const receiptList='/api/commercial_sales_receipts';
test('MVP3: fiscal lifecycle, rejected allocations, queries, PDF and isolation',{timeout:45000},async()=>{
 const host=await sdk.createHost({name:'fiscal-'+randomUUID(),ttlSeconds:120}),client=randomUUID();
 try{
  await sdk.associate(host.id,client);
  const call=(path,opts={})=>fetch(api+path,{...opts,redirect:'manual',headers:{'virtual-client':client,...opts.headers},signal:AbortSignal.timeout(10000)});
  async function login(a){
   const q=new URLSearchParams({client_id:'synthetic-'+a,redirect_uri:'http://example.invalid/callback',response_type:'code',scope:'commercial'});
   const r=await call('/oauth/auth?'+q);assert.equal(r.status,302);
   const code=new URL(r.headers.get('location')).searchParams.get('code');
   const t=await call('/oauth/token',{method:'POST',headers:{authorization:'Basic '+Buffer.from('synthetic-'+a+':synthetic-secret-'+a).toString('base64'),'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'authorization_code',code,scope:'commercial'})});
   assert.equal(t.status,200);return (await t.json()).access_token;
  }
  const a=await login('a'),b=await login('b');
  const req=(token,path,body)=>call(path,{method:body?'POST':'GET',headers:{authorization:'Bearer '+token,'content-type':'application/vnd.api+json'},...(body?{body:JSON.stringify(body)}:{})});
  const ok=async(path,body,token=a)=>{const r=await req(token,path,body);assert.equal(r.status,200,path+' '+r.status);return r.json()};
  const c=(await ok('/api/customers',{data:{type:'customers',attributes:{tax_registration_number:'000000001',business_name:'Synthetic'}}})).data.id;
  const payload={document_type:'FT',date:'2026-01-01',customer_id:c,currency_iso_code:'EUR',vat_included_prices:false,external_reference:'synthetic-ref',lines:[{item_type:'Service',item_code:'S1',description:'Synthetic',quantity:2,unit_price:10,tax_code:'NOR',tax_percentage:23}]};
  const first=await ok(invoices,payload),second=await ok(invoices,{...payload,finalize:1,external_reference:'second'}),draft=await ok(invoices,{...payload,finalize:0});
  assert.equal(first.gross_total,24.6);assert.equal(first.net_total,20);assert.equal(first.tax_payable,4.6);assert.equal(first.pending_total,24.6);assert.equal(first.status,1);assert.ok(first.document_no);assert.equal(second.status,1);assert.equal(draft.status,0);assert.equal(draft.document_no,null);
  const inc=await ok(invoices,{...payload,vat_included_prices:true,lines:[{...payload.lines[0],quantity:1,unit_price:12.3}]});assert.equal(inc.net_total,10);assert.equal(inc.gross_total,12.3);
  const fr=await ok(invoices,{...payload,document_type:'FR'});assert.equal(fr.pending_total,0);assert.equal(fr.status,3);
  // 0.2.5 (production 2026-12-27): the FR has its own non-standalone receipt, named by receipts_ids.
  assert.equal(fr.receipts_ids.length,1);const frReceipt=await ok(receipts+'/'+fr.receipts_ids[0]);assert.equal(frReceipt.standalone,false);assert.equal(frReceipt.lines[0].receivable_id,fr.id);
  assert.equal((await req(b,invoices+'/'+first.id)).status,404);assert.deepEqual((await ok(invoices,undefined,b)).data,[]);
  assert.ok((await ok(invoices+'?filter%5Bexternal_reference%5D=synthetic-ref')).data.some(x=>x.id===first.id));
  const q=new URLSearchParams({'filter[customer_tax_registration_number]':'000000001',filter:"\"documents.date>'2025-12-31' AND documents.date<'2026-01-02'\"",'page[size]':'1'});
  const page=await ok(invoices+'?'+q);assert.equal(page.data.length,1);assert.ok(page.links.next);assert.equal((await ok(page.links.next)).data.length,1);
  assert.equal((await req(a,invoices+'?filter=unsupported')).status,400);
  assert.equal((await req(a,invoices+'?'+new URLSearchParams({filter:' '.repeat(2049)}))).status,400);
  assert.ok((await ok(invoices+'?'+new URLSearchParams({filter:"\"documents.date>'2025-12-31'   aNd   documents.date<'2026-01-02'\""}))).data.length>0);
  // Production (2026-12-27): the expression is applied only between double quotes; bare, 400 JA011.
  const unquoted=await req(a,invoices+'?'+new URLSearchParams({filter:"documents.date>'2025-12-31'"}));
  assert.equal(unquoted.status,400);assert.equal((await unquoted.json()).errors[0].code,'JA011');
  const searchDate=(path,filter)=>ok(path+'?'+new URLSearchParams({filter:'"'+filter+'"'}));
  assert.ok((await searchDate(invoices,"documents.customer_tax_registration_number='000000001' AND documents.document_no='"+first.document_no+"'")).data.every(x=>x.id===first.id));
  assert.ok((await searchDate(invoices,"documents.date BETWEEN '2026-01-01' AND '2026-01-01' AND documents.document_no IN ('"+first.document_no+"','"+second.document_no+"')")).data.length===2);
  assert.deepEqual((await searchDate(invoices,"documents.external_reference='it''s absent'")).data,[]);
  const day=first.created_at.slice(0,10);
  assert.ok((await searchDate(invoices,"documents.created_at::date='"+day+"'::date")).data.some(x=>x.id===first.id));
  assert.equal((await searchDate(invoices,"documents.created_at::date>'"+day+"'")).data.length,0);
  assert.ok((await searchDate(invoices,"documents.date::date>'2025-12-31' AND documents.date::date<'2026-01-02'")).data.some(x=>x.id===first.id));
  for(const filter of ["documents.created_at::text='2026-01-01'","documents.date::date='2026-02-30'","documents.date::date='2026-01-01' OR 1=1"]){
   assert.equal((await req(a,invoices+'?'+new URLSearchParams({filter:'"'+filter+'"'}))).status,400);
  }
  for(const p of ['/api/commercial_sales_documents/'+first.id+'/lines','/api/commercial_sales_document_lines?filter%5Bdocument_id%5D='+first.id])assert.equal((await ok(p)).data[0].document_id,first.id);
  const line=(id,value)=>({receivable_type:'Document',receivable_id:id,received_value:value});
  const receipt=lines=>({date:'2026-01-02',customer_id:c,payment_mechanism:'TR',lines});
  for(const lines of [[line(first.id,25)],[line(draft.id,1)],[line(first.id,15),line(first.id,15)],[line(first.id,1),line('missing',1)]]){
   assert.equal((await req(a,receipts,receipt(lines))).status,422);
   assert.equal((await ok(invoices+'/'+first.id)).pending_total,24.6);
  }
  assert.deepEqual((await ok(receipts)).data.map(x=>x.id),[fr.receipts_ids[0]]);
  const r1=await ok(receipts,receipt([line(first.id,10),line(second.id,5)]));assert.equal(r1.gross_total,15);
  assert.ok((await searchDate(receiptList,"receipts.created_at::date='"+r1.created_at.slice(0,10)+"'")).data.some(x=>x.id===r1.id));
  assert.equal((await ok(invoices+'/'+first.id)).pending_total,14.6);assert.equal((await ok(invoices+'/'+second.id)).pending_total,19.6);
  await ok(receipts,receipt([line(first.id,14.6)]));assert.equal((await ok(invoices+'/'+first.id)).pending_total,0);
  // Production (2026-12-27): a settled FT is status 3; receipts carry no status.
  assert.equal((await ok(invoices+'/'+first.id)).status,3);assert.equal((await ok(receipts+'/'+r1.id)).status,undefined);
  assert.equal((await req(a,receipts,receipt([line(first.id,0.01)]))).status,422);
  // Production (2026-12-27): the receipt collection refuses filter[customer_id]; the quoted expression filters.
  assert.equal((await req(a,receiptList+'?filter%5Bcustomer_id%5D='+c)).status,400);
  assert.equal((await searchDate(receiptList,"receipts.customer_id='"+c+"'")).data.length,3);assert.equal((await ok(receipts+'/'+r1.id)).gross_total,15);
  assert.equal((await req(b,receipts+'/'+r1.id)).status,404);
  // Fixed instants reproduce the independent consumer's TZ-01/TZ-02.
  for(const [collection,path,id,prefix,readPath] of [['invoices',invoices,first.id,'documents',invoices],['receipts',receiptList,r1.id,'receipts',receipts]]){
   for(const [day,stamp,wire] of [['2026-07-15','2026-07-15T10:30:00Z','2026-07-15 11:30:00'],['2026-01-15','2026-01-15T11:30:00Z','2026-01-15 11:30:00']]){
    await sdk.update(host.id,collection,{id},{created_at:stamp,updated_at:stamp});
    const result=await searchDate(path,prefix+".updated_at>'"+day+" 10:59:59'");
    assert.ok(result.data.some(x=>x.id===id));
    const read=await ok(readPath+'/'+id);assert.equal(read.created_at,wire);assert.equal(read.updated_at,wire);
    assert.ok(result.data.some(x=>x.id===id&&(x.attributes??x).updated_at===wire));
   }
   await sdk.update(host.id,collection,{id},{created_at:'2026-07-15T23:30:00Z',updated_at:'2026-07-15T23:30:00Z'});
   assert.ok((await searchDate(path,prefix+".created_at::date='2026-07-16'::date")).data.some(x=>x.id===id));
   assert.ok(!(await searchDate(path,prefix+".created_at::date='2026-07-15'")).data.some(x=>x.id===id));
   assert.ok((await searchDate(path,prefix+".updated_at>'2026-07-15T23:00:00Z'")).data.some(x=>x.id===id));
   assert.ok(!(await searchDate(path,prefix+".updated_at>'2026-07-16T00:00:00Z'")).data.some(x=>x.id===id));
   assert.equal((await ok(readPath+'/'+id)).date,collection==='invoices'?'2026-01-01':'2026-01-02');
  }
  for(const [id,type] of [[first.id,'Document'],[r1.id,'Receipt']]){
   const link=await ok('/api/url_for_print/'+id+'?filter%5Btype%5D='+type+'&filter%5Bcopies%5D=1');
   const url=new URL(link.data.attributes.url);assert.equal(url.origin,new URL(api).origin);
   const response=await call(url.pathname);assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/^application\/pdf/);
   const text=Buffer.from(await response.arrayBuffer()).toString('ascii');assert.ok(text.startsWith('%PDF-1.4'));assert.ok(text.includes('NOT A FISCAL DOCUMENT'));assert.ok(text.endsWith('%%EOF\n'));
   const foreign=await fetch(api+url.pathname);assert.equal(foreign.status,404);
  }
 }finally{await sdk.removeHost(host.id)}
});
