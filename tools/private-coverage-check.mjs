import assert from 'node:assert/strict';
import test from 'node:test';
import {rolldown} from 'rolldown';

const bundle=await rolldown({input:'src/private/catalogue.ts',plugins:[{
  name:'coverage-test-api',
  transform(code,id){if(id.endsWith('/private/catalogue.ts'))return code+'\nexport {PrivateApi};';},
}]});
const {output}=await bundle.generate({format:'esm'});
await bundle.close();
const {PrivateApi,PrivateCatalogue}=await import('data:text/javascript;base64,'+Buffer.from(output[0].code).toString('base64'));

async function catalogue(supported,response) {
  const calls=[];
  const sources=[7,83].map(sourceId=>({id:'s'+sourceId,sourceId,source:'Fixture '+sourceId,filename:'test.dsl',format:'dsl',count:1}));
  const api=await PrivateApi.connect(async(path,options)=>{
    if(path==='/api/sources')return Response.json(sources,{headers:supported?{'X-Slovar-Coverage':'1'}:{}});
    calls.push({path,options});
    return response();
  },()=>true);
  return {client:new PrivateCatalogue(api,2),calls};
}
const req={t:'coverage',generation:2,id:47,sourceIds:['s83','s7'],words:[{word:'café',count:8,contexts:['a private sentence'],lemmas:['coffee']}],title:'private book'};
test('private coverage posts only projected word forms and scoped SQL IDs',async()=>{
  const {client,calls}=await catalogue(true,()=>Response.json({matches:[3,2]}));
  assert.equal(client.coverageAvailable,true);
  const result=await client.request(req);
  assert.deepEqual([...result.matches],[3,2]);
  assert.equal(calls.length,1);
  const [{path,options}]=calls;
  assert.equal(path,'/api/coverage');
  assert.equal(options.method,'POST');
  assert.equal(options.mode,'same-origin');
  assert.equal(options.credentials,'same-origin');
  assert.equal(options.cache,'no-store');
  assert.equal(options.redirect,'error');
  assert.equal(options.referrerPolicy,'no-referrer');
  assert.equal(options.headers['X-Slovar-Counters'],undefined);
  assert.equal(options.headers['X-Slovar-Coverage'],'1');
  assert.deepEqual(JSON.parse(options.body),{words:['café'],sources:[83,7],detail:false});
});
test('unsupported catalogue, invalid scope, stale generation and phrases never transmit word forms',async()=>{
  const old=await catalogue(false);
  assert.equal(old.client.coverageAvailable,false);
  await assert.rejects(old.client.request(req));
  assert.equal(old.calls.length,0);
  const {client,calls}=await catalogue(true);
  for(const changes of [{generation:1},{sourceIds:[]},{sourceIds:['s7','s7']},{sourceIds:['foreign']},{words:[{word:'private sentence'}]}])
    await assert.rejects(client.request({...req,...changes}));
  assert.equal(calls.length,0);
});
test('no URL fallback, fabricated results or retries for malformed responses, ACL errors or quota',async()=>{
  for(const reply of [()=>Response.json({matches:[1,3]}),()=>Response.json({matches:[2]}),
    ...[403,404,405,429].map(status=>()=>new Response(null,{status}))]){
    const {client,calls}=await catalogue(true,reply);
    await assert.rejects(client.request(req));
    assert.deepEqual(calls.map(c=>c.path),['/api/coverage']);
  }
});
