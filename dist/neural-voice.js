// The runtime is imported only by an explicit model download. Reading this module is inert.
const MODEL_REVISION='92741c5b07d085ff840e26fea8ce43110b87852f';
const MODEL_BASE=`https://huggingface.co/gradium/phonon-31m-en/resolve/${MODEL_REVISION}/`;
export const NEURAL_VOICE=Object.freeze({
 id:'phonon-31m-en',model:'gradium/phonon-31m-en',label:'Phonon · Natural English',
 runtime:'phonon-tts',runtimeVersion:'0.8.1',revision:MODEL_REVISION,
 license:'Apache-2.0',language:'en',sampleRate:24000,downloadBytes:65051089,
 downloadLabel:'65 MB',voice:'default',
 source:'https://huggingface.co/gradium/phonon-31m-en',
 modelFiles:Object.freeze([
  MODEL_BASE+'config.json',MODEL_BASE+'tokenizer.json',
  MODEL_BASE+'model.q8.gguf',MODEL_BASE+'default-voice.safetensors',
 ]),
});
const MODEL=Object.freeze({
 weights:{q8:MODEL_BASE+'model.q8.gguf'},tokenizer:MODEL_BASE+'tokenizer.json',
 config:MODEL_BASE+'config.json',voices:{default:MODEL_BASE+'default-voice.safetensors'},defaultVoice:'default',
});
let engine=null,loading=null,lastError='',generation=0,clearing=false;
const streams=new Set();
const FILE_BYTES={weights:64512352,tokenizer:277967,config:4634,'voice:default':256136};

function previewActive(){
 const host=globalThis.window??globalThis;
 if(host.BookWizPreview?.active||host.BookWizPreview?.blocked)return true;
 // The query guard also covers an embedded preview whose isolation bootstrap failed.
 try{return new URLSearchParams(host.location?.search??globalThis.location?.search??'').get('bookwizPreview')==='1';}
 catch{return false;}
}
function unsupportedReason(){
 if(typeof globalThis.Worker!=='function')return 'This browser cannot run a local voice worker. Use device narration or an updated browser.';
 if(typeof globalThis.WebAssembly?.validate!=='function')return 'This browser does not support WebAssembly. Use device narration or an updated browser.';
 // () => v128.const(0). A feature probe runs no worker, import, or network request.
 const simd=new Uint8Array([0,97,115,109,1,0,0,0,1,5,1,96,0,1,123,3,2,1,0,10,22,1,20,0,253,12,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,11]);
 try{if(!globalThis.WebAssembly.validate(simd))return 'This browser lacks WebAssembly SIMD for natural narration. Use device narration or an updated browser.';}
 catch{return 'This browser cannot run the natural voice model. Use device narration or an updated browser.';}
 return '';
}
function blockedError(message,code){const error=new Error(message);error.code=code;return error;}
function assertAllowed(){
 if(previewActive())throw blockedError('Natural voice downloads and narration are disabled in preview. Open the full app to use them.','PREVIEW_DISABLED');
 if(clearing)throw blockedError('Natural voice storage is being cleared. Wait before downloading the voice again.','VOICE_CLEARING');
 const reason=unsupportedReason();if(reason)throw blockedError(reason,'UNSUPPORTED_BROWSER');
}
function aborted(){const error=new Error('Natural voice preparation was cancelled.');error.name='AbortError';return error;}
function checkSignal(signal){if(signal?.aborted)throw aborted();}

export function localVoiceStatus(){
 const preview=previewActive(),reason=preview?'Natural narration is disabled in preview.':unsupportedReason();
 return {
  ...NEURAL_VOICE,available:!reason,supported:!reason,preview,loaded:!preview&&Boolean(engine),
  loading:!preview&&Boolean(loading),clearing:!preview&&clearing,device:engine?.device??null,
  deviceReason:engine?.deviceReason??'',threads:engine?.threads??null,
  cached:!preview&&Boolean(engine),reason:reason||lastError,error:lastError,
 };
}

function waitForLoad(session,{onProgress,signal}){
 return new Promise((resolve,reject)=>{
  const waiter={onProgress,resolve,reject,cleanup:null};
  const cancel=()=>{session.waiters.delete(waiter);signal?.removeEventListener('abort',cancel);reject(aborted());};
  waiter.cleanup=()=>signal?.removeEventListener('abort',cancel);
  session.waiters.add(waiter);
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
 });
}

// Invoke only from the user's Download voice action. Playback never prepares a model.
export async function loadLocalVoice({onProgress,signal}={}){
 assertAllowed();checkSignal(signal);
 if(engine)return engine;
 if(loading?.invalid){await loading.promise;assertAllowed();checkSignal(signal);return loadLocalVoice({onProgress,signal});}
 if(loading&&!loading.invalid)return waitForLoad(loading,{onProgress,signal});
 const session={waiters:new Set(),invalid:false,generation:++generation,progress:new Map()};
 loading=session;lastError='';
 const result=waitForLoad(session,{onProgress,signal});
 // A microtask lets the first observer join before any import or download starts.
 session.promise=Promise.resolve().then(async()=>{
  assertAllowed();
  if(!session.waiters.size||session.invalid)throw aborted();
  const {PhononTTS}=await import('./vendor/phonon-tts/index.js');
  assertAllowed();
  if(!session.waiters.size||session.invalid)throw aborted();
  const tts=await PhononTTS.load({
   lang:'en',quant:'q8',model:MODEL,device:'auto',cache:true,
   onProgress:progress=>{
    if(session.invalid||previewActive())return;
    const bytes=FILE_BYTES[progress.file];
    if(bytes)session.progress.set(progress.file,{loaded:Math.min(bytes,Math.max(session.progress.get(progress.file)?.loaded??0,progress.loaded)),cached:progress.cached});
    const values=[...session.progress.values()];
    const aggregate={...progress,fileLoaded:progress.loaded,fileTotal:progress.total,
     loaded:values.reduce((sum,value)=>sum+value.loaded,0),total:NEURAL_VOICE.downloadBytes,
     allCached:values.length===4&&values.every(value=>value.cached),
    };
    for(const waiter of session.waiters){try{waiter.onProgress?.(aggregate);}catch{/* A view callback cannot interrupt preparation. */}}
   },
  });
  // Upstream downloads have no AbortSignal. Never retain their late model after cancellation.
  if(session.invalid||session.generation!==generation||!session.waiters.size||previewActive()){
   tts.dispose();throw aborted();
  }
  engine=tts;
  return tts;
 }).then(tts=>{
  for(const waiter of session.waiters){waiter.cleanup();waiter.resolve(tts);}
 },error=>{
  if(error.name!=='AbortError')lastError=`Natural voice could not start: ${error.message}. Device narration is still available.`;
  for(const waiter of session.waiters){waiter.cleanup();waiter.reject(error);}
 }).finally(()=>{
  session.waiters.clear();
  if(loading===session)loading=null;
 });
 return result;
}

export async function* streamLocalVoice(text,{signal}={}){
 assertAllowed();checkSignal(signal);
 if(!engine)throw blockedError('Download the natural English voice before starting narration.','VOICE_NOT_READY');
 if(typeof text!=='string'||!text.trim())return;
 const current=engine,speech=current.stream(text,{voice:'default',signal});
 streams.add(speech);
 try{
  for await(const audio of speech){
   assertAllowed();checkSignal(signal);
   if(current!==engine)throw aborted();
   yield {audio,sampleRate:current.sampleRate};
  }
  checkSignal(signal);
 }finally{
  speech.cancel();streams.delete(speech);
  await speech.done.catch(()=>{});
 }
}

export function disposeLocalVoice(){
 ++generation;
 for(const speech of streams)speech.cancel();
 streams.clear();
 if(loading){
  loading.invalid=true;
  for(const waiter of loading.waiters){waiter.cleanup();waiter.reject(aborted());}
  loading.waiters.clear();
 }
 engine?.dispose();engine=null;lastError='';
}

export async function clearLocalVoiceCache(){
 // Preview must never erase the real app's voice cache either.
 if(previewActive())throw blockedError('Natural voice storage is disabled in preview.','PREVIEW_DISABLED');
 clearing=true;
 const pending=loading?.promise;
 disposeLocalVoice();
 try{
  // Upstream cannot abort a preparation download. Let its late model be disposed before
  // deleting the namespace, so a finishing download cannot recreate the cleared cache.
  if(pending)await pending;
  if(typeof globalThis.caches==='undefined')return false;
  return await globalThis.caches.delete('phonon-tts-v1');
 }finally{clearing=false;}
}
