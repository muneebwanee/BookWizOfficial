// Audio and export tools shared by the in-app voice studio. No network or microphone access.
export const voiceMediaLimits=Object.freeze({maxDuration:600,maxPCMBytes:64*1024*1024,maxExportBytes:64*1024*1024,maxTextLength:50000});
const themes={midnight:{background:'#171b26',ink:'#eeece7',accent:'#a6bad7'},paper:{background:'#eee7d8',ink:'#2b2925',accent:'#826c51'},forest:{background:'#142e29',ink:'#eeece7',accent:'#a5c9b2'}};
const abortError=()=>new DOMException('Voice production stopped.','AbortError');
function checkAbort(signal){if(signal?.aborted)throw signal.reason instanceof Error?signal.reason:abortError();}
function guardPreview(){if(globalThis.window?.BookWizPreview?.active)throw Error('Voice playback and exports stay outside the sample preview.');}
function rateOf(value=1){const rate=Number(value);if(!Number.isFinite(rate)||rate<.5||rate>2)throw Error('Choose a reading speed between 0.5× and 2×.');return rate;}
function sampleRateOf(value){const rate=Number(value);if(!Number.isInteger(rate)||rate<8000||rate>96000)throw Error('The voice returned an unsupported audio sample rate.');return rate;}
function pcmChunk(chunk,defaultSampleRate){const audio=chunk instanceof Float32Array?chunk:chunk?.audio??chunk?.pcm??chunk?.samples;if(!(audio instanceof Float32Array)||!audio.length)throw Error('The voice returned no playable PCM audio.');const sampleRate=sampleRateOf(chunk?.sampleRate??chunk?.sampling_rate??defaultSampleRate);if(audio.byteLength>voiceMediaLimits.maxPCMBytes)throw Error('This passage is too large. Produce a shorter passage.');return {audio,sampleRate,text:String(chunk?.text??'')};}
function productionOf(input,options={}){
 const source=Array.isArray(input)?input:input?.chunks;if(!source?.length)throw Error('Generate a passage before exporting audio.');
 const rate=rateOf(options.rate??input?.rate??1),chunks=source.map(chunk=>pcmChunk(chunk,options.sampleRate??input?.sampleRate));
 let seconds=0,bytes=0;for(const chunk of chunks){seconds+=chunk.audio.length/chunk.sampleRate;bytes+=chunk.audio.byteLength;}
 const duration=seconds/rate;if(duration>voiceMediaLimits.maxDuration||bytes>voiceMediaLimits.maxPCMBytes)throw Error('Keep each voice production under 10 minutes and 64 MB. Export longer books in shorter sections.');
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
   if(duration>Math.min(Number(maxDuration)||voiceMediaLimits.maxDuration,voiceMediaLimits.maxDuration)||bytes>voiceMediaLimits.maxPCMBytes)throw Error('Keep each voice production under 10 minutes and 64 MB. Produce a shorter section.');
   chunks.push(chunk);onProgress({phase:'generated',index,total:passages.length,duration});
   if(player){const playing=player.enqueue(chunk.audio,chunk.sampleRate,{signal:controller.signal,rate:speed});if(previous)await previous;previous=playing;}
  }
  if(previous)await previous;if(player)await player.finish();checkAbort(controller.signal);onProgress({phase:'complete',index:passages.length,total:passages.length,duration});
  return {chunks,sampleRate:chunks[0].sampleRate,rate:speed,duration};
 }catch(error){controller.abort(error);player?.stop();throw error;}finally{signal?.removeEventListener('abort',cancel);}
}

function stamp(seconds,separator=','){const ms=Math.max(0,Math.round(seconds*1000)),hours=Math.floor(ms/3600000),minutes=Math.floor(ms/60000)%60,whole=Math.floor(ms/1000)%60;return `${String(hours).padStart(2,'0')}:${String(minutes).padStart(2,'0')}:${String(whole).padStart(2,'0')}${separator}${String(ms%1000).padStart(3,'0')}`;}
export function productionCaptions(input,options={}){
 const production=productionOf(input,options),cues=[];let elapsed=0;for(const chunk of production.chunks){const start=elapsed;elapsed+=chunk.audio.length/chunk.sampleRate/production.rate;const text=chunk.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').replace(/\r?\n/g,' ').trim();cues.push({start,end:elapsed,text});}
 const srt=cues.map((cue,index)=>`${index+1}\n${stamp(cue.start)} --> ${stamp(cue.end)}\n${cue.text}`).join('\n\n')+'\n',vtt='WEBVTT\n\n'+cues.map(cue=>`${stamp(cue.start,'.')} --> ${stamp(cue.end,'.')}\n${cue.text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')}`).join('\n\n')+'\n';return {cues,srt,vtt,duration:elapsed};
}
function audioPlan(input,options={}){const production=productionOf(input,options),sampleRate=production.sampleRate,frames=Math.round(production.duration*sampleRate);if(frames*4>voiceMediaLimits.maxPCMBytes||frames*2+44>voiceMediaLimits.maxExportBytes)throw Error('This audio export is too large. Produce a shorter section.');return {...production,frames,duration:frames/sampleRate};}
function mixedSamples(plan,ambience,write){
 if(!['none','warm','rain'].includes(ambience))throw Error('Choose voice only, warm tones, or rain.');let output=0,elapsed=0,seed=91,rain=0;
 for(const chunk of plan.chunks){const end=Math.round((elapsed+chunk.audio.length/chunk.sampleRate/plan.rate)*plan.sampleRate),count=end-output;
  for(let index=0;index<count;index++,output++){
   const position=Math.min(chunk.audio.length-1,index*chunk.audio.length/count),left=Math.floor(position),fraction=position-left,a=Number.isFinite(chunk.audio[left])?chunk.audio[left]:0,b=Number.isFinite(chunk.audio[Math.min(left+1,chunk.audio.length-1)])?chunk.audio[Math.min(left+1,chunk.audio.length-1)]:0;
   let sample=a+(b-a)*fraction;if(ambience!=='none'){const t=output/plan.sampleRate,fade=Math.min(1,t/.5,Math.max(0,(plan.duration-t)/.5));let bed;if(ambience==='warm')bed=(Math.sin(2*Math.PI*130.81*t)+.5*Math.sin(2*Math.PI*196*t)+.3*Math.sin(2*Math.PI*261.63*t))*.006;else{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;rain=.86*rain+.14*((seed>>>0)/4294967296*2-1);bed=rain*.025;}sample=sample*.98+bed*fade;}write(output,Math.max(-1,Math.min(1,sample)));
  }elapsed+=chunk.audio.length/chunk.sampleRate/plan.rate;
 }
}
export function encodeWAV(input,options={}){
 guardPreview();const plan=audioPlan(input,options),buffer=new ArrayBuffer(44+plan.frames*2),view=new DataView(buffer);for(const [offset,text]of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])for(let i=0;i<text.length;i++)view.setUint8(offset+i,text.charCodeAt(i));
 view.setUint32(4,36+plan.frames*2,true);view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);view.setUint32(24,plan.sampleRate,true);view.setUint32(28,plan.sampleRate*2,true);view.setUint16(32,2,true);view.setUint16(34,16,true);view.setUint32(40,plan.frames*2,true);
 mixedSamples(plan,options.ambience??'none',(index,sample)=>view.setInt16(44+index*2,Math.round(sample*(sample<0?32768:32767)),true));return new Blob([buffer],{type:'audio/wav'});
}

export function supportedCaptionVideoType(Recorder=globalThis.MediaRecorder){if(typeof Recorder?.isTypeSupported!=='function')return null;for(const type of ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/webm;codecs=vp8,opus','video/webm;codecs=vp9,opus','video/mp4','video/webm'])if(Recorder.isTypeSupported(type))return {mimeType:type,extension:type.includes('mp4')?'mp4':'webm'};return null;}
function wrappedLines(context,text,width){const lines=[];let line='';for(const word of String(text).split(/\s+/)){const next=line?line+' '+word:word;if(context.measureText(next).width>width&&line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines;}
function drawCaption(context,canvas,production,cues,time,{theme,motion,title}){
 const colors=themes[theme]??themes.midnight,{width,height}=canvas;context.fillStyle=colors.background;context.fillRect(0,0,width,height);context.fillStyle=colors.accent;context.font='500 18px sans-serif';context.textAlign='left';context.fillText('BOOKWIZ · NARRATED PAGES',64,63);context.font='400 20px sans-serif';const label=wrappedLines(context,title||'A voice for your pages',width-128)[0]||'';context.fillText(label,64,100);
 const cue=cues.find(item=>time>=item.start&&time<item.end)??(time>=production.duration?cues.at(-1):null);context.fillStyle=colors.ink;context.textAlign='center';let size=42,lines=[];do{context.font=`400 ${size}px serif`;lines=wrappedLines(context,cue?.text??'',width-160);if(lines.length*size*1.35<height-235||size<=24)break;size-=2;}while(true);
 const offset=motion?Math.sin(time*.6)*3:0,start=(height-lines.length*size*1.35)/2+size+offset;lines.forEach((line,index)=>context.fillText(line,width/2,start+index*size*1.35));
 context.fillStyle=colors.accent;context.globalAlpha=.22;context.fillRect(64,height-58,width-128,3);context.globalAlpha=1;context.fillRect(64,height-58,(width-128)*Math.min(1,time/Math.max(.001,production.duration)),3);context.textAlign='left';context.font='400 16px sans-serif';context.fillText('AI-generated narration · Passage captions',64,height-25);
}

// Recording uses the generated PCM track directly. No microphone, remote encoder, or helper.
export async function renderCaptionVideo(input,{theme='midnight',ambience='none',motion=false,title='',signal,onProgress=()=>{},rate,sampleRate}={}){
 guardPreview();checkAbort(signal);const plan=audioPlan(input,{rate,sampleRate}),captions=productionCaptions(input,{rate:plan.rate}),format=supportedCaptionVideoType(),Context=globalThis.AudioContext??globalThis.webkitAudioContext;
 if(!format||!Context||!globalThis.document)throw Error('Caption video is unavailable in this browser. Download WAV audio and captions instead.');
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=540;const drawing=canvas.getContext('2d');if(!drawing||typeof canvas.captureStream!=='function')throw Error('Canvas video is unavailable here. Download WAV audio and captions instead.');
 const context=new Context(),ready=context.resume();let stream,recorder,source,timer,animation,settled=false,stopError=null;const pieces=[];let bytes=0;
 const clean=()=>{clearTimeout(timer);if(animation)cancelAnimationFrame(animation);signal?.removeEventListener('abort',cancel);if(source){source.onended=null;try{source.stop();}catch{}source.disconnect();source.buffer=null;}for(const track of stream?.getTracks()??[])track.stop();if(recorder&&recorder.state!=='inactive')try{recorder.stop();}catch{}if(context.state!=='closed')Promise.resolve(context.close()).catch(()=>{});canvas.width=canvas.height=0;};
 let rejectRecording;const cancel=()=>{stopError=signal?.reason instanceof Error?signal.reason:abortError();if(recorder?.state!=='inactive')try{recorder.stop();}catch{}rejectRecording?.(stopError);};
 signal?.addEventListener('abort',cancel,{once:true});
 try{
  const enabled=Promise.race([ready,new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Tap Make video again to enable audio playback.')),10000);})]);await abortable(enabled,signal);clearTimeout(timer);checkAbort(signal);if(context.state!=='running')throw Error('Tap Make video again to enable audio playback.');
  const buffer=context.createBuffer(1,plan.frames,plan.sampleRate),samples=buffer.getChannelData(0);mixedSamples(plan,ambience,(index,sample)=>samples[index]=sample);
  const destination=context.createMediaStreamDestination();drawCaption(drawing,canvas,plan,captions.cues,0,{theme,motion:false,title});const video=canvas.captureStream(24);stream=new MediaStream([...video.getVideoTracks(),...destination.stream.getAudioTracks()]);
  recorder=new MediaRecorder(stream,{mimeType:format.mimeType,videoBitsPerSecond:1400000,audioBitsPerSecond:96000});source=context.createBufferSource();source.buffer=buffer;source.connect(destination);const start=context.currentTime+.08;
  const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches??false;
  const recorded=new Promise((resolve,reject)=>{
   rejectRecording=reject;recorder.ondataavailable=event=>{if(event.data?.size){bytes+=event.data.size;if(bytes>voiceMediaLimits.maxExportBytes){stopError=Error('This video exceeds 64 MB. Produce a shorter section.');if(recorder.state!=='inactive')recorder.stop();}else pieces.push(event.data);}};
   recorder.onerror=event=>{stopError=event.error??Error('The browser could not record this video.');if(recorder.state!=='inactive')recorder.stop();else reject(stopError);};
   // Native file bridges parse a Data URL at its first comma; keep codec lists out of Blob.type.
   recorder.onstop=()=>{settled=true;if(stopError)reject(stopError);else if(!pieces.length)reject(Error('The browser returned no video. Download WAV audio and captions instead.'));else resolve(new Blob(pieces,{type:(recorder.mimeType||format.mimeType).split(';')[0]}));};
   source.onended=()=>{drawCaption(drawing,canvas,plan,captions.cues,plan.duration,{theme,motion:false,title});if(recorder.state!=='inactive')recorder.stop();};
   const frame=()=>{if(settled||signal?.aborted)return;const elapsed=Math.max(0,Math.min(plan.duration,context.currentTime-start));drawCaption(drawing,canvas,plan,captions.cues,elapsed,{theme,motion:motion&&!reduced,title});onProgress({phase:'recording',elapsed,duration:plan.duration,progress:elapsed/plan.duration});animation=requestAnimationFrame(frame);};
   recorder.start(1000);source.start(start);frame();timer=setTimeout(()=>{stopError=Error('Video recording did not finish. Keep the studio open and try a shorter passage.');if(recorder.state!=='inactive')recorder.stop();else reject(stopError);},plan.duration*1000+15000);
  });
  const blob=await recorded;checkAbort(signal);onProgress({phase:'complete',elapsed:plan.duration,duration:plan.duration,progress:1});const mimeType=blob.type;return {blob,mimeType,extension:mimeType.includes('mp4')?'mp4':'webm',duration:plan.duration};
 }finally{settled=true;clean();}
}
