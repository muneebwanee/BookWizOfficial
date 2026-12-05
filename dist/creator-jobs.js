// In-app production queue. It outlives views, not a closed app or an OS-suspended tab.
const terminal=new Set(['completed','error','cancelled']);
const cancelled=()=>new DOMException('Production cancelled.','AbortError');
function text(value,max=240){return String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/Bearer\s+[^\s]+/gi,'Bearer [redacted]').replace(/\bsk-[a-zA-Z0-9_-]{8,}/g,'[redacted]').slice(0,max).trim();}
function guardPreview(){
 const host=globalThis.window??globalThis;
 let preview=host.BookWizPreview?.active||host.BookWizPreview?.blocked;
 try{preview||=new URLSearchParams(host.location?.search??'').get('bookwizPreview')==='1';}catch{}
 if(preview)throw Error('Production jobs stay outside the sample preview. Open your writing room to create audio or video.');
}
function call(callback,...args){try{return Promise.resolve(callback?.(...args)).catch(()=>{});}catch{return Promise.resolve();}}

export class CreatorJobs{
 #jobs=new Map();#listeners=new Set();#active=null;#scheduled=false;#sequence=0;
 constructor({onComplete=()=>{},onError=()=>{},maxJobs=50}={}){
  if(!Number.isInteger(maxJobs)||maxJobs<1||maxJobs>200)throw Error('Choose a production queue size between 1 and 200.');
  this.onComplete=onComplete;this.onError=onError;this.maxJobs=maxJobs;
 }
 #snapshot(job){
  if(!job)return null;
  return Object.freeze({id:job.id,kind:job.kind,title:job.title,state:job.state,fraction:job.fraction,message:job.message,created:job.created,started:job.started,finished:job.finished,...(job.error?{error:job.error}:{})});
 }
 get(id){return this.#snapshot(this.#jobs.get(id));}
 list(){return Object.freeze([...this.#jobs.values()].map(job=>this.#snapshot(job)));}
 // Deliberate result access; metadata subscriptions never carry audio, keys or blobs.
 getResult(id){const job=this.#jobs.get(id);return job?.state==='completed'?job.result:undefined;}
 subscribe(listener){
  if(typeof listener!=='function')throw TypeError('A production subscriber must be a function.');
  this.#listeners.add(listener);void call(listener,this.list());return()=>this.#listeners.delete(listener);
 }
 #emit(){const snapshots=this.list();for(const listener of this.#listeners)void call(listener,snapshots);}
 #schedule(){if(this.#scheduled||this.#active)return;this.#scheduled=true;queueMicrotask(()=>{this.#scheduled=false;void this.#drain();});}
 enqueue({id,kind='audio',title='Untitled production',run}={}){
  guardPreview();if(typeof run!=='function')throw TypeError('A production needs a run function.');
  if(this.#jobs.size>=this.maxJobs)throw Error('The production queue is full. Clear finished jobs before adding more.');
  const key=id??`creation-${Date.now().toString(36)}-${(++this.#sequence).toString(36)}`;
  if(typeof key!=='string'||!key||key.length>100||!/^[a-zA-Z0-9_.:-]+$/.test(key))throw Error('Use a valid production id.');
  if(this.#jobs.has(key))throw Error('A production with that id already exists.');
  const job={id:key,kind:text(kind,32)||'audio',title:text(title,160)||'Untitled production',state:'queued',fraction:0,message:'Waiting to start',created:Date.now(),started:null,finished:null,run,controller:new AbortController(),result:undefined,error:''};
  this.#jobs.set(key,job);this.#emit();this.#schedule();return key;
 }
 cancel(id){
  const job=this.#jobs.get(id);if(!job||terminal.has(job.state))return false;
  job.state='cancelled';job.finished=Date.now();job.message='Cancelled';job.run=this.#active===job?job.run:null;
  job.controller.abort(cancelled());job.result=undefined;this.#emit();this.#schedule();return true;
 }
 clearFinished(){
  let count=0;for(const[id,job]of this.#jobs)if(terminal.has(job.state)&&job!==this.#active){this.#jobs.delete(id);count++;}
  if(count)this.#emit();return count;
 }
 async #drain(){
  if(this.#active)return;
  const job=[...this.#jobs.values()].find(job=>job.state==='queued');if(!job)return;
  this.#active=job;job.state='running';job.started=Date.now();job.message='Starting';this.#emit();
  const progress=({fraction,message}={})=>{
   if(job!==this.#active||job.state!=='running'||job.controller.signal.aborted)return;
   if(Number.isFinite(fraction))job.fraction=Math.max(job.fraction,Math.min(1,Math.max(0,fraction)));
   if(message!==undefined)job.message=text(message);this.#emit();
  };
  try{
   if(job.state==='cancelled'||job.controller.signal.aborted)return;
   const result=await job.run({signal:job.controller.signal,progress});
   if(job.state==='cancelled'||job.controller.signal.aborted)return;
   job.result=result;job.state='completed';job.finished=Date.now();job.fraction=1;job.message='Ready';this.#emit();
   await call(this.onComplete,this.#snapshot(job),result);
  }catch(error){
   if(job.state==='cancelled'||job.controller.signal.aborted)return;
   job.state='error';job.finished=Date.now();job.error='Production failed. Open the studio to retry.';job.message=job.error;this.#emit();
   await call(this.onError,this.#snapshot(job),error);
  }finally{
   job.run=null;this.#active=null;this.#schedule();
  }
 }
}
