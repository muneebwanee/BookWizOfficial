import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
const dom=new JSDOM('<!doctype html><html><body><div id="app"></div><dialog id="dialog"></dialog><div id="toast"></div></body></html>',{url:'https://bookwiz.test/'});
for(const key of ['window','document','localStorage','sessionStorage','location','NodeFilter','Event','FormData'])globalThis[key]=dom.window[key];
Object.defineProperty(globalThis,'navigator',{value:dom.window.navigator,configurable:true});
window.scrollTo=()=>{};dom.window.HTMLElement.prototype.scrollTo=()=>{};
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new Event('close'));};
dom.window.HTMLMediaElement.prototype.pause=function(){};
const downloads=[];dom.window.HTMLAnchorElement.prototype.click=function(){downloads.push(this.download);};
URL.createObjectURL=()=> 'blob:voice-test';URL.revokeObjectURL=()=>{};
let holdResume=false,releaseResume;const contexts=[];
globalThis.AudioContext=class{
 constructor(){this.state='running';this.currentTime=0;contexts.push(this);}
 resume(){return holdResume?new Promise(resolve=>{releaseResume=resolve;}):Promise.resolve();}
 suspend(){return Promise.resolve();}
 createBuffer(channels,length,sampleRate){return{duration:length/sampleRate,copyToChannel(){}};}
 createBufferSource(){return{playbackRate:{value:1},connect(){},disconnect(){},start(){setTimeout(()=>this.onended?.(),1);},stop(){}};}
};
window.BookWizHost={platform:'android',speechVoices:async()=>[{id:'test-en',voiceURI:'test-en',name:'English on device',lang:'en-US',localService:true}],stopSpeech(){},speakText:async()=>{}};
let requests=[];
globalThis.fetch=async(url,init)=>{requests.push({url,init});throw Error('Network is not authorized in this test.');};
await import('../dist/app.js');
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
const click=async selector=>{const el=document.querySelector(selector);assert.ok(el,selector);el.click();await tick();};
const change=(name,value)=>{const el=document.querySelector(`[name="${name}"]`);assert.ok(el,name);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));};
const waitFor=async condition=>{for(let i=0;i<100;i++){if(condition())return;await tick();}assert.fail('Timed out: '+document.querySelector('#dialog').textContent);};
const stored=()=>JSON.parse(localStorage.getItem('bookwiz-v1'));
let original;

test('Listen opens the in-app voice room without preparing a model or exposing the developer tour',async()=>{
 await click('[data-action="open-project"]');original=stored().projects[0].chapters[0].text;
 assert.equal(document.querySelector('[data-action="preview-studio"]'),null);
 await click('[data-action="read-aloud"]');assert.match(document.querySelector('#dialog-title').textContent,/Voice studio/);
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

test('approved cloud speech produces real audio exports and script edits invalidate the old episode',async()=>{
 await click('[data-route="hub"]');await click('[data-action="provider-setup"][data-id="openai"]');
 document.querySelector('[name="key"]').value='test-only-speech-key';document.querySelector('#connection-form').dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));await tick();
 await click('[data-action="back-to-writing"]');await click('[data-action="read-aloud"]');change('engine','cloud');
 let script=document.querySelector('#voice-script');script.value='These are the exact episode words.';script.dispatchEvent(new Event('change',{bubbles:true}));
 requests=[];await click('[data-action="create-voice-audio"]');assert.ok(document.querySelector('[data-action="approve-ai"]'));assert.equal(requests.length,0);
 globalThis.fetch=async(url,init)=>{requests.push({url,init});const bytes=new Uint8Array(4800);for(let i=0;i<bytes.length;i+=2){bytes[i]=0;bytes[i+1]=8;}return new Response(bytes,{headers:{'Content-Type':'application/octet-stream'}});};
 await click('[data-action="approve-ai"]');await waitFor(()=>document.querySelector('#created-voice'));
 assert.equal(requests.length,1);assert.equal(JSON.parse(requests[0].init.body).input,'These are the exact episode words.');
 assert.equal(JSON.parse(requests[0].init.body).response_format,'pcm');assert.match(document.querySelector('#narration-status').textContent,/Audio is ready/);
 await click('[data-action="export-voice-wav"]');await click('[data-action="export-voice-captions"]');assert.ok(downloads.some(name=>name.endsWith('.wav')));assert.ok(downloads.some(name=>name.endsWith('.srt')));
 script=document.querySelector('#voice-script');script.value='A different episode.';script.dispatchEvent(new Event('change',{bubbles:true}));assert.equal(document.querySelector('#created-voice'),null);assert.equal(document.querySelector('[data-action="export-voice-wav"]'),null);assert.equal(stored().projects[0].chapters[0].text,original);
 await click('#dialog [data-action="close-dialog"]');
});
