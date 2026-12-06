import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<!doctype html><html><body><div id="app"></div><dialog id="dialog"></dialog><div id="toast"></div></body></html>',{url:'https://bookwiz.test/'});
for(const key of ['window','document','localStorage','sessionStorage','location','NodeFilter','Event','FormData'])globalThis[key]=dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
window.scrollTo=()=>{};dom.window.HTMLElement.prototype.scrollTo=()=>{};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
const mediaPaused=new WeakMap();
Object.defineProperty(dom.window.HTMLMediaElement.prototype,'paused',{get(){return mediaPaused.get(this)??true;}});
dom.window.HTMLMediaElement.prototype.play=async function(){mediaPaused.set(this,false);this.dispatchEvent(new Event('play'));this.onplay?.();};
dom.window.HTMLMediaElement.prototype.pause=function(){const active=!this.paused;mediaPaused.set(this,true);if(active){this.dispatchEvent(new Event('pause'));this.onpause?.();}};
const drawing={fillRect(){},fillText(){},measureText:text=>({width:String(text).length*8})};
dom.window.HTMLCanvasElement.prototype.getContext=()=>drawing;
const mediaTrack=kind=>({kind,stop(){}});
globalThis.MediaStream=class{constructor(tracks){this.tracks=tracks;}getTracks(){return this.tracks;}getAudioTracks(){return this.tracks.filter(t=>t.kind==='audio');}getVideoTracks(){return this.tracks.filter(t=>t.kind==='video');}};
dom.window.HTMLCanvasElement.prototype.captureStream=()=>new MediaStream([mediaTrack('video')]);
globalThis.MediaRecorder=class{static isTypeSupported(){return true;}constructor(stream,options){this.state='inactive';this.mimeType=options.mimeType;}start(){this.state='recording';}stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['recording'])});this.onstop?.();});}};
class TestAudio{constructor(src){this.src=src;this.paused=true;}async play(){this.paused=false;this.onplay?.();}pause(){this.paused=true;this.onpause?.();}}
globalThis.Audio=TestAudio;
const downloads=[];dom.window.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
URL.createObjectURL=()=> 'blob:voice-test';URL.revokeObjectURL=()=>{};
let holdResume=false,releaseResume,holdRecording=false;const contexts=[];
globalThis.AudioContext=class{
 constructor(){this.state='running';this.currentTime=0;contexts.push(this);}
 resume(){return holdResume?new Promise(resolve=>{releaseResume=resolve;}):Promise.resolve();}
 suspend(){return Promise.resolve();}
 createBuffer(channels,length,sampleRate){const samples=new Float32Array(length);return{duration:length/sampleRate,copyToChannel(){},getChannelData:()=>samples};}
 createMediaStreamDestination(){return{stream:new MediaStream([mediaTrack('audio')])};}
 close(){this.state='closed';return Promise.resolve();}
 createBufferSource(){return{playbackRate:{value:1},connect(){},disconnect(){},start(){if(!holdRecording)setTimeout(()=>this.onended?.(),1);},stop(){}};}
};
let holdSpeech=false,speechRelease,stopCalls=0,pauseCalls=0,resumeCalls=0;
window.BookWizHost={platform:'android',speechVoices:async()=>[{id:'test-en',voiceURI:'test-en',name:'English on device',lang:'en-US',localService:true}],stopSpeech(){stopCalls++;},pauseSpeech(){pauseCalls++;},resumeSpeech(){resumeCalls++;},speakText:()=>holdSpeech?new Promise(resolve=>{speechRelease=resolve;}):Promise.resolve()};
let requests=[];
globalThis.fetch=async(url,init)=>{requests.push({url,init});throw Error('Network is not authorized in this test.');};
await import('../dist/app.js');
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const click=async selector=>{const el=document.querySelector(selector);assert.ok(el,selector);el.click();await tick();};
const change=(name,value)=>{const el=document.querySelector(`[name="${name}"]`);assert.ok(el,name);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
const waitFor=async condition=>{for(let i=0;i<100;i++){if(await condition())return;await tick();}assert.fail('Timed out: '+document.querySelector('#dialog').textContent);};
const stored=()=>JSON.parse(localStorage.getItem('bookwiz-v1'));
let original;

test('Listen opens the in-app voice room without preparing a model or exposing the developer tour',async()=>{
 await click('[data-action="open-project"]');original=stored().projects[0].chapters[0].text;
 assert.equal(document.querySelector('[data-action="preview-studio"]'),null);
 await click('[data-action="read-aloud"]');assert.equal(document.querySelector('#dialog-title').textContent,'Listen');
 assert.deepEqual([...document.querySelectorAll('.voice-tabs button')].map(button=>button.textContent),['Listen','Create','Saved']);
 assert.deepEqual([...document.querySelector('[name="engine"]').options].map(option=>option.value),['device','local','cloud']);
 change('engine','local');assert.ok(document.querySelector('[data-action="load-local-voice"]'));assert.equal(requests.length,0);
 const el=document.querySelector('#voice-script');el.value='An episode script kept apart from the manuscript.';el.dispatchEvent(new Event('change',{bubbles:true}));
 assert.equal(stored().projects[0].chapters[0].text,original);assert.equal(document.querySelector('#voice-script').value,'An episode script kept apart from the manuscript.');
 await click('[data-action="voice-use-chapter"]');assert.notEqual(document.querySelector('#voice-script').value,'An episode script kept apart from the manuscript.');
 await click('#dialog [data-action="close-dialog"]');
});

test('closing while audio unlock is pending cannot reopen the room or start a provider request',async()=>{
 await click('[data-action="read-aloud"]');change('engine','cloud');holdResume=true;
 await click('[data-action="preview-narration"]');await waitFor(()=>releaseResume);
 await click('#dialog [data-action="close-dialog"]');assert.equal(document.querySelector('#dialog').open,false);
 holdResume=false;releaseResume();await tick();assert.equal(document.querySelector('#dialog').open,false);assert.equal(requests.length,0);
});

test('reading keeps playing while writing and the persistent dock can pause, resume and stop it',async()=>{
 await click('[data-action="read-aloud"]');change('engine','device');holdSpeech=true;
 await click('[data-action="start-narration"]');await waitFor(()=>speechRelease);
 assert.ok(document.querySelector('#voice-dock [data-action="pause-narration"]'));
 const beforeClose=stopCalls;await click('#dialog [data-action="back-to-writing"]');
 assert.ok(document.querySelector('#editor'));assert.equal(stopCalls,beforeClose);assert.ok(document.querySelector('#voice-dock'));
 await click('#voice-dock [data-action="pause-narration"]');assert.equal(pauseCalls,1);
 await click('[data-route="settings"]');assert.ok(document.querySelector('#voice-dock [data-action="resume-narration"]'));
 await click('#voice-dock [data-action="resume-narration"]');assert.equal(resumeCalls,1);
 await click('#voice-dock [data-action="stop-narration"]');assert.ok(stopCalls>beforeClose);
 holdSpeech=false;speechRelease();await tick();
});

test('approved audio generation continues after navigation and keeps a reusable saved episode',async()=>{
 await click('[data-route="hub"]');await click('[data-action="provider-setup"][data-id="openai"]');
 document.querySelector('[name="key"]').value='test-only-speech-key';document.querySelector('#connection-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
 await click('[data-action="back-to-writing"]');await click('[data-action="read-aloud"]');change('engine','cloud');
 await click('[data-action="voice-view"][data-value="create"]');
 let script=document.querySelector('#voice-script');script.value='These are the exact episode words.';script.dispatchEvent(new Event('change',{bubbles:true}));
 let finishSpeech;
 globalThis.fetch=async(url,init)=>{if(!String(url).endsWith('/audio/speech'))throw Error('No external discovery in this test');requests.push({url,init});return new Promise(resolve=>{finishSpeech=()=>{const bytes=new Uint8Array(4800);for(let i=0;i<bytes.length;i+=2){bytes[i]=0;bytes[i+1]=8;}resolve(new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}}));};});};
 requests=[];await click('[data-action="create-voice-audio"]');assert.ok(document.querySelector('[data-action="approve-ai"]'));assert.equal(requests.length,0);
 await click('[data-action="approve-ai"]');await waitFor(()=>finishSpeech);
 assert.equal(requests.length,1);assert.equal(JSON.parse(requests[0].init.body).input,'These are the exact episode words.');
 assert.equal(JSON.parse(requests[0].init.body).response_format,'pcm');
 await click('#dialog [data-action="back-to-writing"]');
 const editor=document.querySelector('#editor');editor.innerHTML='<p>Edited while production runs.</p>';editor.dispatchEvent(new Event('input',{bubbles:true}));
 await click('[data-route="settings"]');assert.ok(document.querySelector('#voice-dock [data-action="creator-cancel"]'));
 finishSpeech();const {productionLibrary}=await import('../dist/production-library.js');
 await waitFor(async()=> (await productionLibrary.list()).length===1);
 const [record]=await productionLibrary.list();assert.equal(record.kind,'audio');assert.equal(record.provenance,'cloud');
 const episode=await productionLibrary.get(record.id);assert.equal(episode.production.chunks[0].text,'These are the exact episode words.');assert.equal(episode.blob.type,'audio/wav');
 assert.match(stored().projects[0].chapters[0].text,/Edited while production runs/);
 await waitFor(()=>document.querySelector('#voice-dock [data-action="creator-open-saved"]'));
 await click('#voice-dock [data-action="creator-open-saved"]');await waitFor(()=>document.querySelector('#created-voice'));
 await click('[data-action="creator-download"]');assert.ok(downloads.some(name=>name.endsWith('.wav')));
 await click('[data-action="creator-play-saved"]');await click('#dialog [data-action="back-to-writing"]');
 await click('#voice-dock [data-action="pause-narration"]');assert.ok(document.querySelector('#voice-dock [data-action="resume-narration"]'));
 await click('#voice-dock [data-action="resume-narration"]');await click('#voice-dock [data-action="stop-narration"]');
 await click('[data-action="read-aloud"]');assert.equal(document.querySelector('#dialog-title').textContent,'Listen');
 script=document.querySelector('#voice-script');script.value='A different episode.';script.dispatchEvent(new Event('change',{bubbles:true}));
 assert.equal((await productionLibrary.list()).length,1,'Editing the next script retains the finished episode');
 await click('[data-action="voice-view"][data-value="saved"]');await waitFor(()=>document.querySelector('#created-voice'));
 await click('[data-action="creator-add-clip"]');assert.equal(document.querySelector('[data-action="creator-combine"]').disabled,false);
 await click('[data-action="creator-delete"]');await click('[data-action="confirm-yes"]');await waitFor(async()=> (await productionLibrary.list()).length===0);
 assert.match(stored().projects[0].chapters[0].text,/Edited while production runs/);await click('#dialog [data-action="close-dialog"]');
});

test('saved audio transport and touch targets stay usable while a film renders',async()=>{
 const {productionLibrary}=await import('../dist/production-library.js'),{encodeWAV}=await import('../dist/voice-media.js');
 const book=stored().projects[0],production={chunks:[{audio:new Float32Array(4000),sampleRate:8000,text:'An independently saved chapter.'}],rate:1,sampleRate:8000};
 const meta=await productionLibrary.save({kind:'audio',title:'A saved chapter',bookId:book.id,provenance:'local',production,blob:encodeWAV(production),mimeType:'audio/wav'});
 await click('[data-action="read-aloud"]');await click('[data-action="voice-view"][data-value="saved"]');await waitFor(()=>document.querySelector('.production-card audio'));
 const native=document.querySelector('.production-card audio');await native.play();await tick();
 assert.equal(document.querySelector('.production-card audio'),native,'Playing does not replace or move the focused native control');
 assert.equal(native.hidden,false);assert.equal(document.querySelector('#creator-transport').hidden,false);
 await click('#creator-transport [data-action="pause-narration"]');assert.equal(native.paused,true);
 await click('#creator-transport [data-action="resume-narration"]');assert.equal(native.paused,false);
 await click('[data-action="creator-add-clip"]');holdRecording=true;await click('[data-action="creator-combine"]');
 await waitFor(()=>document.querySelector('.creator-job[data-state="running"]'));
 const cancel=document.querySelector('#creator-job-list [data-action="creator-cancel"]');cancel.dispatchEvent(new Event('pointerdown',{bubbles:true}));
 await new Promise(resolve=>setTimeout(resolve,150));
 assert.equal(document.querySelector('#creator-job-list [data-action="creator-cancel"]'),cancel,'Progress preserves the original touch target');
 assert.equal(document.querySelector('.production-card audio'),native,'Progress preserves native playback controls');
 await click('#creator-transport [data-action="pause-narration"]');await click('#creator-transport [data-action="resume-narration"]');
 await click('[data-action="voice-view"][data-value="listen"]');assert.equal(document.querySelector('#narration-form [data-action="pause-narration"]').disabled,false);
 await click('#narration-form [data-action="pause-narration"]');await click('#narration-form [data-action="resume-narration"]');
 await click('#dialog [data-action="back-to-writing"]');assert.equal(native.paused,false);
 const dockCancel=document.querySelector('#voice-dock [data-action="creator-cancel"]');await new Promise(resolve=>setTimeout(resolve,100));assert.equal(document.querySelector('#voice-dock [data-action="creator-cancel"]'),dockCancel);
 await click('#voice-dock [data-action="pause-narration"]');await click('#voice-dock [data-action="resume-narration"]');
 dockCancel.click();await tick();await waitFor(()=>!document.querySelector('#voice-dock [data-action="creator-cancel"]'));
 assert.equal(native.paused,false,'Cancelling a film leaves independent narration playing');
 await click('#voice-dock [data-action="stop-narration"]');assert.equal(native.paused,true);holdRecording=false;
 await click('[data-action="read-aloud"]');await click('[data-action="voice-view"][data-value="saved"]');await waitFor(()=>document.querySelector('.production-card audio'));
 await click('[data-action="creator-play-saved"]');await click('#creator-transport [data-action="stop-narration"]');
 const restarted=document.querySelector('.production-card audio');assert.ok(restarted.getAttribute('src'),'Stop retains a reusable shelf audio source');await restarted.play();await click('#creator-transport [data-action="stop-narration"]');
 await productionLibrary.remove(meta.id);await click('#dialog [data-action="close-dialog"]');
});

test('erasing the workspace also removes separately saved productions',async()=>{
 const {productionLibrary}=await import('../dist/production-library.js');
 const {encodeWAV}=await import('../dist/voice-media.js');
 const production={chunks:[{audio:new Float32Array(80),sampleRate:8000,text:'Private produced words.'}],rate:1,sampleRate:8000};
 await productionLibrary.save({kind:'audio',title:'Private episode',bookId:stored().projects[0].id,provenance:'local',production,blob:encodeWAV(production),mimeType:'audio/wav'});
 assert.equal((await productionLibrary.list()).length,1);
 await click('[data-route="settings"]');await click('[data-action="settings-tab"][data-value="privacy"]');await click('[data-action="delete-all"]');await click('[data-action="confirm-yes"]');
 await waitFor(()=>stored().projects.length===0);assert.equal((await productionLibrary.list()).length,0);assert.equal(document.querySelector('#voice-dock'),null);
});
