import type {Handler,HandlerResponse,JsonObject} from '@virtual-api/arena-sdk';
const reject=(error:string,status=400):HandlerResponse=>({status,body:{error}});
const oauth:Handler=({request,database,operationId})=>{
 const accounts=database.collection('accounts'),codes=database.collection('codes'),sessions=database.collection('sessions');
 if(operationId==='authorize'){
  const {client_id,redirect_uri,response_type,scope}=request.query;
  const account=typeof client_id==='string'?accounts.findOne({client_id}):null;
  if(!account||redirect_uri!==account.redirect_uri||response_type!=='code'||scope!=='commercial')return reject('invalid_request');
  const code=crypto.randomUUID();
  codes.insert({code,account:account.id,expires_at:Date.now()+120000});
  const target=new URL(String(redirect_uri));target.searchParams.set('code',code);
  if(typeof request.query.state==='string')target.searchParams.set('state',request.query.state);
  return {status:302,headers:{Location:target.toString()}};
 }
 const auth=request.headers.authorization;
 let credentials:string;try{if(typeof auth!=='string'||!auth.startsWith('Basic '))return reject('invalid_client',401);credentials=atob(auth.slice(6))}catch{return reject('invalid_client',401)}
 const separator=credentials.indexOf(':');
 if(separator<1)return reject('invalid_client',401);
 const account=accounts.findOne({client_id:credentials.slice(0,separator),client_secret:credentials.slice(separator+1)});
 if(!account)return reject('invalid_client',401);
 const body=request.body as JsonObject;
 if(body.scope!=='commercial')return reject('invalid_scope');
 if(body.grant_type==='authorization_code'){
  const code=codes.findOne({code:body.code,account:account.id});
  if(!code||Number(code.expires_at)<=Date.now())return reject('invalid_grant');
  codes.delete({code:body.code,account:account.id});
 }else if(body.grant_type==='refresh_token'){
  const session=sessions.findOne({refresh_token:body.refresh_token,account:account.id});
  if(!session||Number(session.refresh_expires_at)<=Date.now())return reject('invalid_grant');
  sessions.delete({refresh_token:body.refresh_token,account:account.id});
 }else return reject('unsupported_grant_type');
 const access_token=crypto.randomUUID(),refresh_token=crypto.randomUUID(),expires_in=3600;
 sessions.insert({account:account.id,access_token,refresh_token,expires_at:Date.now()+expires_in*1000,refresh_expires_at:Date.now()+86400000});
 return {status:200,body:{access_token,refresh_token,expires_in,token_type:'Bearer'}};
};
export default oauth;
