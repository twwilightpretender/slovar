'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {PassThrough}=require('node:stream');
const {speaker,sanitize,macVoice}=require('../runtime/speech.cjs');
const req={text:'Пример слова.',language:'ru',rate:-1};
test('speech only accepts short plain text and known voice settings',()=>{
  assert.deepEqual(sanitize(req),req);
  assert.equal(sanitize({...req,text:'[[rate 400]] hello'}).text,'rate 400  hello');
  for(const d of [{rate:4},{language:'xx'},{rate:NaN},{text:'x'.repeat(2001)},{text:'\n '}])
    assert.equal(sanitize({...req,...d}),null);
  assert.equal(macVoice('Samantha   en_US    # Hi\nMilena (Enhanced)  ru_RU  # Привет','ru'),'Milena (Enhanced)');
});
for(const os of ['win32','darwin'])test(os+' local speech uses stdin, supports stop and checks available voices',async()=>{
  let last;
  const service=speaker(os,(file,args,opts)=>{
    assert.equal(opts.shell,undefined);
    assert.ok(!args.join(' ').includes(req.text));
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
    child.kill=()=>child.emit('close',null);
    if(args[1]==='?')setImmediate(()=>{child.stdout.write('Milena  ru_RU   # A');child.emit('close',0);});
    last=child;
    return child;
  });
  const result=service.speak(req);
  await new Promise(r=>setTimeout(r,20));
  assert.ok(last.stdin.read().toString().includes(req.text));
  service.stop();
  assert.equal(await result,'stopped');
  if(os==='darwin')assert.equal(await service.speak({...req,language:'de'}),'voice');
});
