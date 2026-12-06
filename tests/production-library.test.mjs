import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createProductionLibrary} from '../dist/production-library.js';
import {createPreviewServer} from '../tools/preview.mjs';
const record=(overrides={})=>({kind:'audio',bookId:'book-one',chapterId:'chapter-one',title:'A saved chapter',duration:1,provenance:'local',blob:new Blob(['narration'],{type:'audio/wav'}),production:{chunks:[{audio:new Float32Array([.1,.2,-.3]),sampleRate:24000,text:'Exact chapter text.',chapterTitle:'Chapter one',key:'not retained'}],sampleRate:24000,rate:1,title:'Chapter one'},...overrides});

test('session storage is explicit and keeps media, chapter audio and whitelisted metadata apart from books and credentials',async()=>{
 const library=createProductionLibrary({indexedDB:undefined});assert.equal(library.status().storage,'session');assert.equal(library.status().persistent,false);
 const supplied=record({key:'secret',connection:{key:'secret'},endpoint:'https://provider.test',title:'<The book>\n\u0000'+ 'x'.repeat(500)}),meta=await library.save(supplied),saved=await library.get(meta.id);
 supplied.production.chunks[0].audio[0]=.9;
 assert.equal(saved.production.chunks[0].audio[0],Math.fround(.1));assert.equal(saved.blob.type,'audio/wav');assert.equal(saved.title.length,240);
 for(const field of ['key','connection','endpoint'])assert.equal(saved[field],undefined);
 assert.equal(saved.production.chunks[0].key,undefined);assert.deepEqual(saved.production.chunks.map(chunk=>chunk.text),['Exact chapter text.']);
 const listed=await library.list();assert.equal(listed.length,1);assert.equal(listed[0].blob,undefined);assert.equal(listed[0].production,undefined);assert.equal(listed[0].hasChapterAudio,true);
 saved.production.chunks[0].audio[1]=0;assert.equal((await library.get(meta.id)).production.chunks[0].audio[1],Math.fround(.2));
 const playable=await library.getMedia(meta.id);assert.equal(playable.production,undefined);assert.equal(playable.hasChapterAudio,true);assert.equal(await playable.blob.text(),'narration');assert.equal(playable.sizeBytes,meta.sizeBytes);assert.equal(await library.getMedia('missing'),null);
});
test('count and byte limits keep existing productions until the writer removes them',async()=>{
 const library=createProductionLibrary({indexedDB:undefined,limitRecords:2,limitBytes:12000});
 await library.save(record({id:'first'}));await library.save(record({id:'second',bookId:'book-two'}));
 await assert.rejects(library.save(record({id:'third'})),/holds 2 items/);assert.equal((await library.list()).length,2);
 await library.save(record({id:'second',bookId:'book-two',title:'Replaced safely'}));assert.equal((await library.get('second')).title,'Replaced safely');
 await library.remove('first');await library.save(record({id:'third'}));assert.equal((await library.list({bookId:'book-one'})).length,1);
 await assert.rejects(library.save(record({id:'third',blob:new Blob(['x'.repeat(20000)],{type:'audio/wav'})})),/library is full/);
 assert.equal((await library.get('third')).title,'A saved chapter');await library.clear();assert.deepEqual(await library.list(),[]);
});
test('saved compositions preserve per-chapter speeds and ordered chapter boundaries',async()=>{
 const library=createProductionLibrary({indexedDB:undefined});const input=record({production:{rate:1,chapters:[{index:0,title:'First',start:0,end:.5,clipId:'one'},{index:1,title:'Second',start:.5,end:2.5,clipId:'two'}],chunks:[{audio:new Float32Array(24000),sampleRate:24000,text:'One.',rate:2,chapterIndex:0,chapterTitle:'First'},{audio:new Float32Array(24000),sampleRate:24000,text:'Two.',rate:.5,chapterIndex:1,chapterTitle:'Second'}]}});
 const meta=await library.save(input),saved=await library.get(meta.id);assert.equal(meta.duration,2.5);assert.equal(saved.production.chapters[1].clipId,'two');assert.deepEqual(saved.production.chunks.map(chunk=>[chunk.rate,chunk.chapterIndex,chunk.chapterTitle]),[[2,0,'First'],[.5,1,'Second']]);
 const paced=await library.save(record({production:{rate:1.25,chunks:[{audio:new Float32Array(24000),sampleRate:24000,rate:1}]}}));assert.equal(paced.duration,.8);
 await assert.rejects(library.save(record({production:{chunks:[{audio:new Float32Array(20),sampleRate:24000,rate:0}]}})),/reading speed/);
});
test('saved video source links remain lightweight, deduplicate IDs and preserve the original chapter audio order',async()=>{
 const library=createProductionLibrary({indexedDB:undefined}),input=record({kind:'video',blob:new Blob(['movie'],{type:'video/webm'}),production:undefined,audioIds:['chapter-one','chapter-two','chapter-one'],connection:{key:'secret'}});
 const meta=await library.save(input);input.audioIds[0]='changed';assert.deepEqual(meta.audioIds,['chapter-one','chapter-two']);meta.audioIds[0]='changed';
 const listed=await library.list();assert.deepEqual(listed[0].audioIds,['chapter-one','chapter-two']);assert.equal(listed[0].production,undefined);assert.equal(listed[0].connection,undefined);
 const saved=await library.get(meta.id);assert.deepEqual(saved.audioIds,['chapter-one','chapter-two']);saved.audioIds.reverse();assert.deepEqual((await library.get(meta.id)).audioIds,['chapter-one','chapter-two']);assert.equal(await saved.blob.text(),'movie');
 await assert.rejects(library.save({...input,audioIds:new Array(26).fill('chapter')}),/up to 25/);await assert.rejects(library.save({...input,audioIds:['']}),/saved production/);await assert.rejects(library.save({...input,audioIds:[{}]}),/up to 25/);
});
test('preview guards reject before opening a database, changing storage, or inspecting production text',async()=>{
 const previous=globalThis.window;let opened=0;const library=createProductionLibrary({indexedDB:{open(){opened++;throw Error('Must not open');}}});
 try{
  for(const window of [{BookWizPreview:{active:true}},{BookWizPreview:{blocked:true}},{location:{search:'?bookwizPreview=1'}}]){
   globalThis.window=window;const input={get kind(){throw Error('Must not inspect');}};
   await assert.rejects(library.save(input),/sample preview/);await assert.rejects(library.list(),/sample preview/);await assert.rejects(library.get('x'),/sample preview/);await assert.rejects(library.getMedia('x'),/sample preview/);await assert.rejects(library.remove('x'),/sample preview/);await assert.rejects(library.clear(),/sample preview/);assert.equal(library.status().preview,true);
  }assert.equal(opened,0);
 }finally{if(previous===undefined)delete globalThis.window;else globalThis.window=previous;}
});
test('unavailable device storage reports the failure instead of silently turning a saved library into session storage',async()=>{
 let opens=0;const library=createProductionLibrary({indexedDB:{open(){opens++;throw new DOMException('Denied','SecurityError');}}});
 await assert.rejects(library.save(record()),/could not be accessed/);assert.equal(library.status().available,false);assert.equal(library.status().storage,'device');await assert.rejects(library.list(),/could not be accessed/);assert.equal(opens,2);
});
test('malformed audio, unexpected formats and unsafe durations fail without modifying the library',async()=>{
 const library=createProductionLibrary({indexedDB:undefined});
 for(const input of [record({kind:'document'}),record({blob:new Blob(['x'],{type:'text/html'})}),record({production:{chunks:[{audio:new Float32Array([NaN]),sampleRate:24000}]}}),record({production:undefined,duration:Infinity}),record({production:{chunks:[]}})])await assert.rejects(library.save(input));
 assert.deepEqual(await library.list(),[]);
});

let playwright;
try{playwright=await import(process.env.BOOKWIZ_PLAYWRIGHT_MODULE||'playwright');}catch(error){if(process.env.BOOKWIZ_BROWSER_REQUIRED==='1')throw error;}
test('IndexedDB keeps real blobs and chapter PCM across reloads, serializes simultaneous saves, and deletes atomically',{skip:!playwright&&'Install Playwright for real IndexedDB persistence coverage',timeout:60000},async t=>{
 const server=await createPreviewServer({port:0});t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await playwright.chromium.launch({headless:true,executablePath:process.env.BOOKWIZ_BROWSER_EXECUTABLE||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});t.after(()=>browser.close());
 const page=await browser.newPage(),origin='http://127.0.0.1:'+server.address().port;
 await page.route('**/production-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Production library test</title>'}));await page.goto(origin+'/production-test');
 const create=()=>page.evaluate(async()=>{
  const {createProductionLibrary}=await import('/production-library.js');window.library=createProductionLibrary({limitRecords:2});
  window.makeRecord=(id,kind='audio')=>({id,kind,bookId:'book',chapterId:id,title:'Chapter '+id,duration:1,provenance:'local',blob:new Blob(['saved '+id],{type:kind==='audio'?'audio/wav':'video/webm'}),production:{chunks:[{audio:new Float32Array([.25,-.5]),sampleRate:24000,text:'Do not lose these words.'}],rate:1}});
  return library.status();
 });
 assert.equal((await create()).storage,'device');await page.evaluate(()=>library.save(makeRecord('one')));await page.reload();await create();
 const saved=await page.evaluate(async()=>{const item=await library.get('one');return{blob:await item.blob.text(),pcm:[...item.production.chunks[0].audio],text:item.production.chunks[0].text};});
 assert.deepEqual(saved,{blob:'saved one',pcm:[.25,-.5],text:'Do not lose these words.'});
 const playable=await page.evaluate(async()=>{
  const transactions=[],original=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(stores,...args){transactions.push(Array.from(typeof stores==='string'?[stores]:stores));return original.call(this,stores,...args);};
  try{const item=await library.getMedia('one');return{blob:await item.blob.text(),hasChapterAudio:item.hasChapterAudio,hasPCM:Object.hasOwn(item,'production'),transactions};}finally{IDBDatabase.prototype.transaction=original;}
 });
 assert.deepEqual(playable,{blob:'saved one',hasChapterAudio:true,hasPCM:false,transactions:[['media']]});
 const concurrent=await page.evaluate(async()=>{const jobs=await Promise.allSettled([library.save({...makeRecord('two','video'),production:undefined,audioIds:['one']}),library.save(makeRecord('three'))]);return{statuses:jobs.map(job=>job.status),items:await library.list()};});
 assert.deepEqual(concurrent.statuses.sort(),['fulfilled','rejected']);assert.equal(concurrent.items.length,2);assert.equal(concurrent.items[0].blob,undefined);
 await page.reload();await create();
 const linked=await page.evaluate(async()=>{const row=(await library.list()).find(item=>item.id==='two');if(!row)return null;const item=await library.get(row.id);return {ids:row.audioIds,saved:item.audioIds,production:item.production,blob:await item.blob.text()};});
 assert.ok(linked,'The first serialized video save must be retained.');assert.deepEqual(linked,{ids:['one'],saved:['one'],production:undefined,blob:'saved two'});
 await page.evaluate(()=>library.remove('one'));await page.reload();await create();assert.equal(await page.evaluate(()=>library.get('one')),null);
 await page.evaluate(()=>library.clear());assert.deepEqual(await page.evaluate(()=>library.list()),[]);
});

test('v1 production libraries migrate PCM without losing media, source links or storage accounting',{skip:!playwright&&'Install Playwright for real IndexedDB migration coverage',timeout:60000},async t=>{
 const server=await createPreviewServer({port:0});t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await playwright.chromium.launch({headless:true,executablePath:process.env.BOOKWIZ_BROWSER_EXECUTABLE||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});t.after(()=>browser.close());
 const page=await browser.newPage(),origin='http://127.0.0.1:'+server.address().port;
 await page.route('**/production-test',route=>route.fulfill({contentType:'text/html',body:'<!doctype html><title>Production migration test</title>'}));await page.goto(origin+'/production-test');
 await page.evaluate(()=>new Promise((resolve,reject)=>{
  const request=indexedDB.open('bookwiz-productions',1);request.onupgradeneeded=()=>{for(const name of ['media','metadata'])request.result.createObjectStore(name,{keyPath:'id'});};request.onerror=()=>reject(request.error);
  request.onsuccess=()=>{const db=request.result,tx=db.transaction(['media','metadata'],'readwrite');
   const audio={id:'old-audio',kind:'audio',bookId:'book',chapterId:'one',title:'Original chapter',created:Date.now(),duration:1,provenance:'local',mimeType:'audio/wav',sizeBytes:98000,blob:new Blob(['original narration'],{type:'audio/wav'}),production:{chunks:[{audio:new Float32Array([.25,-.75]),sampleRate:24000,text:'Exact old text.',chapterTitle:'Original chapter'}],rate:1,duration:1}};
   const video={id:'old-film',kind:'video',bookId:'book',title:'Original film',created:Date.now(),duration:1,provenance:'local',mimeType:'video/webm',sizeBytes:3000,audioIds:['old-audio'],blob:new Blob(['original film'],{type:'video/webm'})};
   for(const value of [audio,video]){tx.objectStore('media').put(value);const {blob,production,...metadata}=value;tx.objectStore('metadata').put({...metadata,hasChapterAudio:!!production});}
   tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
  };
 }));
 const migrated=await page.evaluate(async()=>{
  const {createProductionLibrary}=await import('/production-library.js');window.library=createProductionLibrary();const rows=await library.list(),playable=await library.getMedia('old-audio'),full=await library.get('old-audio'),film=await library.getMedia('old-film');
  const stores=await new Promise((resolve,reject)=>{const request=indexedDB.open('bookwiz-productions');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction(['media','chapter-audio'],'readonly'),media=tx.objectStore('media').get('old-audio'),pcm=tx.objectStore('chapter-audio').get('old-audio');tx.oncomplete=()=>{resolve({version:db.version,mediaHasPCM:Object.hasOwn(media.result,'production'),pcm:[...pcm.result.production.chunks[0].audio]});db.close();};};});
  return{rows:rows.map(row=>({id:row.id,sizeBytes:row.sizeBytes,hasChapterAudio:row.hasChapterAudio})).sort((a,b)=>a.id.localeCompare(b.id)),audio:await playable.blob.text(),hasPCM:Object.hasOwn(playable,'production'),text:full.production.chunks[0].text,fullPCM:[...full.production.chunks[0].audio],film:await film.blob.text(),audioIds:film.audioIds,stores};
 });
 assert.deepEqual(migrated,{rows:[{id:'old-audio',sizeBytes:98000,hasChapterAudio:true},{id:'old-film',sizeBytes:3000,hasChapterAudio:false}],audio:'original narration',hasPCM:false,text:'Exact old text.',fullPCM:[.25,-.75],film:'original film',audioIds:['old-audio'],stores:{version:2,mediaHasPCM:false,pcm:[.25,-.75]}});
 // Replacing an old audio with a media-only record must also remove its editing PCM.
 const replaced=await page.evaluate(async()=>{await library.save({id:'old-audio',kind:'audio',bookId:'book',title:'Replacement',duration:1,blob:new Blob(['replacement'],{type:'audio/wav'})});const item=await library.get('old-audio');return {hasPCM:Object.hasOwn(item,'production'),hasChapterAudio:item.hasChapterAudio};});
 assert.deepEqual(replaced,{hasPCM:false,hasChapterAudio:false});
 await page.evaluate(()=>library.remove('old-film'));assert.equal(await page.evaluate(()=>library.getMedia('old-film')),null);
 await page.evaluate(()=>library.clear());await page.reload();assert.equal(await page.evaluate(async()=>{const {createProductionLibrary}=await import('/production-library.js');return(await createProductionLibrary().list()).length;}),0);
 const counts=await page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('bookwiz-productions');request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction(['media','metadata','chapter-audio'],'readonly'),requests=[...tx.objectStoreNames].map(name=>tx.objectStore(name).count());tx.oncomplete=()=>{resolve(requests.map(r=>r.result));db.close();};};}));assert.deepEqual(counts,[0,0,0]);
});
