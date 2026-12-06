import {test} from 'node:test';
import assert from 'node:assert/strict';
import {PCMPlayer,collectProduction,encodeWAV,productionCaptions,productionChunks,renderCaptionVideo,supportedCaptionVideoType,voiceMediaLimits,combineProductions,drawCaptionPreview,videoThemes,videoAnimations} from '../dist/voice-media.js';

const pcm=(seconds=1,sampleRate=8000,text='A passage.')=>({audio:new Float32Array(seconds*sampleRate).fill(.25),sampleRate,text});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
class ContextMock{
 constructor(){this.currentTime=0;this.state='suspended';this.destination={};this.sources=[];ContextMock.last=this;}
 resume(){this.state='running';return Promise.resolve();}
 suspend(){this.state='suspended';return Promise.resolve();}
 close(){this.state='closed';return Promise.resolve();}
 createBuffer(channels,length,sampleRate){return{channels,length,sampleRate,copyToChannel(values){assert.equal(values.length,length);}};}
 createBufferSource(){const source={playbackRate:{value:1},connect(){},disconnect(){this.disconnected=true;},start(time){this.startTime=time;},stop(){this.stopped=true;},end(){this.onended?.();}};this.sources.push(source);return source;}
}

test('sentence passages preserve every character, limit long words, and respect Unicode boundaries',()=>{
 const input='A quiet opening. A second sentence! '+('a'.repeat(71)+'😀').repeat(5)+' Final words.';
 const chunks=productionChunks(input,60);assert.ok(chunks.length>3);assert.ok(chunks.every(value=>value.length<=60));assert.equal(chunks.join('').replace(/\s/g,''),input.replace(/\s/g,''));assert.ok(chunks.every(value=>!/[\uD800-\uDBFF]$/.test(value)&&!/[\uDC00-\uDFFF]/.test(value[0])));
 assert.throws(()=>productionChunks(''),/Write a passage/);assert.throws(()=>productionChunks('x'.repeat(50001)),/50,000/);
});

test('PCM playback unlocks immediately, schedules consecutive samples, and drains cleanly',async()=>{
 const states=[],player=new PCMPlayer({AudioContextType:ContextMock,onState:event=>states.push(event.state)});const unlocking=player.unlock();assert.equal(ContextMock.last.state,'running');await unlocking;
 const first=player.enqueue(new Float32Array(8000),8000,{rate:2}),second=player.enqueue(new Float32Array(4000),8000),context=ContextMock.last;
 assert.equal(context.sources[0].startTime,.015);assert.equal(context.sources[1].startTime,.515);assert.equal(context.sources[0].playbackRate.value,2);
 let drained=false;const finishing=player.finish().then(()=>drained=true);await tick();assert.equal(drained,false);context.sources[0].end();await first;assert.equal(player.pending.size,1);context.sources[1].end();await second;await finishing;assert.equal(player.state,'idle');assert.ok(context.sources.every(source=>source.disconnected));assert.ok(states.includes('playing'));await player.dispose();assert.equal(context.state,'closed');
});

test('pause intent survives generation and cancellation prevents stale playback from changing the new session',async()=>{
 const player=new PCMPlayer({AudioContextType:ContextMock});await player.unlock();player.pause();const task=player.enqueue(new Float32Array(8000),8000),context=ContextMock.last;assert.equal(player.state,'paused');assert.equal(context.state,'suspended');await player.resume();assert.equal(player.state,'playing');
 const stale=context.sources[0].onended;player.stop();await assert.rejects(task,{name:'AbortError'});assert.equal(context.sources[0].stopped,true);const next=player.enqueue(new Float32Array(4000),8000);stale();assert.equal(player.pending.size,1);assert.equal(player.state,'playing');context.sources[1].end();await next;await player.dispose();
});

test('aborting a scheduled passage stops and releases all queued sources',async()=>{
 const player=new PCMPlayer({AudioContextType:ContextMock}),controller=new AbortController();await player.unlock();const first=player.enqueue(new Float32Array(8000),8000,{signal:controller.signal}),second=player.enqueue(new Float32Array(8000),8000,{signal:controller.signal});controller.abort();await assert.rejects(first,{name:'AbortError'});await assert.rejects(second,{name:'AbortError'});assert.equal(player.pending.size,0);assert.ok(ContextMock.last.sources.every(source=>source.stopped&&source.disconnected));await player.dispose();
});

test('production runs one generated passage ahead of playback and keeps exact captions',async()=>{
 const generated=[],playing=[],waits=[],player={token:0,enqueue(audio,sampleRate){playing.push({audio,sampleRate});return new Promise(resolve=>waits.push(resolve));},async finish(){},stop(){this.token++;}};
 const task=collectProduction({chunks:['First.','Second.','Third.'],rate:1.25,player,generate:async text=>{generated.push(text);return pcm(1,8000);}});
 await tick();assert.deepEqual(generated,['First.','Second.']);assert.equal(playing.length,2);waits[0]();await tick();assert.equal(generated.length,3);assert.equal(playing.length,3);waits[1]();waits[2]();const result=await task;assert.equal(result.chunks.length,3);assert.ok(Math.abs(result.duration-2.4)<1e-10);assert.deepEqual(result.chunks.map(chunk=>chunk.text),generated);
 const captions=productionCaptions(result);assert.equal(captions.cues[1].start,.8);assert.ok(Math.abs(captions.cues[2].end-2.4)<1e-10);assert.match(captions.srt,/00:00:00,800 --> 00:00:01,600\nSecond\./);
});

test('late synthesis after Stop is discarded and abort returns without waiting for a model',async()=>{
 const player={token:0,enqueue(){throw Error('Stale audio must never enqueue');},stop(){this.token++;}},controller=new AbortController();let deliver;
 const stopped=collectProduction({text:'A passage.',player,generate:()=>new Promise(resolve=>deliver=resolve)});player.stop();deliver(pcm());await assert.rejects(stopped,{name:'AbortError'});
 const canceled=collectProduction({text:'A passage.',signal:controller.signal,generate:()=>new Promise(()=>{})});controller.abort();await assert.rejects(canceled,{name:'AbortError'});
});

test('production limits stop generation and stop the player before unbounded memory accumulates',async()=>{
 let stopped=false;await assert.rejects(collectProduction({text:'A passage.',maxDuration:.1,player:{token:0,stop(){stopped=true;}},generate:async()=>pcm(1)}),/30 minutes/);assert.equal(stopped,true);
 assert.equal(voiceMediaLimits.maxPCMBytes,128*1024*1024);assert.throws(()=>encodeWAV([pcm()],{rate:0}),/reading speed/);assert.throws(()=>encodeWAV([{audio:new Float32Array(10),sampleRate:0}]),/sample rate/);
});

test('WAV has valid little-endian PCM headers, exact duration, clipping and deterministic ambience',async()=>{
 const original=new Float32Array([-2,-1,-.5,0,.5,1,2,NaN]),blob=encodeWAV([{audio:original,sampleRate:8000,text:'A sample.'}]),bytes=new Uint8Array(await blob.arrayBuffer()),view=new DataView(bytes.buffer);
 assert.equal(new TextDecoder().decode(bytes.slice(0,4)),'RIFF');assert.equal(new TextDecoder().decode(bytes.slice(8,12)),'WAVE');assert.equal(view.getUint32(4,true),bytes.length-8);assert.equal(view.getUint32(24,true),8000);assert.equal(view.getUint16(22,true),1);assert.equal(view.getUint16(34,true),16);assert.equal(view.getUint32(40,true),16);assert.equal(view.getInt16(44,true),-32768);assert.equal(view.getInt16(54,true),32767);assert.equal(view.getInt16(58,true),0);assert.ok(Number.isNaN(original[7]));
 const chunks=[pcm(.5,8000),pcm(.5,16000)],resampled=new DataView(await encodeWAV(chunks,{rate:2}).arrayBuffer());assert.equal(resampled.getUint32(40,true),8000);
 const quiet={chunks:[{audio:new Float32Array(8000),sampleRate:8000,text:'Rain.'}]};for(const ambience of ['warm','rain']){const a=new Uint8Array(await encodeWAV(quiet,{ambience}).arrayBuffer()),b=new Uint8Array(await encodeWAV(quiet,{ambience}).arrayBuffer());assert.deepEqual(a,b);assert.ok(a.slice(44).some(value=>value!==0));}assert.throws(()=>encodeWAV(quiet,{ambience:'unknown'}),/Choose voice/);
});

test('caption durations follow each sample rate and speed, with safe VTT text',()=>{
 const result=productionCaptions([pcm(.5,8000,'First <line> & sound.'),pcm(1,16000,'Second.\nNext line.')],{rate:2});assert.equal(result.duration,.75);assert.deepEqual(result.cues.map(({start,end})=>[start,end]),[[0,.25],[.25,.75]]);assert.match(result.vtt,/00:00:00.000 --> 00:00:00.250/);assert.match(result.vtt,/First &lt;line&gt; &amp; sound\./);assert.match(result.srt,/Second\. Next line\./);
});

test('video chooses the actual supported container and explains missing recording support',async()=>{
 assert.deepEqual(supportedCaptionVideoType({isTypeSupported:type=>type==='video/webm;codecs=vp8,opus'}),{mimeType:'video/webm;codecs=vp8,opus',extension:'webm'});assert.deepEqual(supportedCaptionVideoType({isTypeSupported:type=>type==='video/mp4'}),{mimeType:'video/mp4',extension:'mp4'});assert.equal(supportedCaptionVideoType({}),null);await assert.rejects(renderCaptionVideo({chunks:[pcm()]}),/Download WAV audio and captions/);
});

test('recorded video keeps real audio tracks, a native-save-safe MIME type, and releases tracks on completion and cancellation',async()=>{
 const names=['document','AudioContext','MediaRecorder','MediaStream','requestAnimationFrame','cancelAnimationFrame'],saved=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)])),tracks=[];let finishSource=true;
 class StreamMock{constructor(items){this.items=items;}getTracks(){return this.items;}getVideoTracks(){return this.items.filter(track=>track.kind==='video');}getAudioTracks(){return this.items.filter(track=>track.kind==='audio');}}
 const track=kind=>{const value={kind,stop(){this.stopped=true;}};tracks.push(value);return value;};
 class VideoContext extends ContextMock{
  createBuffer(channels,length,sampleRate){const values=new Float32Array(length);this.samples=values;return{getChannelData:()=>values,channels,length,sampleRate};}
  createMediaStreamDestination(){return{stream:new StreamMock([track('audio')])};}
  createBufferSource(){const source=super.createBufferSource();source.start=()=>{if(finishSource)queueMicrotask(()=>source.onended?.());};return source;}
 }
 class RecorderMock{
  static isTypeSupported(type){return type==='video/webm;codecs=vp8,opus';}
  constructor(stream,options){assert.deepEqual(stream.getTracks().map(item=>item.kind).sort(),['audio','video']);this.mimeType=options.mimeType;this.state='inactive';}
  start(){this.state='recording';}
  stop(){this.state='inactive';queueMicrotask(()=>{this.ondataavailable?.({data:new Blob(['valid recorded media'])});this.onstop?.();});}
 }
 const drawing={fillRect(){},fillText(){},measureText:text=>({width:text.length*10})};
 Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>drawing,captureStream:()=>new StreamMock([track('video')])})},AudioContext:VideoContext,MediaRecorder:RecorderMock,MediaStream:StreamMock,requestAnimationFrame:()=>1,cancelAnimationFrame(){}});
 try{
  const result=await renderCaptionVideo({chunks:[pcm(.01)]});assert.equal(result.mimeType,'video/webm');assert.equal(result.blob.type,'video/webm');assert.equal(result.extension,'webm');assert.ok(result.blob.size);assert.ok(tracks.every(item=>item.stopped));assert.equal(ContextMock.last.state,'closed');
  const mixed={chunks:[pcm(.1,8000),pcm(.1,16000)],rate:1.25};
  for(const ambience of ['none','warm','rain']){
   await renderCaptionVideo(mixed,{ambience});const wav=new DataView(await encodeWAV(mixed,{ambience}).arrayBuffer()),samples=ContextMock.last.samples;
   assert.equal(samples.length,(wav.byteLength-44)/2);
   samples.forEach((value,index)=>assert.ok(Math.abs(Math.round(value*(value<0?32768:32767))-wav.getInt16(44+index*2,true))<=1,'Cooperative preparation preserves the exact resampling and sound bed.'));
  }
  finishSource=false;const controller=new AbortController(),pending=renderCaptionVideo({chunks:[pcm(.01)]},{signal:controller.signal});await tick();controller.abort();await assert.rejects(pending,{name:'AbortError'});assert.ok(tracks.every(item=>item.stopped));assert.equal(ContextMock.last.state,'closed');
 }finally{for(const[name,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
});

test('long video preparation yields to controls and cancellation releases its context before recording starts',async()=>{
 const names=['document','AudioContext','MediaRecorder','scheduler'],saved=new Map(names.map(name=>[name,Object.getOwnPropertyDescriptor(globalThis,name)]));let recordingStarted=false,observedPartial=false,controlTicks=0;
 class PreparingContext extends ContextMock{
  createBuffer(channels,length,sampleRate){this.samples=new Float32Array(length);return{getChannelData:()=>this.samples,channels,length,sampleRate};}
  createMediaStreamDestination(){recordingStarted=true;throw Error('Cancelled preparation must not begin recording.');}
 }
 Object.assign(globalThis,{document:{createElement:()=>({getContext:()=>({}),captureStream(){throw Error('No stream before preparation finishes.');}})},AudioContext:PreparingContext,MediaRecorder:{isTypeSupported:()=>true}});
 Object.defineProperty(globalThis,'scheduler',{value:undefined,configurable:true,writable:true});
 const controller=new AbortController();let controls;
 try{
  controls=setInterval(()=>{controlTicks++;const samples=ContextMock.last?.samples;if(samples?.[0]&&samples.at(-1)===0){observedPartial=true;controller.abort();}},0);
  await assert.rejects(renderCaptionVideo({chunks:[pcm(30)]},{ambience:'warm',signal:controller.signal}),{name:'AbortError'});
  assert.ok(controlTicks>1,'The event loop runs before and between mixing blocks.');assert.equal(observedPartial,true);assert.equal(recordingStarted,false);assert.equal(ContextMock.last.state,'closed');
 }finally{clearInterval(controls);for(const[name,descriptor]of saved)if(descriptor)Object.defineProperty(globalThis,name,descriptor);else delete globalThis[name];}
});

test('sample previews cannot initialize audio, generate narration, or export media',async()=>{
 const previous=globalThis.window;globalThis.window={BookWizPreview:{active:true}};try{const player=new PCMPlayer({AudioContextType:ContextMock});assert.throws(()=>player.unlock(),/sample preview/);assert.throws(()=>encodeWAV([pcm()]),/sample preview/);await assert.rejects(collectProduction({text:'Sample.',generate:async()=>pcm()}),/sample preview/);await assert.rejects(renderCaptionVideo({chunks:[pcm()]}),/sample preview/);}finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});

test('ordered chapter compilation preserves each pace, captions, source credit and original samples',async()=>{
 const first={...pcm(2,8000,'First chapter words.'),chapterTitle:'Original'};
 const second=pcm(.1,16000,'Second chapter words.');
 const combined=combineProductions([{id:'one',title:'Dawn',production:{title:'Dawn',rate:2,chunks:[first],provenance:'local'}},{id:'two',title:'Night',production:{rate:.5,chunks:[second],provenance:'cloud'}}],{title:'The complete story'});
 assert.equal(combined.title,'The complete story');assert.equal(combined.provenance,'mixed');assert.equal(combined.chunks.length,2);assert.equal(combined.chunks[0].audio,first.audio);assert.equal(first.chapterTitle,'Original');
 const captions=productionCaptions(combined);assert.deepEqual(captions.cues.map(c=>[c.start,c.end,c.chapterTitle]),[[0,1,'Dawn'],[1,1.2,'Night']]);assert.equal(captions.duration,1.2);
 const wav=new DataView(await encodeWAV(combined).arrayBuffer());assert.equal(wav.getUint32(40,true),19200);
 assert.equal(combineProductions([{chunks:[pcm()],provenance:'local'},{chunks:[pcm()],provenance:'local'}]).provenance,'local');
 assert.throws(()=>combineProductions([]),/Choose at least/);
 assert.throws(()=>combineProductions([{chunks:Array.from({length:31},()=>pcm(60))}]),/30 minutes/);
});
function previewCanvas(){const texts=[],points=[];const drawing={fillRect(){},fillText(text,x,y){texts.push({text,x,y});},measureText:text=>({width:Array.from(text).length*8}),save(){},restore(){},translate(){},scale(){},beginPath(){},moveTo(x,y){points.push([x,y]);},lineTo(){},closePath(){},fill(){},arc(){},strokeRect(){}};const canvas={getContext:()=>drawing};return{canvas,texts,points};}
test('all twelve designed video themes preview real titles and BookWiz marks without misleading cloud offline credits',()=>{
 assert.equal(videoThemes.length,12);assert.equal(new Set(videoThemes.map(t=>t.layout)).size,12);assert.ok(videoAnimations.some(a=>a.id==='typewriter'));
 for(const theme of videoThemes){
  const {canvas,texts,points}=previewCanvas();const result=drawCaptionPreview(canvas,{title:'A real book title',provenance:'cloud'},{theme:theme.id,aspect:'portrait',text:'A caption that fits the page.'});
  assert.deepEqual([result.width,result.height],[720,1280]);assert.ok(texts.some(x=>x.text==='A real book title'));assert.ok(texts.some(x=>x.text.includes('BookWizOfficial')));assert.ok(points.length>=3,'The exact bundled folded-book polygons are drawn.');
  assert.ok(texts.every(x=>!x.text.includes('AI-generated')&&!x.text.includes('Passage captions')&&!x.text.includes('fully offline')));assert.ok(texts.every(x=>x.y>0&&x.y<1280));
 }
 const {canvas,texts}=previewCanvas();drawCaptionPreview(canvas,{title:'Private edition',provenance:'local'},{aspect:'square'});assert.deepEqual([canvas.width,canvas.height],[900,900]);assert.ok(texts.some(x=>x.text.includes('fully offline')));
});
test('long unbroken captions wrap within the frame and reduced motion keeps typewriter previews complete',()=>{
 const before=globalThis.matchMedia;globalThis.matchMedia=()=>({matches:true});
 try{const{canvas,texts}=previewCanvas();const text='界'.repeat(240);drawCaptionPreview(canvas,{chunks:[pcm(1,8000,text)]},{motion:true,animation:'typewriter',time:.1});const captions=texts.filter(x=>x.text.includes('界'));assert.equal(captions.map(x=>x.text).join(''),text);assert.ok(captions.every(x=>x.text.length*8<=960*(1-.13)));}finally{globalThis.matchMedia=before;}
});
test('an unlocked video context is closed even when preflight rejects the export',async()=>{
 const context=new ContextMock();await context.resume();await assert.rejects(renderCaptionVideo({chunks:[]},{audioContext:context}),/Generate a passage/);assert.equal(context.state,'closed');
});
