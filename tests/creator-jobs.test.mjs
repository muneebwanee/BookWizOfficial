import {test} from 'node:test';
import assert from 'node:assert/strict';
import {CreatorJobs} from '../dist/creator-jobs.js';
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function deferred(){let resolve,reject;const promise=new Promise((yes,no)=>{resolve=yes;reject=no;});return{promise,resolve,reject};}

test('jobs run sequentially after view subscribers leave and broadcast only immutable metadata',async()=>{
 const first=deferred(),started=[],completed=[],events=[];
 const queue=new CreatorJobs({onComplete:(job,result)=>completed.push({job,result})});
 const unsubscribe=queue.subscribe(jobs=>events.push(jobs));
 const audio={blob:new Blob(['private audio']),key:'never broadcast'};
 const id=queue.enqueue({title:'Chapter one',run:async({progress})=>{started.push(1);progress({fraction:.4,message:'Reading chapter one'});return first.promise;}});
 const second=queue.enqueue({title:'Chapter two',run:async()=>{started.push(2);return 'finished';}});
 await tick();assert.deepEqual(started,[1]);assert.equal(queue.get(id).state,'running');unsubscribe();first.resolve(audio);await tick();await tick();
 assert.deepEqual(started,[1,2]);assert.equal(queue.get(id).state,'completed');assert.equal(queue.get(second).state,'completed');assert.equal(completed.length,2);assert.equal(queue.getResult(id),audio);
 for(const jobs of events){assert.ok(Object.isFrozen(jobs));for(const job of jobs){assert.ok(Object.isFrozen(job));assert.equal('blob'in job,false);assert.equal('result'in job,false);assert.equal('run'in job,false);assert.equal('controller'in job,false);}}
 assert.throws(()=>queue.get(id).state='queued',TypeError);assert.doesNotMatch(JSON.stringify(events),/never broadcast|private audio/);
});
test('queued cancellation prevents execution; active cancellation discards late results and waits for cleanup',async()=>{
 const gate=deferred(),started=[],completed=[];let signal,lateProgress;
 const queue=new CreatorJobs({onComplete:job=>completed.push(job.id)});
 const first=queue.enqueue({run:async context=>{signal=context.signal;lateProgress=context.progress;started.push('first');return gate.promise;}});
 const removed=queue.enqueue({run:async()=>{started.push('never');}});
 const next=queue.enqueue({run:async()=>{started.push('next');return 'next';}});
 await tick();assert.equal(queue.cancel(removed),true);assert.equal(queue.cancel(first),true);assert.equal(signal.aborted,true);
 lateProgress({fraction:1,message:'This late progress must be ignored'});await tick();assert.deepEqual(started,['first']);assert.equal(queue.get(first).state,'cancelled');assert.equal(queue.get(first).message,'Cancelled');
 assert.equal(queue.clearFinished(),1,'cancelled active execution is retained until its cleanup finishes');gate.resolve('discarded audio');await tick();await tick();
 assert.deepEqual(started,['first','next']);assert.equal(queue.getResult(first),undefined);assert.deepEqual(completed,[next]);assert.equal(queue.cancel(first),false);
});
test('failure reports once, does not stop the queue, and notifier/subscriber errors are contained',async()=>{
 const errors=[],done=[];const queue=new CreatorJobs({onError:(job,error)=>{errors.push({job,error});throw Error('notification failed');},onComplete:job=>{done.push(job.id);return Promise.reject(Error('notification failed'));}});
 queue.subscribe(()=>{throw Error('view disposed');});
 const expected=Error('Provider returned sk-privatecredential123');const bad=queue.enqueue({run:async()=>{throw expected;}}),good=queue.enqueue({run:async()=>42});
 await tick();await tick();assert.equal(errors.length,1);assert.equal(errors[0].error,expected);assert.equal(queue.get(bad).state,'error');assert.doesNotMatch(JSON.stringify(queue.list()),/privatecredential/);assert.deepEqual(done,[good]);assert.equal(queue.getResult(good),42);
});
test('progress stays bounded and monotonic; finished jobs can be cleared to free the queue',async()=>{
 const gate=deferred();const queue=new CreatorJobs({maxJobs:1});
 const id=queue.enqueue({title:'A title',run:async({progress})=>{progress({fraction:.8});progress({fraction:-5});progress({fraction:NaN});progress({message:'Bearer secret-token-123'});return gate.promise;}});
 assert.throws(()=>queue.enqueue({run:async()=>{}}),/queue is full/);await tick();assert.equal(queue.get(id).fraction,.8);assert.equal(queue.get(id).message,'Bearer [redacted]');
 gate.resolve();await tick();assert.equal(queue.get(id).fraction,1);assert.equal(queue.clearFinished(),1);assert.equal(queue.get(id),null);assert.equal(queue.list().length,0);
 const reused=queue.enqueue({id,run:async()=>{}});assert.equal(reused,id);await tick();
});
test('preview guards reject before any job starts or queue notification',async()=>{
 const previous=globalThis.window;
 try{
  for(const window of [{BookWizPreview:{active:true}},{BookWizPreview:{blocked:true}},{location:{search:'?bookwizPreview=1'}}]){
   globalThis.window=window;let runs=0;const queue=new CreatorJobs();assert.throws(()=>queue.enqueue({run:async()=>runs++}),/outside the sample preview/);await tick();assert.equal(runs,0);assert.equal(queue.list().length,0);
  }
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});

test('a subscriber may cancel a newly running job before its executor is entered',async()=>{
 let runs=0;const queue=new CreatorJobs();queue.subscribe(jobs=>{for(const job of jobs)if(job.state==='running')queue.cancel(job.id);});
 const id=queue.enqueue({run:async()=>runs++});await tick();assert.equal(runs,0);assert.equal(queue.get(id).state,'cancelled');
});
