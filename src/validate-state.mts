import {documentNumber,SERIES} from './sequences.mjs';
type Row=Record<string,any>;
type Collections=Record<string,Row[]>;
const requireState=(condition:unknown,message:string)=>{if(!condition)throw Error('Invalid Arena state: '+message)};
const key=(...parts:unknown[])=>JSON.stringify(parts);
export default function validateState(c:Collections):void{
 const rows=(name:string)=>c[name]??[];
 const index=(name:string,keys:(r:Row)=>unknown[])=>{
  const m=new Map<string,Row>();for(const r of rows(name)){const parts=keys(r);requireState(parts.every(v=>typeof v==='string'&&v.length>0),name+' missing identity');const k=key(...parts);requireState(!m.has(k),name+' duplicate identity');m.set(k,r)}return m;
 };
 const accounts=index('accounts',r=>[r.id]);index('accounts',r=>[r.client_id]);
 const countries=index('countries',r=>[r.id]);
 for(const name of ['customers','addresses','products','services','invoices','receipts','sequences'])for(const r of rows(name))requireState(accounts.has(key(r.account)),name+' unknown account');
 const customers=index('customers',r=>[r.account,r.id]),addresses=index('addresses',r=>[r.account,r.id]),invoices=index('invoices',r=>[r.account,r.id]);
 index('products',r=>[r.account,r.id]);index('services',r=>[r.account,r.id]);index('receipts',r=>[r.account,r.id]);
 index('customers',r=>[r.account,r.attributes?.tax_registration_number]);index('products',r=>[r.account,r.attributes?.item_code]);index('services',r=>[r.account,r.attributes?.item_code]);
 for(const a of addresses.values()){
  requireState(customers.has(key(a.account,a.attributes?.addressable_id)),'address without customer');
  if(a.attributes?.country_id!=null)requireState(countries.has(key(a.attributes.country_id)),'address without country');
 }
 for(const customer of customers.values()){
  const id=customer.relationships?.main_address?.data?.id;if(id!=null){const address=addresses.get(key(customer.account,id));requireState(address?.attributes?.addressable_id===customer.id,'invalid main address');}
 }
 const sequences=index('sequences',r=>[r.account,r.document_type,r.series]);const numbers=new Set<string>(),lineIds=new Set<string>(),documentIds=new Set<string>();
 for(const s of sequences.values())requireState(s.series===SERIES&&Number.isSafeInteger(s.last_number)&&s.last_number>=0,'invalid sequence');
 const checkNumber=(r:Row,kind:string)=>{
  const number=documentNumber(r.document_no,kind);requireState(number>0,'invalid document number');
  const nkey=key(r.account,kind,SERIES,number);requireState(!numbers.has(nkey),'duplicate document number');numbers.add(nkey);
  const seq=sequences.get(key(r.account,kind,SERIES));requireState(seq&&seq.last_number>=number,'missing or regressed sequence');
 };
 const checkIdentity=(r:Row)=>{const k=key(r.account,r.id);requireState(!documentIds.has(k),'duplicate fiscal identity');documentIds.add(k)};
 const remaining=new Map<string,number>(),allocated=new Map<string,number>();
 const cents=(v:unknown)=>{requireState(typeof v==='number'&&Number.isFinite(v),'invalid amount');const n=Math.round(Number(v)*100);requireState(Number.isSafeInteger(n)&&Math.abs(Number(v)*100-n)<0.000001,'invalid cents');return n};
 for(const invoice of invoices.values()){
  checkIdentity(invoice);
  if(invoice.customer_id!=null)requireState(customers.has(key(invoice.account,invoice.customer_id)),'invoice without customer');
  requireState(invoice.status===0||invoice.status===1,'invalid invoice status');
  if(invoice.status===1)checkNumber(invoice,invoice.document_type);else requireState(invoice.document_no==null,'draft has number');
  requireState(Array.isArray(invoice.lines)&&invoice.lines.length>0,'missing invoice lines');
  for(const line of invoice.lines){const k=key(invoice.account,line.id);requireState(typeof line.id==='string'&&line.id&&line.document_id===invoice.id&&!lineIds.has(k),'invalid invoice line identity');lineIds.add(k)}
  requireState(Number.isSafeInteger(invoice.remaining_cents)&&invoice.remaining_cents>=0&&cents(invoice.pending_total)===invoice.remaining_cents,'invalid invoice balance');
  const total=cents(invoice.gross_total);requireState(total>=invoice.remaining_cents,'balance exceeds total');
  remaining.set(key(invoice.account,invoice.id),invoice.document_type==='FR'?0:total);
 }
 for(const receipt of rows('receipts')){
  checkIdentity(receipt);checkNumber(receipt,'RC');requireState(receipt.status===1&&receipt.deleted===false,'invalid receipt status');
  requireState(customers.has(key(receipt.account,receipt.customer_id)),'receipt without customer');
  requireState(Array.isArray(receipt.lines)&&receipt.lines.length>0,'missing receipt lines');let sum=0;
  for(const line of receipt.lines){const k=key(receipt.account,String(line.receivable_id)),invoice=invoices.get(k);requireState(invoice&&invoice.status===1&&invoice.customer_id===String(receipt.customer_id),'invalid receipt allocation');const value=cents(Number(line.received_value));requireState(value>0,'invalid allocated amount');sum+=value;allocated.set(k,(allocated.get(k)??0)+value)}
  requireState(sum===cents(receipt.gross_total)&&sum===cents(receipt.net_total),'receipt totals mismatch');
 }
 for(const [k,invoice] of invoices)requireState(remaining.get(k)!-(allocated.get(k)??0)===invoice.remaining_cents,'invoice and receipts do not reconcile');
}
