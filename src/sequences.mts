import type {ArenaDatabase,JsonObject} from '@virtual-api/arena-sdk';
export const SERIES='SYN';
export function documentNumber(value:unknown,kind:string):number{
 if(typeof value!=='string'||!value.startsWith(kind+' '+SERIES+'/'))return 0;
 const suffix=value.slice((kind+' '+SERIES+'/').length);const n=Number(suffix);
 return /^\d+$/.test(suffix)&&Number.isSafeInteger(n)&&n>0?n:0;
}
// Allocations may leave gaps on rejected operations; numbers never go backwards within a scenario.
export function nextNumber(db:ArenaDatabase,account:string,kind:string):number{
 const sequences=db.collection('sequences'),key:JsonObject={account,document_type:kind,series:SERIES};
 const rows=sequences.find(key);if(rows.length>1)throw Error('Duplicate document sequence');
 const previous=rows[0];const stored=previous?.last_number??0;
 if(typeof stored!=='number'||!Number.isSafeInteger(stored)||stored<0)throw Error('Invalid document sequence');
 const documents=db.collection(kind==='RC'?'receipts':'invoices').find({account});
 const maximum=documents.reduce((n,r)=>Math.max(n,documentNumber(r.document_no,kind)),0);
 const next=Math.max(stored,maximum)+1;if(!Number.isSafeInteger(next))throw Error('Document sequence exhausted');
 if(previous)sequences.update(key,{last_number:next});else sequences.insert({...key,last_number:next});return next;
}
