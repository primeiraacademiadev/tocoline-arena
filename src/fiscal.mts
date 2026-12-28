import type {Handler,HandlerContext,HandlerResponse,Json,JsonObject} from '@virtual-api/arena-sdk';
import {authenticate,unauthorized} from './master.mjs';
import {nextNumber} from './sequences.mjs';
import {validDay,localStamp,parseInstant,temporalValue} from './temporal.mjs';
const obj=(v:Json|undefined):JsonObject=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v:{};
const arr=(v:Json|undefined):JsonObject[]=>Array.isArray(v)?v.map(obj):[];
const str=(v:Json|undefined)=>typeof v==='string'||typeof v==='number'?String(v):'';
const cents=(v:number)=>Math.round((v+Number.EPSILON)*100);
const amount=(v:Json|undefined)=>Number(v);
const err=(status:number,code:string):HandlerResponse=>({status,body:{errors:[{code,status:String(status)}]}});
const now=()=>new Date().toISOString();
const dateOk=(v:Json|undefined)=>typeof v==='string'&&validDay(v);
const publicRow=(row:JsonObject):JsonObject=>{
 const result:JsonObject=Object.fromEntries(Object.entries(row).filter(([k])=>k!=='account'&&k!=='remaining_cents'));
 for(const field of ['created_at','updated_at']){
  if(typeof result[field]!=='string')continue;
  const ms=parseInstant(result[field]);
  if(Number.isFinite(ms))result[field]=localStamp(ms);
 }
 return result;
};
const withoutLines=(row:JsonObject):JsonObject=>Object.fromEntries(Object.entries(row).filter(([k])=>k!=='lines'));
// Production (2026-12-27, Bruno 08/R1-R8, D3, D4): the JSON:API collections answer {data:[...]} with
// no links and no meta, each item a resource {type,id,attributes,relationships}; the customer is a
// relationship, not an attribute, and so is the currency (relationships.currency {type:'currencies',id}).
// Only these two relationships are modelled.
const resource=(type:string)=>(row:JsonObject):JsonObject=>{
 const {id,customer_id,currency_id,...attributes}=publicRow(row);
 const rel=(kind:string,v:Json|undefined)=>({data:v===null||v===undefined?null:{type:kind,id:str(v)}});
 return {type,id:str(id),attributes,relationships:{customer:rel('customers',customer_id),currency:rel('currencies',currency_id)}};
};
// envelope 'v1': {data, links.next} as before (v1 listings, unchanged). 'collection': JSON:API, no links.
function page(ctx:HandlerContext,rows:JsonObject[],envelope:'v1'|'collection'='v1',serialize:(row:JsonObject)=>JsonObject=publicRow):HandlerResponse{
 const q=ctx.request.query;
 const n=Number(q['page[number]']??1),size=Number(q['page[size]']??100);
 if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(size)||size<1||size>1000)return err(400,'INVALID_PAGE');
 const data=rows.slice((n-1)*size,n*size).map(serialize);
 // Past the last page the collection answers 200 with no items (an empty filtered result is 200 data:[], 08/R8).
 if(envelope==='collection')return {status:200,body:{data}};
 const next=new URLSearchParams();for(const [k,v] of Object.entries(q))if(typeof v==='string')next.set(k,v);
 next.set('page[number]',String(n+1));next.set('page[size]',String(size));
 return {status:200,body:{data,links:{next:n*size<rows.length?ctx.request.path+'?'+next.toString():null}}};
}
// The real provider's refusal of a filter it does not accept (PROD 2026-12-20 and 2026-12-27).
const ja011=(parameter:string):HandlerResponse=>({status:400,body:{errors:[{status:'400 Bad Request',code:'JA011',detail:'Erro de sistema JA011: pedido inválido. Por favor contacte o suporte técnico.',source:{parameter}}],jsonapi:{version:'1.0'}}});
// Production (2026-12-27): a finalized document is 1 while something is pending and 3 once settled
// (every valid FR, every paid FT). The stored status stays 0/1 (state contract, validate-state);
// the provider code is derived on the way out.
// Partial settlement keeps 1 (pending_total > 0): production never showed 1 with nothing pending nor
// 3 with something pending; a partially paid FT itself was not observed. Voiding is not simulated
// (no operation; validate-state admits only stored 0/1): production's 4 + voided_reason, the kept
// pending_total and the FR receipt turned deleted:true are documented gaps, not modelled.
// Production (2026-12-27, D4, 08/R1): every valid FR has a NON-standalone receipt of its own:
// a distinct record, numbered "RC FR2026/N" for "FR 2026/N" (same series and number), same date,
// customer and total, listed in the receipt collection with standalone:false and referenced by the
// FR's receipts_ids. (The receipts of voided FRs are deleted:true in production; no voiding here.)
// The Arena derives it from the stored FR on read: no record is written, so persisted state, dumps,
// stateId, the RC sequence and validate-state are unchanged, and FRs stored by 0.2.3/0.2.4 get it too.
const isInvoiceReceipt=(row:JsonObject)=>str(row.document_type)==='FR'&&row.status!==0&&str(row.document_no)!=='';
// A stable id for a derived record (deterministic hash, UUID version 8: never equal to a stored
// randomUUID, which is version 4). Same FR, same receipt id, across reads, restarts and restores; the
// seed names the account too, because two accounts may hold the same document id (validate-state keys).
export function derivedId(seed:string):string{
 // Four FNV-1a 32-bit lanes with distinct offsets (128 bits): fast, deterministic, no BigInt.
 const lanes=[0x811c9dc5,0x050c5d1f,0x1b873593,0x6a09e667];
 for(let i=0;i<seed.length;i++){const c=seed.charCodeAt(i);for(let l=0;l<4;l++)lanes[l]=Math.imul(lanes[l]^(c+l*0x9e),16777619)>>>0}
 const h=lanes.map(v=>v.toString(16).padStart(8,'0')).join('').split('');
 h[12]='8';h[16]=((parseInt(h[16],16)&3)|8).toString(16);
 const x=h.join('');return x.slice(0,8)+'-'+x.slice(8,12)+'-'+x.slice(12,16)+'-'+x.slice(16,20)+'-'+x.slice(20);
}
// Currency (production 2026-12-27, Bruno 08): documents carry currency_iso_code AND currency_id (v1) /
// relationships.currency (JSON:API); receipts carry ONLY currency_id (v1, a number) / the relationship
// -- never currency_iso_code. The id names a row of the documented reference resource /api/currencies
// (attributes iso_code, symbol), seeded from currencies.json. Stored rows keep their internal
// currency_iso_code (receipts: 'EUR' from 0.2.x); the id is resolved on read. A document stored without
// a code is in the synthetic company's base currency (production documents always carry one); a code
// the reference data does not know is presented with currency_id null (relationship data null).
const BASE_CURRENCY='EUR';
type CurrencyOf=(iso:string)=>Json;
function currencies(db:HandlerContext['database']):CurrencyOf{
 const byIso=new Map<string,string>();
 for(const c of db.collection('currencies').find())byIso.set(str(obj(c.attributes).iso_code).toUpperCase(),str(c.id));
 return iso=>{const id=byIso.get(iso.toUpperCase());return id===undefined?null:/^\d{1,15}$/.test(id)?Number(id):id};
}
const isoOf=(row:JsonObject)=>str(row.currency_iso_code)||BASE_CURRENCY;
const invoiceReceipt=(fr:JsonObject):JsonObject=>({
 id:derivedId('invoice-receipt:'+str(fr.account)+':'+str(fr.id)),account:fr.account,date:fr.date,customer_id:fr.customer_id,
 payment_mechanism:fr.payment_mechanism??null,document_no:'RC '+str(fr.document_no).replace(/\s+/g,''),
 gross_total:fr.gross_total,net_total:fr.gross_total,standalone:false,deleted:false,currency_iso_code:isoOf(fr),
 created_at:fr.created_at,updated_at:fr.updated_at,
 lines:[{receivable_type:'Document',receivable_id:fr.id,received_value:fr.gross_total}]
});
// Production (2026-12-27, D5a, 08/R1): receipts carry no status (a voided receipt is deleted:true),
// no currency_iso_code (only currency_id), and standalone:true for an RC.
const presentReceipt=(currency:CurrencyOf)=>(row:JsonObject):JsonObject=>({...Object.fromEntries(Object.entries(row).filter(([k])=>k!=='status'&&k!=='currency_iso_code')),standalone:row.standalone??true,currency_id:currency(isoOf(row))});
// Every receipt of the account as the provider shows it: the stored RCs and the FRs' own receipts.
const allReceipts=(stored:JsonObject[],invoices:JsonObject[],currency:CurrencyOf)=>[...stored,...invoices.filter(isInvoiceReceipt).map(invoiceReceipt)].map(presentReceipt(currency)).sort((x,y)=>str(x.created_at).localeCompare(str(y.created_at)));
// Presented document: status 3 once settled, receipts_ids = the receipts that settle it (null when
// none: open FT, D4), derived from the receipt lines; stored status stays 0/1.
function presenter(receipts:JsonObject[],currency:CurrencyOf):(row:JsonObject)=>JsonObject{
 const settled=new Map<string,string[]>();
 for(const r of receipts)for(const l of arr(r.lines)){
  if(l.receivable_type!==undefined&&l.receivable_type!=='Document')continue;
  const key=str(l.receivable_id);if(!settled.has(key))settled.set(key,[]);
  if(!settled.get(key)!.includes(str(r.id)))settled.get(key)!.push(str(r.id));
 }
 return row=>({...row,status:row.status===1&&Number(row.remaining_cents)===0?3:row.status,receipts_ids:settled.get(str(row.id))??null,currency_iso_code:isoOf(row),currency_id:currency(isoOf(row))});
}
// Fields an equality or IN condition may name (what consumers and the observed provider use).
const KEY_FIELDS=new Set(['id','document_no','document_type','customer_id','customer_tax_registration_number','external_reference','status','standalone','deleted']);
const TEMPORAL=new Set(['date','created_at','updated_at']);
type Condition={field:string;leftCast:boolean;op:string;values:string[];rightCast:boolean};
const LITERAL="'((?:[^']|'')*)'";
const CONDITION=new RegExp("^(?:(?:documents|receipts)\\.)?([a-z_]+)(::date)? *(?:BETWEEN *"+LITERAL+" *AND *"+LITERAL+"|IN *\\(([^)]*)\\)|(>=|<=|>|<|=) *(?:"+LITERAL+"(::date)?|(\\d+)))","i");
const unquote=(v:string)=>v.replace(/''/g,"'");
// Production (2026-12-27): the expression is applied only between double quotes, as the
// documentation writes it (filter="documents.pending_total>0"); without them: 400 JA011.
function parseFilter(filter:string):Condition[]|null{
 const quoted=/^"([\s\S]*)"$/.exec(filter.trim());if(!quoted)return null;
 let rest=quoted[1].trim();const out:Condition[]=[];
 while(rest){
  const m=CONDITION.exec(rest);if(!m)return null;
  const [whole,rawField,leftCast,low,high,list,op,value,rightCast,digits]=m,field=rawField.toLowerCase();
  if(low!==undefined)out.push({field,leftCast:Boolean(leftCast),op:'BETWEEN',values:[unquote(low),unquote(high)],rightCast:false});
  else if(list!==undefined){
   const values=[...list.matchAll(new RegExp(LITERAL,'g'))].map(x=>unquote(x[1]));
   if(!values.length||list.replace(new RegExp(LITERAL,'g'),'').replace(/[\s,]/g,''))return null;
   out.push({field,leftCast:Boolean(leftCast),op:'IN',values,rightCast:false});
  }else out.push({field,leftCast:Boolean(leftCast),op,values:[digits??unquote(value)],rightCast:Boolean(rightCast)});
  rest=rest.slice(whole.length).trim();if(!rest)break;
  const and=/^AND\s+/i.exec(rest);if(!and)return null;rest=rest.slice(and[0].length);
 }
 return out.length&&out.length<=8?out:null;
}
function search(ctx:HandlerContext,rows:JsonObject[],envelope:'v1'|'collection'='v1',serialize?:(row:JsonObject)=>JsonObject):HandlerResponse{
 for(const [k,v] of Object.entries(ctx.request.query)){
  const m=/^filter\[([^\]]+)\]$/.exec(k);
  if(m)rows=rows.filter(row=>str(row[m[1]])===v);
 }
 const filter=ctx.request.query.filter;
 if(filter!==undefined){
  if(typeof filter!=='string'||filter.length>2048)return ja011('filter');
  const conditions=parseFilter(filter);if(!conditions)return ja011('filter');
  for(const {field,leftCast,op,values,rightCast} of conditions){
   if(!TEMPORAL.has(field)){
    if(leftCast||rightCast||!KEY_FIELDS.has(field)||(op!=='='&&op!=='IN'))return ja011('filter');
    // Booleans (standalone, deleted) compare as 'true'/'false' (0.2.4 never matched them).
    rows=rows.filter(row=>values.includes(typeof row[field]==='boolean'?String(row[field]):str(row[field])));
    continue;
   }
   if((leftCast||rightCast||op==='BETWEEN')&&!values.every(dateOk))return ja011('filter');
   if(op==='IN')return ja011('filter');
   const calendar=leftCast||field==='date'||op==='BETWEEN';
   const limits=values.map(v=>calendar?temporalValue(v,true,true):parseInstant(v));
   if(!limits.every(Number.isFinite))return ja011('filter');
   rows=rows.filter(row=>{
    const t=temporalValue(str(row[field]),calendar,field==='date');
    if(!Number.isFinite(t))return false;
    const [limit,upper]=limits;
    switch(op){case 'BETWEEN':return t>=limit&&t<=upper;case '>':return t>limit;case '<':return t<limit;case '>=':return t>=limit;case '<=':return t<=limit;default:return t===limit}
   });
  }
 }
 return page(ctx,rows,envelope,serialize);
}
function pdf():string{
 const stream='BT /F1 24 Tf 50 750 Td (SYNTHETIC - NOT A FISCAL DOCUMENT) Tj ET\n';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R] /Count 1 >>','<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>','<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream'];
 let out='%PDF-1.4\n';const offsets=[0];objects.forEach((o,i)=>{offsets.push(out.length);out+=(i+1)+' 0 obj\n'+o+'\nendobj\n'});
 const xref=out.length;out+='xref\n0 '+offsets.length+'\n0000000000 65535 f \n';for(const offset of offsets.slice(1))out+=String(offset).padStart(10,'0')+' 00000 n \n';
 return btoa(out+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
}
const fiscal:Handler=(ctx):HandlerResponse=>{
 const {database:db,request:req,operationId:op}=ctx;
 const tickets=db.collection('print_tickets');
 if(op==='downloadPdf'){
  const ticket=tickets.findOne({token:req.params.token});
  if(!ticket||Number(ticket.expires_at)<=Date.now())return err(404,'PRINT_NOT_FOUND');
  return {status:200,headers:{'content-type':'application/pdf'},body:pdf()};
 }
 // Control path (simulator management, never the provider consumer): a synthetic sales document
 // created "by hand in the provider" for a test. It reaches the handler only with an associated
 // virtual client, which only the Management API can create (Explorer or explicit association);
 // Default Host consumers send no virtual-client, so for them it does not exist. No OAuth: the
 // account is named explicitly. Validation, numbering and persistence are those of createInvoice.
 const control=op==='createSyntheticSalesDocument';
 let account:string;
 if(control){
  if(!ctx.client.virtualClient)return err(403,'ARENA_CONTROL_PATH_ONLY');
  const target=db.collection('accounts').findOne({id:str(req.params.account)});
  if(!target)return err(404,'JA015');
  account=String(target.id);
 }else{
  const session=authenticate(ctx);if(!session)return unauthorized(ctx);
  account=String(session.account);
 }
 const scope={account},invoices=db.collection('invoices'),receipts=db.collection('receipts'),customers=db.collection('customers');
 const body=obj(req.body),id=req.params.id;
 // filter[document_no] on the v1 listing is applied: the real provider found "FT 2026/647" this way
 // (2026-12-27). Its empty answer for "FT 2026/920" on 2026-12-20 (V3) is not reproduced: unexplained.
 // The provider's view of the account: stored documents, stored RCs and the FRs' derived receipts.
 const view=()=>{const currency=currencies(db),docs=invoices.find(scope),all=allReceipts(receipts.find(scope),docs,currency);return {docs,all,present:presenter(all,currency),currency}};
 if(op==='listInvoice'){const v=view();return search(ctx,v.docs.map(v.present))}
 // Production (2026-12-20): the v1 receipt resource has no listing with parameters.
 if(op==='listReceipt'){
  if(Object.keys(req.query).some(k=>k==='filter'||k.startsWith('filter[')||k.startsWith('page[')))return {status:400,body:{errors:[{code:'JA011',status:'400',detail:'Erro de sistema JA011: pedido inválido. Por favor contacte o suporte técnico.'}]}};
  return search(ctx,view().all);
 }
 // JSON:API collections: the documented listings. Lines are their own resource, not embedded.
 if(op==='listInvoiceCollection'){const v=view();return search(ctx,v.docs.map(withoutLines).map(v.present),'collection',resource('commercial_sales_documents'))}
 if(op==='listReceiptCollection'){
  // Production (2026-12-27): the receipt collection refuses filter[customer_id] (400 JA011); the
  // customer is filtered with the quoted expression "receipts.customer_id=…".
  const customer=req.query['filter[customer_id]'];
  if(customer!==undefined)return ja011('filter[customer_id]='+str(customer as Json));
  return search(ctx,view().all.map(withoutLines),'collection',resource('commercial_sales_receipts'));
 }
 if(op==='getInvoice'){
  const row=invoices.findOne({...scope,id});return row?{status:200,body:publicRow(view().present(row))}:err(404,'JA015');
 }
 if(op==='getReceipt'){
  const row=view().all.find(r=>r.id===id);return row?{status:200,body:publicRow(row)}:err(404,'JA015');
 }
 if(op==='getInvoiceLines'||op==='listInvoiceLines'){
  const docId=op==='getInvoiceLines'?id:req.query['filter[document_id]'];
  const docs=invoices.find(scope).filter(r=>docId===undefined||r.id===docId);
  if(op==='getInvoiceLines'&&!docs.length)return err(404,'JA015');
  return page(ctx,docs.flatMap(r=>arr(r.lines)));
 }
 if(op==='createInvoice'||control){
  if(control){
   // Idempotent by the caller's external reference within the account: a retry after an
   // ambiguous answer returns the document already created, never a second one.
   const reference=str(body.external_reference);
   if(!reference.trim())return err(422,'EXTERNAL_REFERENCE_REQUIRED');
   const existing=invoices.find(scope).filter(r=>str(r.external_reference)===reference);
   if(existing.length>1)return err(409,'EXTERNAL_REFERENCE_AMBIGUOUS');
   if(existing.length===1)return {status:200,body:publicRow(view().present(existing[0]))};
  }
  if(!dateOk(body.date))return err(422,'INVALID_DATE');
  const customer=body.customer_id!==undefined?customers.findOne({...scope,id:str(body.customer_id)}):customers.find(scope).find(r=>str(obj(r.attributes).tax_registration_number)===str(body.customer_tax_registration_number));
  if(body.customer_id!==undefined&&!customer)return err(422,'INVALID_CUSTOMER');
  const attrs=obj(customer?.attributes);
  const nif=str(attrs.tax_registration_number??body.customer_tax_registration_number);
  if(!/^\d{9}$/.test(nif))return err(422,'INVALID_CUSTOMER');
  const name=body.customer_business_name;
  if(!customer&&(typeof name!=='string'||!name.trim()))return err(422,'INVALID_CUSTOMER');
  const invoiceId=crypto.randomUUID(),lines:JsonObject[]=[];let net=0,tax=0;
  const rates:Record<string,number>={NOR:23,INT:13,RED:6,ISE:0};
  for(const line of arr(body.lines)){
   const qty=amount(line.quantity),price=amount(line.unit_price),rate=amount(line.tax_percentage??rates[str(line.tax_code)]);
   if(!Number.isFinite(qty)||qty<=0||!Number.isFinite(price)||price<0||!Number.isFinite(rate)||rate<0||rate>100)return err(422,'INVALID_LINE');
   const gross=cents(qty*price),lineNet=body.vat_included_prices===true?Math.round(gross/(1+rate/100)):gross;
   const lineTax=body.vat_included_prices===true?gross-lineNet:Math.round(lineNet*rate/100);
   if(!Number.isSafeInteger(lineNet+lineTax+net+tax))return err(422,'INVALID_AMOUNT');
   net+=lineNet;tax+=lineTax;lines.push({...line,id:crypto.randomUUID(),document_id:invoiceId,net_amount:lineNet/100,tax_amount:lineTax/100,tax_percentage:rate});
  }
  if(!lines.length)return err(422,'INVALID_LINE');
  const finalized=body.finalize!==0,stamp=now(),kind=str(body.document_type);
  const number=finalized?nextNumber(db,account,kind):null;
  // Resolve inline details only after all request validation. Account-local NIF is the key.
  const resolved:JsonObject=customer??{id:crypto.randomUUID(),account,attributes:{tax_registration_number:nif,business_name:str(name)}};
  const remaining=kind==='FR'?0:net+tax;
  const row:JsonObject={...body,id:invoiceId,account,customer_id:resolved.id,customer_tax_registration_number:nif,customer_business_name:attrs.business_name??body.customer_business_name??null,status:finalized?1:0,document_no:finalized?kind+' SYN/'+number:null,created_at:stamp,updated_at:stamp,net_total:net/100,tax_payable:tax/100,gross_total:(net+tax)/100,pending_total:remaining/100,remaining_cents:remaining,lines};
  if(!customer)customers.insert(resolved);
  try{invoices.insert(row)}catch(e){
   // Best effort, as for receipt writes; sequence gaps remain permitted.
   if(!customer&&!invoices.findOne({...scope,id:invoiceId}))customers.delete({...scope,id:resolved.id});
   throw e;
  }
  return {status:200,body:publicRow(view().present(row))};
 }
 if(op==='createReceipt'){
  if(!dateOk(body.date)||!customers.findOne({...scope,id:str(body.customer_id)}))return err(422,'INVALID_RECEIPT');
  const allocations=new Map<string,number>();let total=0;
  for(const line of arr(body.lines)){
   const key=str(line.receivable_id),value=amount(line.received_value),v=cents(value);
   if(!Number.isFinite(value)||!Number.isSafeInteger(v)||v<=0||Math.abs(value*100-v)>0.000001)return err(422,'INVALID_AMOUNT');
   allocations.set(key,(allocations.get(key)??0)+v);total+=v;
  }
  if(!allocations.size||!Number.isSafeInteger(total))return err(422,'INVALID_AMOUNT');
  const updates:{id:string;remaining:number}[]=[],isos=new Set<string>();
  for(const [key,value] of allocations){
   const invoice=invoices.findOne({...scope,id:key});
   if(!invoice||invoice.status!==1||invoice.customer_id!==str(body.customer_id)||value>Number(invoice.remaining_cents))return err(422,'INVALID_ALLOCATION');
   updates.push({id:key,remaining:Number(invoice.remaining_cents)-value});
   isos.add(isoOf(invoice));
  }
  // A receipt is in the currency of the documents it settles (inferred: production showed EUR only);
  // documents in different currencies are not settled by one receipt.
  if(isos.size!==1)return err(422,'INVALID_ALLOCATION');
  const stamp=now(),row:JsonObject={...body,id:crypto.randomUUID(),account,document_no:'RC SYN/'+nextNumber(db,account,'RC'),status:1,created_at:stamp,updated_at:stamp,gross_total:total/100,net_total:total/100,deleted:false,currency_iso_code:[...isos][0]};
  // Validate every allocation before mutation. Roll back receipt and invoice changes on storage failure.
  const originals=updates.map(u=>invoices.findOne({...scope,id:u.id})!);
  try{
   receipts.insert(row);
   for(const u of updates)invoices.update({...scope,id:u.id},{remaining_cents:u.remaining,pending_total:u.remaining/100,updated_at:stamp});
  }catch(e){
   receipts.delete({...scope,id:row.id});
   for(const original of originals)invoices.update({...scope,id:original.id},original);
   throw e;
  }
  return {status:200,body:publicRow(presentReceipt(currencies(db))(row))};
 }
 if(op==='printLink'){
  const type=req.query['filter[type]'];
  if(type!=='Document'&&type!=='Receipt')return err(400,'INVALID_PRINT_TYPE');
  const row=type==='Receipt'?view().all.find(r=>r.id===id):invoices.findOne({...scope,id});
  if(!row)return err(404,'JA015');
  // Trusted synthetic configuration, never the caller-controlled Host header.
  const config=db.collection('print_config').findOne({id:'default'});
  let origin:URL;
  try{origin=new URL(str(config?.origin))}catch{return err(400,'INVALID_PRINT_ORIGIN')}
  const loopback=['127.0.0.1','localhost','[::1]'].includes(origin.hostname);
  if((origin.protocol!=='https:'&&!(loopback&&origin.protocol==='http:'))||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash)return err(400,'INVALID_PRINT_ORIGIN');
  const token=crypto.randomUUID();tickets.insert({token,account,expires_at:Date.now()+300000});
  return {status:200,body:{data:{id,type:'url_for_print',attributes:{url:new URL('/public-file/'+token,origin).href}}}};
 }
 return err(404,'JA015');
};
export default fiscal;
