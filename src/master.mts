import type {Handler,HandlerContext,HandlerResponse,Json,JsonObject} from '@virtual-api/arena-sdk';
const object=(v:Json|undefined):JsonObject=>v!==null&&typeof v==='object'&&!Array.isArray(v)?v:{};
const error=(status:number,code:string):HandlerResponse=>({status,body:{errors:[{code,status:String(status)}]}});
function resourceAttributes(kind:string,row:JsonObject):JsonObject{
 const attrs=object(row.attributes);
 if(kind!=='products'&&kind!=='services')return attrs;
 // Project the effective fiscal attributes without mutating persisted catalog rows.
 const code=attrs.applied_tax_code??attrs.tax_code??null;
 const reason=code==='ISE'?(attrs.applied_tax_exemption_reason_id??attrs.tax_exemption_reason_id??null):null;
 return {...attrs,applied_tax_code:code,applied_tax_exemption_reason_id:reason};
}
const resource=(kind:string,row:JsonObject):JsonObject=>({id:row.id,type:kind,attributes:resourceAttributes(kind,row),...(row.relationships?{relationships:row.relationships}:{})});
const scalar=(v:unknown)=>typeof v==='string'||typeof v==='number'?String(v):'';
export function authenticate(ctx:HandlerContext):JsonObject|null{
 const header=ctx.request.headers.authorization;
 if(typeof header!=='string'||!header.startsWith('Bearer '))return null;
 const session=ctx.database.collection('sessions').findOne({access_token:header.slice(7)});
 return session&&Number(session.expires_at)>Date.now()?session:null;
}
export function unauthorized(ctx:HandlerContext):HandlerResponse{
 if(!ctx.request.headers.authorization)return error(400,'BROKER_MISSING_AUTHORIZATION_HEADER');
 return {...error(401,'AUTH_INVALID_SESSION_ID'),headers:{'WWW-Authenticate':'Bearer'}};
}
const kinds:Record<string,string>={Customer:'customers',Address:'addresses',Product:'products',Service:'services',Country:'countries',TaxExemption:'tax_exemption_reasons',Currency:'currencies'};
// Currencies (documented GET /api/currencies and /api/currencies/{id}): reference data from the
// currencies.json fixture, shared by every account, never persisted; read-only like countries.
const master:Handler=(ctx):HandlerResponse=>{
 const session=authenticate(ctx);if(!session)return unauthorized(ctx);
 const {request,database,operationId}=ctx;
 const action=operationId.match(/^(list|create|get|update)(.+)$/);
 if(!action||!kinds[action[2]])return error(501,'NOT_IMPLEMENTED');
 const kind=kinds[action[2]],reference=kind==='countries'||kind==='tax_exemption_reasons'||kind==='currencies',account=String(session.account);
 const collection=database.collection(kind);
 const scope:JsonObject=reference?{}:{account};
 const rows=()=>collection.find(scope);
 const find=(id:string)=>collection.findOne({...scope,id});
 if(action[1]==='list'){
  const filtered=rows().filter(row=>Object.entries(request.query).every(([key,v])=>{
   const m=/^filter\[([^\]]+)\]$/.exec(key);return !m||scalar(object(row.attributes)[m[1]])===v;
  }));
  const page=Number(request.query['page[number]']??1),size=Number(request.query['page[size]']??100);
  if(!Number.isSafeInteger(page)||page<1||!Number.isSafeInteger(size)||size<1||size>1000)return error(400,'INVALID_PAGE');
  const data=filtered.slice((page-1)*size,page*size).map(row=>resource(kind,row));
  const next=new URLSearchParams();for(const [key,value] of Object.entries(request.query))if(typeof value==='string')next.set(key,value);
  next.set('page[number]',String(page+1));next.set('page[size]',String(size));
  return {status:200,body:{data,links:{next:page*size<filtered.length?request.path+'?'+next.toString():null}}};
 }
 if(action[1]==='get'){
  const row=find(request.params.id);return row?{status:200,body:{data:resource(kind,row)}}:error(404,'JA015');
 }
 const input=object(request.body).data;
 const entries=Array.isArray(input)?input:[input];
 if(entries.length!==1)return error(400,'INVALID_RESOURCE');
 const data=object(entries[0]),attrs=object(data.attributes);
 const id=scalar(request.params.id??data.id);
 const previous=action[1]==='update'?find(id):null;
 if(action[1]==='update'&&!previous)return error(404,'JA015');
 if(data.type!==kind)return error(400,'INVALID_RESOURCE');
 const merged={...object(previous?.attributes),...attrs};
 const unique=kind==='customers'?'tax_registration_number':kind==='products'||kind==='services'?'item_code':null;
 if(unique){
  const value=scalar(merged[unique]);if(!value)return error(400,kind==='customers'?'JA000':'INVALID_ITEM_CODE');
  if(kind==='customers'&&!/^\d{9}$/.test(value))return error(400,'JA000');
  if(rows().some(r=>r.id!==previous?.id&&scalar(object(r.attributes)[unique])===value))return error(403,'JA002');
 }
 if(kind==='addresses'&&!database.collection('customers').findOne({account,id:scalar(merged.addressable_id)}))return error(404,'JA015');
 const row:JsonObject={id:previous?.id??crypto.randomUUID(),account,attributes:merged};
 if(previous?.relationships)row.relationships=previous.relationships;
 if(data.relationships)row.relationships=data.relationships;
 if(previous)collection.update({account,id},row);else collection.insert(row);
 if(kind==='addresses'){
  const customer=database.collection('customers').findOne({account,id:scalar(merged.addressable_id)});
  if(customer)database.collection('customers').update({account,id:customer.id},{relationships:{...object(customer.relationships),main_address:{data:{type:'addresses',id:row.id}}}});
 }
 const result=resource(kind,row);
 return {status:200,body:{data:Array.isArray(input)?[result]:result}};
};
export default master;
