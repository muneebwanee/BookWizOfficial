import {test} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';

let number=0;
const fresh=()=>import(`../dist/neural-voice.js?test=${++number}`);
function mockBrowser({holdInit=false}={}){
 const names=['Worker','window','location','fetch','caches'];
 const originals=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));
 const workers=[],fetches=[],cacheDeletes=[];
 class Worker{
  constructor(url,options){this.url=String(url);this.options=options;this.messages=[];workers.push(this);}
  reply(data){queueMicrotask(()=>this.onmessage?.({data}));}
  ready(){this.reply({type:'result',id:this.init.id,value:{sampleRate:24000,device:'cpu',deviceReason:'this browser offers no WebGPU adapter',threads:1,threadsReason:'not isolated',features:{simd128:true},languages:['en']}});}
  postMessage(message){
   this.messages.push(message);
   if(message.type==='init'){
    this.init=message;
    this.reply({type:'progress',id:message.id,file:'weights',loaded:10,total:100,cached:false});
    if(!holdInit)this.ready();
   }
   if(message.type==='generate'){
    this.speech=message;
    this.reply({type:'chunk',id:message.id,pcm:new Float32Array([0.1,-0.2,0.3])});
   }
   if(message.type==='cancel')this.reply({type:'result',id:message.id,value:{cancelled:true}});
  }
  finish(){this.reply({type:'result',id:this.speech.id,value:{cancelled:false,frames:1}});}
  terminate(){this.terminated=true;}
 }
 Object.assign(globalThis,{
  Worker,window:{location:{search:''}},location:{href:'https://bookwiz.test/index.html',search:''},
  fetch:async(...args)=>{fetches.push(args);throw Error('Tests must not download models.');},
  caches:{delete:async name=>{cacheDeletes.push(name);return true;}},
 });
 return {workers,fetches,cacheDeletes,restore(){for(const [name,descriptor]of originals){if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}}};
}
async function until(check){for(let i=0;i<100&&!check();i++)await new Promise(resolve=>setImmediate(resolve));assert.ok(check(),'Expected asynchronous worker activity.');}

test('natural voice import and status are inert, and playback never prepares a model',async()=>{
 const browser=mockBrowser();
 try{
  const voice=await fresh(),status=voice.localVoiceStatus();
  assert.equal(status.loaded,false);assert.equal(status.supported,true);assert.equal(status.downloadBytes,65051089);
  await assert.rejects(async()=>{for await(const frame of voice.streamLocalVoice('Private manuscript.'))void frame;},{code:'VOICE_NOT_READY'});
  assert.equal(browser.workers.length,0);assert.equal(browser.fetches.length,0);
 }finally{browser.restore();}
});
test('active and query previews fail before worker creation, downloads, manuscript processing, or cache deletion',async()=>{
 const browser=mockBrowser();
 try{
  const voice=await fresh();
  for(const state of [{BookWizPreview:{active:true}},{BookWizPreview:{blocked:true}},{location:{search:'?bookwizPreview=1'}}]){
   globalThis.window=state;
   assert.equal(voice.localVoiceStatus().preview,true);
   await assert.rejects(voice.loadLocalVoice(),{code:'PREVIEW_DISABLED'});
   await assert.rejects(async()=>{for await(const frame of voice.streamLocalVoice({toString(){throw Error('must not inspect text');}}))void frame;},{code:'PREVIEW_DISABLED'});
   await assert.rejects(voice.clearLocalVoiceCache(),{code:'PREVIEW_DISABLED'});
  }
  assert.equal(browser.workers.length,0);assert.equal(browser.fetches.length,0);assert.deepEqual(browser.cacheDeletes,[]);
 }finally{browser.restore();}
});
test('unsupported browsers get an actionable fallback before downloading',async()=>{
 const browser=mockBrowser();
 try{
  const voice=await fresh();globalThis.Worker=undefined;
  assert.equal(voice.localVoiceStatus().supported,false);
  await assert.rejects(voice.loadLocalVoice(),error=>error.code==='UNSUPPORTED_BROWSER'&&/device narration/i.test(error.message));
  assert.equal(browser.fetches.length,0);
 }finally{browser.restore();}
});
test('explicit preparation shares one pinned English model and reuses the loaded worker',async()=>{
 const browser=mockBrowser();
 try{
  const voice=await fresh(),progress=[];
  const [first,second]=await Promise.all([voice.loadLocalVoice({onProgress:value=>progress.push(value)}),voice.loadLocalVoice()]);
  assert.equal(first,second);assert.equal(await voice.loadLocalVoice(),first);assert.equal(browser.workers.length,1);
  const worker=browser.workers[0],options=worker.init.options;
  assert.match(worker.url,/\/vendor\/phonon-tts\/worker\.js$/);assert.equal(worker.options.type,'module');
  assert.equal(options.lang,'en');assert.equal(options.quant,'q8');assert.equal(options.device,'auto');assert.equal(options.cache,true);
  for(const url of [...Object.values(options.model.weights),options.model.config,options.model.tokenizer,...Object.values(options.model.voices)])assert.match(url,/^https:\/\/huggingface.co\/gradium\/phonon-31m-en\/resolve\/92741c5b07d085ff840e26fea8ce43110b87852f\//);
  assert.equal(options.model.voices.default.endsWith('/default-voice.safetensors'),true);
  assert.equal(worker.messages.some(message=>message.type==='generate'),false);assert.equal(progress[0].file,'weights');
  assert.equal(voice.localVoiceStatus().loaded,true);assert.equal(voice.localVoiceStatus().device,'cpu');
  voice.disposeLocalVoice();assert.equal(worker.terminated,true);assert.equal(voice.localVoiceStatus().loaded,false);
 }finally{browser.restore();}
});
test('PCM streams carry sample rate and stopping a consumer cancels generation',async()=>{
 const browser=mockBrowser();
 try{
  const voice=await fresh();await voice.loadLocalVoice();
  const worker=browser.workers[0],speech=voice.streamLocalVoice('A short passage.');
  const {value}=await speech.next();assert.ok(value.audio instanceof Float32Array);assert.equal(value.sampleRate,24000);
  assert.deepEqual([...value.audio].map(value=>Math.round(value*10)),[1,-2,3]);
  assert.equal(worker.speech.text,'A short passage.');assert.equal(worker.speech.voice,'default');
  await speech.return();assert.equal(worker.messages.some(message=>message.type==='cancel'),true);
  voice.disposeLocalVoice();
 }finally{browser.restore();}
});
test('cancelling preparation ignores and disposes its late loaded model',async()=>{
 const browser=mockBrowser({holdInit:true});
 try{
  const voice=await fresh(),controller=new AbortController();
  const prepared=voice.loadLocalVoice({signal:controller.signal});
  await until(()=>browser.workers[0]?.init);
  controller.abort();await assert.rejects(prepared,{name:'AbortError'});
  browser.workers[0].ready();
  await until(()=>browser.workers[0].terminated);
  assert.equal(voice.localVoiceStatus().loaded,false);
 }finally{browser.restore();}
});
test('clearing during preparation waits for late disposal and then deletes only the voice cache',async()=>{
 const browser=mockBrowser({holdInit:true});
 try{
  const voice=await fresh(),prepared=voice.loadLocalVoice();
  await until(()=>browser.workers[0]?.init);
  const cleared=voice.clearLocalVoiceCache();
  await assert.rejects(prepared,{name:'AbortError'});
  assert.deepEqual(browser.cacheDeletes,[]);
  await assert.rejects(voice.loadLocalVoice(),{code:'VOICE_CLEARING'});
  browser.workers[0].ready();assert.equal(await cleared,true);
  assert.equal(browser.workers[0].terminated,true);assert.deepEqual(browser.cacheDeletes,['phonon-tts-v1']);
 }finally{browser.restore();}
});
test('the shipped runtime and notices match their reproducible integrity inventory',()=>{
 const output=execFileSync(process.execPath,['tools/sync-neural-voice.mjs','--check'],{cwd:new URL('..',import.meta.url),encoding:'utf8'});
 assert.match(output,/Verified 37 pinned/);
});

test('Git checkout and CRLF text keep vendor integrity while source and WASM changes fail',async t=>{
 const {cp,mkdtemp,mkdir,readFile,rm,writeFile}=await import('node:fs/promises');
 const {join}=await import('node:path');const {tmpdir}=await import('node:os');
 const fixture=await mkdtemp(join(tmpdir(),'bookwiz-neural-integrity-'));t.after(()=>rm(fixture,{recursive:true,force:true}));
 const sourceRoot=new URL('..',import.meta.url),vendor=join(fixture,'dist/vendor/phonon-tts');
 await mkdir(join(fixture,'tools'),{recursive:true});
 await cp(new URL('tools/sync-neural-voice.mjs',sourceRoot),join(fixture,'tools/sync-neural-voice.mjs'));
 await cp(new URL('dist/vendor/phonon-tts',sourceRoot),vendor,{recursive:true});
 await cp(new URL('.gitattributes',sourceRoot),join(fixture,'.gitattributes'));
 const source=JSON.parse(await readFile(join(vendor,'SOURCE.json'),'utf8'));
 const helper='wasm-threads/snippets/wasm-bindgen-rayon-38edf6e439f6d70d/src/workerHelpers.js';
 const helperPath=join(vendor,helper),helperLF=(await readFile(helperPath,'utf8')).replace(/\r\n/g,'\n');
 await writeFile(helperPath,helperLF.replace(/\n/g,'\r\n'));
 execFileSync('git',['init','--quiet'],{cwd:fixture});execFileSync('git',['add','.'],{cwd:fixture,stdio:'pipe'});
 await rm(helperPath);execFileSync('git',['checkout-index','--all','--force'],{cwd:fixture});
 assert.equal(await readFile(helperPath,'utf8'),helperLF,'Git recreates the upstream helper as LF text');
 const check=()=>execFileSync(process.execPath,['tools/sync-neural-voice.mjs','--check'],{cwd:fixture,encoding:'utf8',stdio:'pipe'});
 assert.match(check(),/Verified 37 pinned/);
 for(const name of Object.keys(source.files))if(!name.endsWith('.wasm')){
  const file=join(vendor,name),text=(await readFile(file,'utf8')).replace(/\r\n/g,'\n');await writeFile(file,text.replace(/\n/g,'\r\n'));
 }
 assert.match(check(),/Verified 37 pinned/,'Windows/editor CRLF text has identical canonical content');
 await writeFile(helperPath,helperLF+'\n// Changed executable source.\n');
 assert.throws(check,error=>/Neural voice vendor file changed:.*workerHelpers\.js/.test(error.stderr));
 await writeFile(helperPath,helperLF);
 const binaryPath=join(vendor,'wasm/phonon_tts_bg.wasm'),binary=await readFile(binaryPath);binary[20]^=1;await writeFile(binaryPath,binary);
 assert.throws(check,error=>/Neural voice vendor file changed: wasm\/phonon_tts_bg\.wasm/.test(error.stderr),'Binary changes are never normalized');
});
