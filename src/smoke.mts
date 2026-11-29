import type {Handler} from '@virtual-api/arena-sdk';

const smoke:Handler=({request,database,logger})=>{
 const body=request.body;
 if(!body||typeof body!=='object'||Array.isArray(body)||typeof body.marker!=='string')return {status:400};
 const item=database.collection('markers').insert({marker:body.marker});
 logger('SYNTHETIC_MARKER_CREATED');
 return {status:201,body:item};
};
export default smoke;
