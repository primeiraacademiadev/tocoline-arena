import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const spec=JSON.parse(readFileSync(new URL('../contracts/toconline.openapi.json',import.meta.url),'utf8'));
const expected={
 '/oauth/auth':['get'], '/oauth/token':['post'],
 '/api/customers':['get','post'], '/api/customers/{id}':['get','patch'],
 '/api/addresses':['post','patch'], '/api/addresses/{id}':['get'],
 '/api/products':['get','post','patch'], '/api/products/{id}':['get'],
 '/api/services':['get','post','patch'], '/api/services/{id}':['get'],
 '/api/countries':['get'], '/api/tax_exemption_reasons':['get'], '/api/tax_exemption_reasons/{id}':['get'],
 '/api/v1/commercial_sales_documents':['get','post'], '/api/v1/commercial_sales_documents/{id}':['get'],
 '/api/commercial_sales_documents/{id}/lines':['get'], '/api/commercial_sales_document_lines':['get'],
 '/api/v1/commercial_sales_receipts':['get','post'], '/api/v1/commercial_sales_receipts/{id}':['get'],
 '/api/url_for_print/{id}':['get'], '/synthetic-print/{id}':['get']
};
test('consumer route inventory and unique operation IDs',()=>{
 const ids=new Set();
 for(const [path,methods] of Object.entries(expected))for(const method of methods){
  const op=spec.paths[path]?.[method];assert.ok(op,method+' '+path);
  assert.ok(!ids.has(op.operationId));ids.add(op.operationId);
  assert.ok(['A','B','C'].includes(op['x-evidence']));
  for(const match of path.matchAll(/\{([^}]+)\}/g))assert.ok(op.parameters?.some(p=>p.name===match[1]&&p.in==='path'&&p.required));
 }
 assert.equal(ids.size,Object.values(spec.paths).reduce((n,p)=>n+Object.keys(p).length,0));
});
test('local references resolve',()=>{
 function walk(v){if(!v||typeof v!=='object')return;if(v.$ref){assert.ok(v.$ref.startsWith('#/'));assert.ok(v.$ref.slice(2).split('/').reduce((a,k)=>a?.[k],spec),v.$ref)}Object.values(v).forEach(walk)}
 walk(spec);
});
test('required transport variants represented',()=>{
 assert.ok(spec.paths['/oauth/token'].post.requestBody.content['application/x-www-form-urlencoded']);
 assert.ok(spec.paths['/oauth/auth'].get.responses['302'].headers.Location);
 assert.ok(spec.paths['/api/v1/commercial_sales_documents'].post.requestBody.content['application/vnd.api+json']);
 assert.ok(spec.paths['/synthetic-print/{id}'].get.responses['200'].content['application/pdf']);
 assert.ok(spec.paths['/api/customers'].post.responses['401'].headers['WWW-Authenticate']);
});
