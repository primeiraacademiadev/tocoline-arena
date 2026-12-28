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
 '/api/countries':['get'], '/api/currencies':['get'], '/api/currencies/{id}':['get'], '/api/tax_exemption_reasons':['get'], '/api/tax_exemption_reasons/{id}':['get'],
 '/api/v1/commercial_sales_documents':['get','post'], '/api/v1/commercial_sales_documents/{id}':['get'],
 '/api/commercial_sales_documents/{id}/lines':['get'], '/api/commercial_sales_document_lines':['get'],
 '/api/v1/commercial_sales_receipts':['get','post'], '/api/v1/commercial_sales_receipts/{id}':['get'],
 '/api/commercial_sales_documents':['get'], '/api/commercial_sales_receipts':['get'],
 '/api/url_for_print/{id}':['get'], '/public-file/{token}':['get']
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
 assert.ok(spec.paths['/public-file/{token}'].get.responses['200'].content['application/pdf']);
 assert.ok(spec.paths['/api/customers'].post.responses['401'].headers['WWW-Authenticate']);
});

test('consumer fiscal request contract and nullable response fields',()=>{
 const schemas=spec.components.schemas;
 for(const [resource,fields] of [['InvoiceCreate',['document_type','date','lines']],['ReceiptCreate',['date','customer_id','payment_mechanism','lines']]]) {
  for(const field of fields)assert.ok(schemas[resource].required.includes(field));
  assert.equal(schemas[resource].properties.lines.minItems,1);
 }
 assert.ok(schemas.InvoiceCreate.properties.lines.items.properties.tax_country_region);
 assert.ok(schemas.InvoiceAttributes.properties.parent_documents_ids.nullable);
 assert.ok(spec.paths['/api/v1/commercial_sales_documents'].post.responses['422']);
});

test('runtime contract matches provider contract apart from the synthetic /__arena routes',()=>{
 const runtime=JSON.parse(readFileSync(new URL('../arena/openapi.yaml',import.meta.url),'utf8'));
 const synthetic=Object.keys(runtime.paths).filter(path=>path.startsWith('/__arena/')).sort();
 assert.deepEqual(synthetic,['/__arena/accounts/{account}/sales-documents','/__arena/smoke']);
 for(const path of synthetic)delete runtime.paths[path];
 assert.deepEqual(runtime,spec);
});
test('control route: no provider security, same document shape as createInvoice',()=>{
 const runtime=JSON.parse(readFileSync(new URL('../arena/openapi.yaml',import.meta.url),'utf8'));
 const control=runtime.paths['/__arena/accounts/{account}/sales-documents'].post;
 const provider=runtime.paths['/api/v1/commercial_sales_documents'].post;
 assert.equal(control.operationId,'createSyntheticSalesDocument');assert.deepEqual(control.security,[]);
 assert.ok(control.parameters.some(p=>p.name==='account'&&p.in==='path'&&p.required));
 assert.deepEqual(control.requestBody.content['application/json'],provider.requestBody.content['application/json']);
 assert.deepEqual(control.responses['200'],provider.responses['200']);
});
