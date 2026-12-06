// Audio and export tools shared by the in-app voice studio. No network or microphone access.
export const voiceMediaLimits=Object.freeze({maxDuration:1800,maxPCMBytes:128*1024*1024,maxExportBytes:64*1024*1024,maxTextLength:50000});
export const videoThemes=Object.freeze([
 {id:'midnight',label:'Midnight',background:'#151b30',ink:'#f8f3eb',accent:'#a9bcf9',layout:'spotlight'},
 {id:'paper',label:'Sunday paper',background:'#f3eadb',ink:'#332b27',accent:'#a66e42',layout:'editorial'},
 {id:'forest',label:'Hidden garden',background:'#123d32',ink:'#f6f1db',accent:'#b5d38d',layout:'botanical'},
 {id:'sunset',label:'Golden hour',background:'#3b2539',ink:'#ffecd5',accent:'#f8b377',layout:'horizon'},
 {id:'ocean',label:'Ocean letter',background:'#10374e',ink:'#eef9f8',accent:'#79d7d0',layout:'waves'},
 {id:'starlight',label:'Starlight',background:'#18182d',ink:'#f6edff',accent:'#d8baed',layout:'stars'},
 {id:'rose',label:'Rose postcard',background:'#f4dce0',ink:'#582c3b',accent:'#ab4d6c',layout:'frame'},
 {id:'cobalt',label:'Electric blue',background:'#2042a1',ink:'#faf5d8',accent:'#ffcf69',layout:'blocks'},
 {id:'terracotta',label:'Clay & sun',background:'#bf6046',ink:'#fff2d6',accent:'#f5c27b',layout:'arches'},
 {id:'mint',label:'Mint notebook',background:'#d9efe3',ink:'#234839',accent:'#428269',layout:'card'},
 {id:'noir',label:'Cinema noir',background:'#111214',ink:'#f5f2e9',accent:'#d2b37c',layout:'cinema'},
 {id:'aurora',label:'Aurora',background:'#21384b',ink:'#edf8e7',accent:'#a2e8c1',layout:'ribbons'},
]);
export const videoAnimations=Object.freeze([
 {id:'none',label:'Still'}, {id:'fade',label:'Soft dissolve'}, {id:'rise',label:'Gentle rise'},
 {id:'typewriter',label:'Typewriter'}, {id:'drift',label:'Floating pages'}, {id:'pulse',label:'Breathing light'},
 {id:'orbit',label:'Orbit'}, {id:'waves',label:'Ocean motion'},
]);
const themes=Object.fromEntries(videoThemes.map(theme=>[theme.id,theme]));
const abortError=()=>new DOMException('Voice production stopped.','AbortError');
function checkAbort(signal){if(signal?.aborted)throw signal.reason instanceof Error?signal.reason:abortError();}
function guardPreview(){if(globalThis.window?.BookWizPreview?.active)throw Error('Voice playback and exports stay outside the sample preview.');}
function rateOf(value=1){const rate=Number(value);if(!Number.isFinite(rate)||rate<.5||rate>2)throw Error('Choose a reading speed between 0.5× and 2×.');return rate;}
function sampleRateOf(value){const rate=Number(value);if(!Number.isInteger(rate)||rate<8000||rate>96000)throw Error('The voice returned an unsupported audio sample rate.');return rate;}
function pcmChunk(chunk,defaultSampleRate){const audio=chunk instanceof Float32Array?chunk:chunk?.audio??chunk?.pcm??chunk?.samples;if(!(audio instanceof Float32Array)||!audio.length)throw Error('The voice returned no playable PCM audio.');const sampleRate=sampleRateOf(chunk?.sampleRate??chunk?.sampling_rate??defaultSampleRate);if(audio.byteLength>voiceMediaLimits.maxPCMBytes)throw Error('This passage is too large. Produce a shorter passage.');return {audio,sampleRate,text:String(chunk?.text??''),rate:rateOf(chunk?.rate??1),chapterTitle:String(chunk?.chapterTitle??''),chapterIndex:Number.isInteger(chunk?.chapterIndex)?chunk.chapterIndex:null};}
function productionOf(input,options={}){
 const source=Array.isArray(input)?input:input?.chunks;if(!source?.length)throw Error('Generate a passage before exporting audio.');
 const rate=rateOf(options.rate??input?.rate??1),chunks=source.map(chunk=>pcmChunk(chunk,options.sampleRate??input?.sampleRate));
 let seconds=0,bytes=0;for(const chunk of chunks){seconds+=chunk.audio.length/chunk.sampleRate/chunk.rate;bytes+=chunk.audio.byteLength;}
 const duration=seconds/rate;if(duration>voiceMediaLimits.maxDuration||bytes>voiceMediaLimits.maxPCMBytes)throw Error('Keep each voice production under 30 minutes and 128 MB of source audio. Export longer books in shorter sections.');
 return {chunks,rate,duration,sampleRate:sampleRateOf(options.sampleRate??input?.sampleRate??chunks[0].sampleRate)};
}
function abortable(task,signal){checkAbort(signal);if(!signal)return Promise.resolve(task);return new Promise((resolve,reject)=>{const cancel=()=>{cleanup();reject(signal.reason instanceof Error?signal.reason:abortError());},cleanup=()=>signal.removeEventListener('abort',cancel);signal.addEventListener('abort',cancel,{once:true});Promise.resolve(task).then(value=>{cleanup();resolve(value);},error=>{cleanup();reject(error);});});}

export function productionChunks(text,max=240){
 const value=String(text??'').trim();if(!value)throw Error('Write a passage before creating narration.');if(value.length>voiceMediaLimits.maxTextLength)throw Error('Choose up to 50,000 characters and produce longer books in sections.');if(!Number.isInteger(max)||max<40||max>1200)throw Error('Choose a passage size between 40 and 1,200 characters.');
 const chunks=[];for(const sentence of value.match(/[^.!?。！？]+[.!?。！？]*|[.!?。！？]+/gu)||[]){let remaining=sentence.trim();while(remaining.length>max){let cut=remaining.lastIndexOf(' ',max);if(cut<max/3)cut=max;if(/[\uD800-\uDBFF]/.test(remaining[cut-1]))cut--;chunks.push(remaining.slice(0,cut).trim());remaining=remaining.slice(cut).trim();}if(remaining)chunks.push(remaining);}return chunks;
}

// Call unlock directly in the Play click handler, before awaiting model initialization.
export class PCMPlayer{
 constructor({onState=()=>{},onProgress=()=>{},AudioContextType=globalThis.AudioContext??globalThis.webkitAudioContext}={}){Object.assign(this,{onState,onProgress,AudioContextType});this.state='idle';this.token=0;this.pending=new Set();this.nextTime=0;this.paused=false;}
 notify(state,message=''){this.state=state;this.onState({state,message,queued:this.pending.size});}
 unlock(){guardPreview();if(!this.AudioContextType)throw Error('Audio playback is unavailable in this browser.');if(!this.context||this.context.state==='closed')this.context=new this.AudioContextType();const ready=this.context.resume();return Promise.resolve(ready);}
 enqueue(pcm,sampleRate,{signal,rate=1}={}){
  guardPreview();checkAbort(signal);const chunk=pcmChunk({audio:pcm,sampleRate}),speed=rateOf(rate);if(!this.context||this.context.state==='closed')throw Error('Tap Play to enable audio playback first.');
  const queued=[...this.pending].reduce((sum,item)=>sum+item.bytes,0);if(queued+chunk.audio.byteLength>voiceMediaLimits.maxPCMBytes)throw Error('The playback queue is full. Wait for the current passage to finish.');
  const context=this.context,token=this.token,buffer=context.createBuffer(1,chunk.audio.length,chunk.sampleRate);buffer.copyToChannel(chunk.audio,0);
  const source=context.createBufferSource();source.buffer=buffer;source.playbackRate.value=speed;source.connect(context.destination);
  let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});promise.catch(()=>{});
  const item={source,promise,resolve,reject,signal,cancel:null,done:false,bytes:chunk.audio.byteLength};
  const complete=error=>{if(item.done)return;item.done=true;source.onended=null;signal?.removeEventListener('abort',item.cancel);source.disconnect();source.buffer=null;this.pending.delete(item);if(error)reject(error);else{resolve();if(token===this.token){this.onProgress({completed:true,queued:this.pending.size});if(!this.pending.size&&!this.paused)this.notify('idle');}}};
  item.complete=complete;item.cancel=()=>this.stop(signal?.reason instanceof Error?signal.reason:abortError());signal?.addEventListener('abort',item.cancel,{once:true});source.onended=()=>complete();this.pending.add(item);
  const start=Math.max(context.currentTime+.015,this.nextTime);this.nextTime=start+chunk.audio.length/chunk.sampleRate/speed;
  try{source.start(start);if(this.paused){Promise.resolve(context.suspend()).catch(()=>{});this.notify('paused');}else this.notify('playing');}catch(error){complete(error);this.notify('error',error.message);}
  return promise;
 }
 pause(){this.paused=true;if(this.context)Promise.resolve(this.context.suspend()).catch(()=>{});this.notify('paused');}
 async resume(){guardPreview();if(!this.context)throw Error('Tap Play to enable audio playback first.');const token=this.token;await this.context.resume();if(token!==this.token)return;this.paused=false;this.notify(this.pending.size?'playing':'idle');}
 async finish(){const token=this.token;await Promise.all([...this.pending].map(item=>item.promise));if(token===this.token){this.nextTime=0;this.notify('idle');}}
 stop(reason=abortError()){this.token++;this.paused=false;this.nextTime=0;for(const item of [...this.pending]){item.source.onended=null;try{item.source.stop();}catch{}item.complete(reason);}this.notify('idle');}
 dispose(){this.stop();const context=this.context;this.context=null;return context?.close();}
}

// Synthesis runs one passage ahead of playback; only bounded PCM is kept for exports.
export async function collectProduction({text,chunks:provided,generate,signal,onProgress=()=>{},player,rate=1,maxDuration=voiceMediaLimits.maxDuration}={}){
 guardPreview();checkAbort(signal);if(typeof generate!=='function')throw Error('Choose a local narration engine first.');const passages=provided??productionChunks(text),speed=rateOf(rate);if(!Array.isArray(passages)||!passages.length)throw Error('Write a passage before creating narration.');
 const controller=new AbortController(),cancel=()=>{controller.abort(signal?.reason??abortError());player?.stop();};signal?.addEventListener('abort',cancel,{once:true});const chunks=[],playerToken=player?.token;let bytes=0,duration=0,previous=null;
 try{
  for(let index=0;index<passages.length;index++){
   checkAbort(controller.signal);onProgress({phase:'generating',index,total:passages.length,duration});
   const generated=await abortable(generate(String(passages[index]),controller.signal),controller.signal);checkAbort(controller.signal);if(player&&player.token!==playerToken)throw abortError();
   const chunk=pcmChunk(generated);chunk.text=String(passages[index]);bytes+=chunk.audio.byteLength;duration+=chunk.audio.length/chunk.sampleRate/speed;
   if(duration>Math.min(Number(maxDuration)||voiceMediaLimits.maxDuration,voiceMediaLimits.maxDuration)||bytes>voiceMediaLimits.maxPCMBytes)throw Error('Keep each voice production under 30 minutes and 128 MB of source audio. Produce a shorter section.');
   chunks.push(chunk);onProgress({phase:'generated',index,total:passages.length,duration});
   if(player){const playing=player.enqueue(chunk.audio,chunk.sampleRate,{signal:controller.signal,rate:speed});if(previous)await previous;previous=playing;}
  }
  if(previous)await previous;if(player)await player.finish();checkAbort(controller.signal);onProgress({phase:'complete',index:passages.length,total:passages.length,duration});
  return {chunks,sampleRate:chunks[0].sampleRate,rate:speed,duration};
 }catch(error){controller.abort(error);player?.stop();throw error;}finally{signal?.removeEventListener('abort',cancel);}
}

function stamp(seconds,separator=','){const ms=Math.max(0,Math.round(seconds*1000)),hours=Math.floor(ms/3600000),minutes=Math.floor(ms/60000)%60,whole=Math.floor(ms/1000)%60;return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(whole).padStart(2,'0')}${separator}${String(ms%1000).padStart(3,'0')}`;}
export function productionCaptions(input,options={}){
 const production=productionOf(input,options),cues=[];let elapsed=0;for(const chunk of production.chunks){const start=elapsed;elapsed+=chunk.audio.length/chunk.sampleRate/production.rate/chunk.rate;const text=chunk.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/\r?\n/g,' ').trim();cues.push({start,end:elapsed,text,chapterTitle:chunk.chapterTitle,chapterIndex:chunk.chapterIndex});}
 const srt=cues.map((cue,index)=>`${index+1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${cue.text}`).join('\n\n')+'\n',vtt='WEBVTT\n\n'+cues.map(cue=>`${stamp(cue.start,'.')} --> ${stamp(cue.end,'.')}\n${cue.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}`).join('\n\n')+'\n';return {cues,srt,vtt,duration:elapsed};
}
function audioPlan(input,options={}){const production=productionOf(input,options),sampleRate=production.sampleRate,frames=Math.round(production.duration*sampleRate);if(frames*4>voiceMediaLimits.maxPCMBytes||frames*2+44>voiceMediaLimits.maxExportBytes)throw Error('This audio export is too large. Produce a shorter section.');return {...production,frames,duration:frames/sampleRate};}
// Keep each mixing block bounded so video preparation can return control to the
// studio between blocks, including on browsers without scheduler.yield().
function* mixedSampleBlocks(plan,ambience,write){
 if(!['none','warm','rain'].includes(ambience))throw Error('Choose voice only, warm tones, or rain.');let output=0,elapsed=0,seed=91,rain=0;
 for(const chunk of plan.chunks){const end=Math.round((elapsed+chunk.audio.length/chunk.sampleRate/plan.rate/chunk.rate)*plan.sampleRate),count=end-output;
  for(let index=0;index<count;){const blockEnd=Math.min(count,index+65536);
   for(;index<blockEnd;index++,output++){
   const position=Math.min(chunk.audio.length-1,index*chunk.audio.length/count),left=Math.floor(position),fraction=position-left,a=Number.isFinite(chunk.audio[left])?chunk.audio[left]:0,b=Number.isFinite(chunk.audio[Math.min(left+1,chunk.audio.length-1)])?chunk.audio[Math.min(left+1,chunk.audio.length-1)]:0;
   let sample=a+(b-a)*fraction;if(ambience!=='none'){const t=output/plan.sampleRate,fade=Math.min(1,t/.5,Math.max(0,(plan.duration-t)/.5));let bed;if(ambience==='warm')bed=(Math.sin(2*Math.PI*130.81*t)+.5*Math.sin(2*Math.PI*196*t)+.3*Math.sin(2*Math.PI*261.63*t))*.006;else{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;rain=.86*rain+.14*((seed>>>0)/4294967296*2-1);bed=rain*.025;}sample=sample*.98+bed*fade;}write(output,Math.max(-1,Math.min(1,sample)));
   }yield output;
  }elapsed+=chunk.audio.length/chunk.sampleRate/plan.rate/chunk.rate;
 }
}
function mixedSamples(plan,ambience,write){for(const output of mixedSampleBlocks(plan,ambience,write)){} }
async function mixVideoSamples(plan,ambience,samples,signal){
 const yieldToControls=()=>typeof globalThis.scheduler?.yield==='function'?globalThis.scheduler.yield():new Promise(resolve=>setTimeout(resolve,0));
 checkAbort(signal);await yieldToControls();checkAbort(signal);
 for(const output of mixedSampleBlocks(plan,ambience,(index,sample)=>samples[index]=sample)){await yieldToControls();checkAbort(signal);}
}
export function encodeWAV(input,options={}){
 guardPreview();const plan=audioPlan(input,options),buffer=new ArrayBuffer(44+plan.frames*2),view=new DataView(buffer);for(const [offset,text]of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));
 view.setUint32(4,36+plan.frames*2,true);view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,plan.sampleRate,true);view.setUint32(28,plan.sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);view.setUint32(40,plan.frames*2,true);
 mixedSamples(plan,options.ambience??'none',(index,sample)=>view.setInt16(44+index*2,Math.round(sample*(sample<0?32768:32767)),true));return new Blob([buffer],{type:'audio/wav'});
}

export function supportedCaptionVideoType(Recorder=globalThis.MediaRecorder){if(typeof Recorder?.isTypeSupported!=='function')return null;for(const type of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/mp4','video/webm'])if(Recorder.isTypeSupported(type))return {mimeType:type,extension:type.includes('mp4')?'mp4':'webm'};return null;}
// A combined film is re-rendered from ordered PCM clips, never made by appending
// container bytes. Per-clip pace and visible chapter boundaries are retained.
export function combineProductions(clips,{title=''}={}){
 if(!Array.isArray(clips)||!clips.length)throw Error('Choose at least one saved chapter to combine.');
 const chunks=[],chapters=[],origins=[];let elapsed=0;
 clips.forEach((clip,index)=>{
  const source=clip.production??clip,part=productionOf(source),chapterTitle=String(clip.title||source.title||`Chapter ${index+1}`);
  chapters.push({index,title:chapterTitle,start:elapsed,end:elapsed+part.duration,clipId:clip.id??null});
  for(const chunk of part.chunks)chunks.push({...chunk,rate:chunk.rate*part.rate,chapterTitle,chapterIndex:index});
  elapsed+=part.duration;origins.push(source.provenance??clip.provenance??'unknown');
 });
 const result={chunks,rate:1,title:String(title||clips[0]?.bookTitle||'Collected chapters'),chapters,provenance:origins.every(value=>value==='local')?'local':origins.every(value=>value==='cloud')?'cloud':'mixed'};
 return {...result,...productionOf(result)};
}
function wrappedLines(context,text,width){
 const lines=[];let line='';
 for(const word of String(text).trim().split(/\s+/u)){
  if(!word)continue;
  if(context.measureText(word).width>width){
   if(line){lines.push(line);line='';}
   for(const letter of Array.from(word)){const next=line+letter;if(line&&context.measureText(next).width>width){lines.push(line);line=letter;}else line=next;}
  }else{const next=line?line+' '+word:word;if(line&&context.measureText(next).width>width){lines.push(line);line=word;}else line=next;}
 }
 if(line)lines.push(line);return lines;
}
function reducedMotion(){return (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false)||Boolean(globalThis.document?.documentElement?.classList?.contains('reduce-motion'));}
function dimensions(aspect){return aspect==='portrait'?[720,1280]:aspect==='square'?[900,900]:[960,540];}
function drawLogo(ctx,x,y,size,ink){
 if(!ctx.save||!ctx.beginPath){ctx.fillStyle=ink;ctx.fillText('W',x,y+size*.7);return;}
 // The exact folded-book polygons from the bundled BookWiz brand-symbol.svg.
 const polygons=[['#F5F0E6',[[12,18],[28,22.29],[32,33],[36,22.29],[52,18],[47,42],[35.75,47],[32,39],[28.25,47],[17,42]]],['#78BEC7',[[12,18],[28,22.29],[32,33],[28.25,47],[25,27],[17,23],[21.56,40],[17,42]]],['#EBA58D',[[52,18],[36,22.29],[32,33],[35.75,47],[39,27],[47,23],[42.44,40],[47,42]]]];
 ctx.save();ctx.translate(x,y);ctx.scale(size/40,size/40);ctx.translate(-12,-18);
 for(const[color,points]of polygons){ctx.fillStyle=color;ctx.beginPath();points.forEach(([a,b],i)=>i?ctx.lineTo(a,b):ctx.moveTo(a,b));ctx.closePath();ctx.fill();}ctx.restore();
}
function decorate(ctx,w,h,theme,time,moving){
 const pad=w*.065;ctx.fillStyle=theme.accent;ctx.globalAlpha=.12;
 if(!ctx.beginPath){ctx.fillRect(pad,h*.35,w-pad*2,h*.2);ctx.globalAlpha=1;return;}
 const phase=moving?time:0;
 const circle=(x,y,r)=>{ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();};
 switch(theme.layout){
  case 'editorial':ctx.fillRect(pad*.62,pad*2,2,h-pad*3);ctx.fillRect(pad,pad*1.9,w-pad*2,2);break;
  case 'botanical':for(let i=0;i<8;i++){const x=w-pad+Math.sin(i*.8)*pad;circle(x,h*.24+i*h*.07,pad*.6);}break;
  case 'horizon':circle(w*.8,h*.72,w*.28);ctx.fillRect(0,h*.8,w,h*.2);break;
  case 'waves':case 'ribbons':for(let j=0;j<4;j++){ctx.beginPath();for(let x=0;x<=w;x+=12){const y=h*(.68+j*.045)+Math.sin(x/w*Math.PI*3+j+phase*.35)*h*.05;x?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.lineTo(w,h);ctx.lineTo(0,h);ctx.fill();}break;
  case 'stars':for(let i=0;i<40;i++)circle((i*137.5)%w,(i*79.7)%h,1.3+(i%3)*.65);break;
  case 'frame':ctx.strokeStyle=theme.accent;ctx.lineWidth=2;ctx.strokeRect?.(pad*.45,pad*.45,w-pad*.9,h-pad*.9);break;
  case 'blocks':ctx.fillRect(w*.76,0,w*.24,h*.28);ctx.fillRect(0,h*.78,w*.22,h*.22);break;
  case 'arches':for(let i=0;i<3;i++){ctx.beginPath();ctx.arc(w*.85,h*.7,w*(.32-i*.07),Math.PI,0);ctx.lineTo(w,h);ctx.fill();}break;
  case 'card':ctx.fillRect(pad*.7,h*.23,w-pad*1.4,h*.53);break;
  case 'cinema':ctx.fillRect(0,0,w,h*.035);ctx.fillRect(0,h*.965,w,h*.035);break;
  default:circle(w*.9,h*.2,w*.23+Math.sin(phase*.4)*w*.015);
 }
 ctx.globalAlpha=1;
}
function drawCaption(context,canvas,production,cues,time,options={}){
 const theme=themes[options.theme]??themes.midnight,{width,height}=canvas,portrait=height>width,pad=width*.065;
 const moving=options.motion===true&&!reducedMotion(),animation=moving?options.animation??'fade':'none';
 context.globalAlpha=1;context.fillStyle=theme.background;context.fillRect(0,0,width,height);decorate(context,width,height,theme,time,moving);
 const logoSize=portrait?54:42;drawLogo(context,pad,pad*.65,logoSize,theme.ink);
 context.fillStyle=theme.ink;context.textAlign='left';context.font=`600 ${portrait?23:19}px sans-serif`;context.fillText('BookWiz',pad+logoSize+14,pad*.65+logoSize*.64);
 const title=String(options.title||production.title||'Your book'),titleY=pad*.65+logoSize+(portrait?48:30);
 context.fillStyle=theme.accent;context.font=`500 ${portrait?26:20}px sans-serif`;
 const heading=wrappedLines(context,title,width-pad*2).slice(0,portrait?3:2);heading.forEach((line,i)=>context.fillText(line,pad,titleY+i*(portrait?34:27)));
 const cue=cues.find(item=>time>=item.start&&time<item.end)??(time>=production.duration?cues.at(-1):cues[0]),chapter=cue?.chapterTitle;
 const subtitle=String(options.subtitle||'');if(subtitle){context.font=`400 ${portrait?18:14}px sans-serif`;context.fillStyle=theme.ink;context.fillText(wrappedLines(context,subtitle,width-pad*2)[0]??'',pad,titleY+heading.length*(portrait?34:27)+12);}
 const headerBottom=titleY+heading.length*(portrait?34:27)+(subtitle?26:0),footerTop=height-pad-44,bodyTop=Math.max(headerBottom+48,height*(portrait?.28:.34));
 if(chapter&&chapter!==title){context.font=`500 ${portrait?20:15}px sans-serif`;context.fillStyle=theme.accent;const name=wrappedLines(context,chapter,width-pad*2)[0]??'';context.fillText(name,pad,bodyTop-22);}
 let text=cue?.text??options.text??'Your words. A little wonder. A voice for every chapter.';
 const elapsed=Math.max(0,time-(cue?.start??0)),remaining=Math.max(0,(cue?.end??production.duration)-time);
 if(animation==='typewriter'){const words=text.split(/\s+/u);text=words.slice(0,Math.max(3,Math.ceil(elapsed*6))).join(' ');}
 let size=Math.max(22,Math.min(portrait?54:42,(portrait?48:40)*Math.max(.7,Math.min(1.4,Number(options.fontScale)||1)))),lines=[];
 const availableHeight=Math.max(40,footerTop-bodyTop-24),textWidth=width-pad*2;
 do{context.font=`400 ${size}px ${theme.layout==='blocks'||theme.layout==='card'?'sans-serif':'serif'}`;lines=wrappedLines(context,text,textWidth);if(lines.length*size*1.34<=availableHeight||size<=18)break;size-=1;}while(true);
 // The passage chunker bounds input; scale the remaining text if a hostile long word
 // still fills the frame rather than silently dropping any caption lines.
 if(lines.length*size*1.34>availableHeight){size=Math.max(8,availableHeight/(lines.length*1.34));context.font=`400 ${size}px serif`;lines=wrappedLines(context,text,textWidth);}
 let offsetX=0,offsetY=0;
 if(animation==='rise')offsetY=Math.max(0,1-elapsed/.6)*24;
 if(animation==='drift')offsetY=Math.sin(time*.7)*5;
 if(animation==='orbit'){offsetX=Math.sin(time*.45)*5;offsetY=Math.cos(time*.45)*3;}
 if(animation==='waves')offsetY=Math.sin(time*1.5)*4;
 context.globalAlpha=animation==='fade'?Math.min(1,Math.max(.08,elapsed/.35),Math.max(.08,remaining/.2)):animation==='pulse'?.88+.12*Math.sin(time*.8):1;
 context.fillStyle=theme.ink;context.textAlign=theme.layout==='editorial'?'left':'center';
 const lineHeight=size*1.34,start=bodyTop+(availableHeight-lines.length*lineHeight)/2+size+offsetY;
 lines.forEach((line,index)=>context.fillText(line,(theme.layout==='editorial'?pad:width/2)+offsetX,start+index*lineHeight));
 context.globalAlpha=1;context.fillStyle=theme.accent;context.globalAlpha=.24;context.fillRect(pad,height-pad-28,width-pad*2,3);context.globalAlpha=1;context.fillRect(pad,height-pad-28,(width-pad*2)*Math.min(1,time/Math.max(.001,production.duration)),3);
 context.fillStyle=theme.ink;context.textAlign='left';context.font=`400 ${portrait?16:13}px sans-serif`;
 const credit=production.provenance==='local'?'Made fully offline with BookWizOfficial · by muneebwanee':'Made with BookWizOfficial · by muneebwanee';
 wrappedLines(context,credit,width-pad*2).forEach((line,index)=>context.fillText(line,pad,height-pad+index*20));
}
// Pure visual preview. It does not initialize speech, perform downloads, or export media.
export function drawCaptionPreview(canvas,input={},options={}){
 const [width,height]=dimensions(options.aspect);canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d');if(!context)throw Error('Video preview is unavailable in this browser.');
 const production=input?.chunks?.length?productionOf(input):{duration:8,title:input.title,provenance:input.provenance};
 production.title=input.title;production.provenance=input.provenance;
 const cues=input?.chunks?.length?productionCaptions(input).cues:[{start:0,end:8,text:options.text||'Your words. A little wonder. A voice for every chapter.'}];
 const time=Math.max(0,Math.min(production.duration,Number(options.time)||0));drawCaption(context,canvas,production,cues,time,options);
 return{width,height,duration:production.duration};
}

// Recording uses the generated PCM track directly. No microphone, remote encoder, or helper.
async function recordCaptionVideo(input,{theme='midnight',ambience='none',motion=false,animation='fade',aspect='landscape',fontScale=1,title='',subtitle='',audioContext,signal,onProgress=()=>{},rate,sampleRate}={}){
 guardPreview();checkAbort(signal);const plan=audioPlan(input,{rate,sampleRate}),captions=productionCaptions(input,{rate:plan.rate}),format=supportedCaptionVideoType(),Context=globalThis.AudioContext??globalThis.webkitAudioContext;
 if(!format||(!Context&&!audioContext)||!globalThis.document)throw Error('Caption video is unavailable in this browser. Download WAV audio and captions instead.');
 plan.title=title||input?.title||'Your book';plan.provenance=input?.provenance;const visual={theme,motion,animation,title:plan.title,subtitle,aspect,fontScale};
 const canvas=document.createElement('canvas');[canvas.width,canvas.height]=dimensions(aspect);const drawing=canvas.getContext('2d');if(!drawing||typeof canvas.captureStream!=='function')throw Error('Canvas video is unavailable here. Download WAV audio and captions instead.');
 const context=audioContext??new Context(),ready=context.resume();let stream,recorder,source,timer,frameTimer,settled=false,stopError=null;const pieces=[];let bytes=0;
 const clean=()=>{clearTimeout(timer);if(frameTimer)clearTimeout(frameTimer);signal?.removeEventListener('abort',cancel);if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();source.buffer=null;}for(const track of stream?.getTracks()??[])track.stop();if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch{}if(context.state!=='closed')Promise.resolve(context.close()).catch(()=>{});canvas.width=canvas.height=0;};
 let rejectRecording;const cancel=()=>{stopError=signal?.reason instanceof Error?signal.reason:abortError();if(recorder?.state!=='inactive')try{recorder.stop();}catch{}rejectRecording?.(stopError);};
 signal?.addEventListener('abort',cancel,{once:true});
 try{
  const enabled=Promise.race([ready,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Tap Make video again to enable audio playback.')),10000);})]);await abortable(enabled,signal);clearTimeout(timer);checkAbort(signal);if(context.state!=='running')throw Error('Tap Make video again to enable audio playback.');
  const buffer=context.createBuffer(1,plan.frames,plan.sampleRate),samples=buffer.getChannelData(0);onProgress({phase:'preparing',elapsed:0,duration:plan.duration,progress:0});await mixVideoSamples(plan,ambience,samples,signal);
  const destination=context.createMediaStreamDestination();drawCaption(drawing,canvas,plan,captions.cues,0,{...visual,motion:false});const video=canvas.captureStream(24);stream=new MediaStream([...video.getVideoTracks(),...destination.stream.getAudioTracks()]);
  recorder=new MediaRecorder(stream,{mimeType:format.mimeType,videoBitsPerSecond:Math.max(160000,Math.min(1400000,Math.floor(voiceMediaLimits.maxExportBytes*8*.85/Math.max(1,plan.duration))-64000)),audioBitsPerSecond:64000});source=context.createBufferSource();source.buffer=buffer;source.connect(destination);const start=context.currentTime+.08;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  const recorded=new Promise((resolve,reject)=>{
   rejectRecording=reject;recorder.ondataavailable=event=>{if(event.data?.size){bytes+=event.data.size;if(bytes>voiceMediaLimits.maxExportBytes){stopError=Error('This video exceeds 64 MB. Produce a shorter section.');if(recorder.state!=='inactive')recorder.stop();}else pieces.push(event.data);}};
   recorder.onerror=event=>{stopError=event.error??Error('The browser could not record this video.');if(recorder.state!=='inactive')recorder.stop();else reject(stopError);};
   // Native file bridges parse a Data URL at its first comma; keep codec lists out of Blob.type.
   recorder.onstop=()=>{settled=true;if(stopError)reject(stopError);else if(!pieces.length)reject(Error('The browser returned no video. Download WAV audio and captions instead.'));else resolve(new Blob(pieces,{type:(recorder.mimeType||format.mimeType).split(';')[0]}));};
   source.onended=()=>{drawCaption(drawing,canvas,plan,captions.cues,plan.duration,{...visual,motion:false});if(recorder.state!=='inactive')recorder.stop();};
   const frame=()=>{if(settled||signal?.aborted)return;const elapsed=Math.max(0,Math.min(plan.duration,context.currentTime-start));drawCaption(drawing,canvas,plan,captions.cues,elapsed,{...visual,motion:motion&&!reduced});onProgress({phase:'recording',elapsed,duration:plan.duration,progress:elapsed/plan.duration});frameTimer=setTimeout(frame,1000/24);};
   recorder.start(1000);source.start(start);frame();timer=setTimeout(()=>{stopError=Error('Video recording did not finish. Keep BookWiz running and try a shorter passage.');if(recorder.state!=='inactive')recorder.stop();else reject(stopError);},plan.duration*1000+15000);
  });
  const blob=await recorded;checkAbort(signal);onProgress({phase:'complete',elapsed:plan.duration,duration:plan.duration,progress:1});const mimeType=blob.type;return {blob,mimeType,extension:mimeType.includes('mp4')?'mp4':'webm',duration:plan.duration};
 }finally{settled=true;clean();}
}

// An already unlocked context may be reserved in the original click handler while
// narration is prepared. Ownership transfers here; even preflight failures close it.
export async function renderCaptionVideo(input,options={}){
 try{return await recordCaptionVideo(input,options);}
 finally{if(options.audioContext&&options.audioContext.state!=='closed')try{await options.audioContext.close();}catch{}}
}
