// Speech, rather than a conversational model, keeps narration tied to supplied text.
import {studioVoices} from './narration.js';
const aborted=()=>new DOMException('Narration stopped.','AbortError');
export async function* streamCloudVoice(connection,key,text,voice,{signal,fetcher=globalThis.fetch,timeout=90000}={}){
 if(globalThis.window?.BookWizPreview?.active)throw Error('Voice generation stays outside the sample preview.');
 if(!studioVoices.includes(voice))throw Error('Choose an available Studio voice.');
 if(signal?.aborted)throw aborted();
 const controller=new AbortController(),cancel=()=>controller.abort();signal?.addEventListener('abort',cancel,{once:true});let timer,reader,complete=false;
 const wait=async promise=>{let timedOut=false;timer=setTimeout(()=>{timedOut=true;controller.abort();},timeout);try{return await promise;}catch(error){if(timedOut)throw Error('The speech service stopped responding. Try a short passage again.');throw error;}finally{clearTimeout(timer);}};
 try{
  const response=await wait(fetcher(connection.endpoint.replace(/\/$/,'')+'/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({model:'gpt-4o-mini-tts',voice,input:text,response_format:'pcm',stream_format:'audio',instructions:'Read this exact text as an audiobook. Keep every word, name and sentence; do not summarize or add commentary. Use natural phrasing and restrained emotion.'}),signal:controller.signal}));
  if(!response.ok)throw Error(response.status===401||response.status===403?'This key cannot use OpenAI speech. Check audio-model access.':response.status===429?'OpenAI speech reached its rate or credit limit. Try again later.':'The speech service could not read this passage.');
  const type=response.headers?.get?.('content-type')||'';
  if(/json|text\/|audio\/(mpeg|wav|x-wav)/i.test(type))throw Error('This speech endpoint did not return streaming PCM. Use an OpenAI speech-compatible connection.');
  if(!response.body?.getReader)throw Error('Streaming audio is unavailable in this connection. Try a device voice.');
  reader=response.body.getReader();let pending=-1,total=0;
  while(true){if(signal?.aborted)throw aborted();const{done,value}=await wait(reader.read());if(done){complete=true;break;}if(!value?.length)continue;total+=value.length;if(total>24_000*2*180)throw Error('This passage exceeded the audio limit. Choose a shorter passage.');
   const bytes=value instanceof Uint8Array?value:new Uint8Array(value),count=Math.floor((bytes.length+(pending<0?0:1))/2),audio=new Float32Array(count);let i=0,n=0;
   if(pending>=0&&bytes.length){let sample=pending|(bytes[i++]<<8);if(sample&0x8000)sample-=65536;audio[n++]=sample/32768;pending=-1;}
   for(;i+1<bytes.length;i+=2){let sample=bytes[i]|(bytes[i+1]<<8);if(sample&0x8000)sample-=65536;audio[n++]=sample/32768;}
   if(i<bytes.length)pending=bytes[i];if(audio.length)yield{audio,sampleRate:24000};
  }
  if(pending>=0)throw Error('The speech stream ended with an incomplete audio sample. Try the passage again.');
  if(!total)throw Error('The speech service returned no audio.');
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel);if(!complete){controller.abort();try{await reader?.cancel();}catch{}}reader?.releaseLock?.();}
}
