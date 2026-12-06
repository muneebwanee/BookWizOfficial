// Generated media stays separate from manuscripts, settings and disposable caches.
const DEFAULT_BYTES=256*1024*1024,DEFAULT_RECORDS=25,DB_NAME='bookwiz-productions',DB_VERSION=2;
const KINDS=new Set(['audio','video']),ORIGINS=new Set(['local','cloud','device','mixed']);
const TYPES=new Set(['audio/wav','audio/x-wav','audio/mpeg','audio/mp4','audio/ogg','audio/webm','video/mp4','video/webm']);
const encoder=new TextEncoder();
function previewActive(){const host=globalThis.window??globalThis;if(host.BookWizPreview?.active||host.BookWizPreview?.blocked)return true;try{return new URLSearchParams(host.location?.search??globalThis.location?.search??'').get('bookwizPreview')==='1';}catch{return false;}}
function allowed(){if(previewActive())throw Error('Saved productions stay outside the sample preview. Open your writing room to use them.');}
const text=(value,max=240)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
function identifier(value){const id=text(value,128);if(!id)throw Error('Choose a saved production first.');return id;}
function storageError(error){if(error?.name==='QuotaExceededError')return Error('Your device has no room for this production. Download a copy, then remove an older production or free device storage and try again.');return Error('Saved productions could not be accessed on this device. Download your finished media before closing the app and try again.');}
function copyProduction(production){if(!production)return undefined;return {...production,chunks:production.chunks.map(chunk=>({...chunk,audio:chunk.audio.slice()})),...(production.chapters?{chapters:production.chapters.map(chapter=>({...chapter}))}:{})};}
function cleanProduction(value,provenance){
 if(value===undefined||value===null)return undefined;
 if(!Array.isArray(value.chunks)||!value.chunks.length||value.chunks.length>5000)throw Error('This production has no usable chapter audio.');
 const rate=Number(value.rate??1);if(!Number.isFinite(rate)||rate<.5||rate>2)throw Error('This production has an invalid reading speed.');
 let bytes=0,duration=0,characters=0;
 const chunks=value.chunks.map(chunk=>{
  const audio=chunk?.audio,sampleRate=Number(chunk?.sampleRate??value.sampleRate);
  if(Object.prototype.toString.call(audio)!=='[object Float32Array]'||!audio.length||!Number.isInteger(sampleRate)||sampleRate<8000||sampleRate>96000)throw Error('This production has invalid chapter audio.');
  const chunkRate=Number(chunk.rate??1);if(!Number.isFinite(chunkRate)||chunkRate<.5||chunkRate>2)throw Error('This chapter has an invalid reading speed.');
  bytes+=audio.byteLength;duration+=audio.length/sampleRate/rate/chunkRate;characters+=String(chunk.text??'').length;
  if(bytes>128*1024*1024||duration>1800||characters>500000)throw Error('This production is too large to keep here. Save a shorter chapter or section.');
  for(const sample of audio)if(!Number.isFinite(sample))throw Error('This production contains invalid audio samples.');
  const result={audio:audio.slice(),sampleRate,text:String(chunk.text??'').replace(/\u0000/g,'').slice(0,500000),chapterTitle:text(chunk.chapterTitle,240)};
  if(chunk.rate!==undefined)result.rate=chunkRate;
  if(chunk.chapterIndex!==undefined){const chapterIndex=Number(chunk.chapterIndex);if(!Number.isSafeInteger(chapterIndex)||chapterIndex<0||chapterIndex>4999)throw Error('This production has an invalid chapter order.');result.chapterIndex=chapterIndex;}
  return result;
 });
 const result={chunks,sampleRate:chunks[0].sampleRate,rate,duration,title:text(value.title),provenance};
 if(value.chapters!==undefined){
  if(!Array.isArray(value.chapters)||value.chapters.length>5000)throw Error('This production has an invalid chapter order.');
  result.chapters=value.chapters.map(chapter=>{const index=Number(chapter.index),start=Number(chapter.start),end=Number(chapter.end);if(!Number.isSafeInteger(index)||index<0||index>4999||!Number.isFinite(start)||!Number.isFinite(end)||start<0||end<start||end>duration+.001)throw Error('This production has invalid chapter timing.');return {index,title:text(chapter.title),start,end,clipId:text(chapter.clipId,128)};});
 }
 return result;
}
function sanitize(record){
 if(!record||!KINDS.has(record.kind))throw Error('Save an audio episode or a video production.');
 const blob=record.blob;if(Object.prototype.toString.call(blob)!=='[object Blob]'||!Number.isSafeInteger(blob.size)||blob.size<1)throw Error('This production has no downloadable media.');
 const mimeType=String(blob.type||record.mimeType||'').split(';')[0].toLowerCase();
 if(!TYPES.has(mimeType)||!mimeType.startsWith(record.kind+'/'))throw Error('This production has an unsupported media format.');
 const provenance=ORIGINS.has(record.provenance)?record.provenance:'mixed',production=cleanProduction(record.production,provenance);
 const supplied=Number(record.duration),duration=production?.duration??supplied;
 if(!Number.isFinite(duration)||duration<=0||duration>1800)throw Error('Save a production of up to 30 minutes.');
 const created=Number(record.created),now=Date.now();
 const value={id:record.id?identifier(record.id):(globalThis.crypto?.randomUUID?.()??'media-'+now.toString(36)+'-'+Math.random().toString(36).slice(2)),kind:record.kind,bookId:text(record.bookId,128),chapterId:text(record.chapterId,128),title:text(record.title)||'Untitled production',created:Number.isFinite(created)&&created>0&&created<=now?created:now,duration,provenance,blob,mimeType};
 if(record.audioIds!==undefined){
  if(record.kind!=='video'||!Array.isArray(record.audioIds)||record.audioIds.length>25||record.audioIds.some(id=>typeof id!=='string'))throw Error('Choose up to 25 saved chapter audio sources for a video.');
  value.audioIds=[...new Set(record.audioIds.map(identifier))];
 }
 if(production)value.production=production;
 let sizeBytes=blob.size+2048+encoder.encode(value.title+value.bookId+value.chapterId+(value.audioIds??[]).join('')).byteLength;
 for(const chunk of production?.chunks??[])sizeBytes+=chunk.audio.byteLength+encoder.encode(chunk.text+chunk.chapterTitle).byteLength+128;
 value.sizeBytes=sizeBytes;return value;
}
function metadata(value){const {id,kind,bookId,chapterId,title,created,duration,provenance,mimeType,sizeBytes}=value;return {id,kind,bookId,chapterId,title,created,duration,provenance,mimeType,sizeBytes,hasChapterAudio:!!(value.production||value.hasChapterAudio),...(value.audioIds?{audioIds:[...value.audioIds]}:{})};}
function mediaOnly(value){if(!value)return null;const {production,...media}=value;return {...media,hasChapterAudio:!!(production||value.hasChapterAudio),...(value.audioIds?{audioIds:[...value.audioIds]}:{})};}
function fits(rows,value,limitBytes,limitRecords){const other=rows.filter(row=>row.id!==value.id);if(other.length>=limitRecords)throw Error(`Your production library holds ${limitRecords} items. Download and remove an older item before saving another.`);if(other.reduce((total,row)=>total+row.sizeBytes,0)+value.sizeBytes>limitBytes)throw Error('Your production library is full. Download and remove an older item, then save this production again.');}

export function createProductionLibrary(options={}){
 const limitBytes=Math.min(DEFAULT_BYTES,Math.max(1,Number(options.limitBytes)||DEFAULT_BYTES)),limitRecords=Math.min(DEFAULT_RECORDS,Math.max(1,Math.floor(Number(options.limitRecords)||DEFAULT_RECORDS)));
 let databasePromise,available=true,lastError='',memory=new Map();
 function backend(){try{return Object.hasOwn(options,'indexedDB')?options.indexedDB:globalThis.indexedDB;}catch{return undefined;}}
 function status(){if(previewActive())return {persistent:false,storage:'session',available:false,preview:true,limitBytes,limitRecords};const persistent=typeof backend()?.open==='function';return {persistent,storage:persistent?'device':'session',available,error:lastError,limitBytes,limitRecords};}
 function open(){
  allowed();if(databasePromise)return databasePromise;
  const factory=backend();if(typeof factory?.open!=='function')return Promise.resolve(null);
  databasePromise=new Promise((resolve,reject)=>{
   let request,rejected=false;try{request=factory.open(DB_NAME,DB_VERSION);}catch(error){reject(error);return;}
   request.onupgradeneeded=event=>{
    const db=request.result;for(const name of ['media','metadata','chapter-audio'])if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:'id'});
    // Move existing chapter PCM atomically so playing a file never clones its editing audio.
    if(event.oldVersion<2){const tx=request.transaction,cursor=tx.objectStore('media').openCursor();cursor.onsuccess=()=>{const row=cursor.result;if(!row)return;const value=row.value;if(value.production)tx.objectStore('chapter-audio').put({id:value.id,production:value.production});row.update(mediaOnly(value));tx.objectStore('metadata').put(metadata(value));row.continue();};}
   };
   request.onsuccess=()=>{const db=request.result;if(rejected){db.close();return;}db.onversionchange=()=>{db.close();databasePromise=undefined;};resolve(db);};
   request.onerror=()=>reject(request.error);request.onblocked=()=>{rejected=true;reject(Error('Close another BookWiz window to update saved productions.'));};
  }).catch(error=>{databasePromise=undefined;available=false;lastError=storageError(error).message;throw storageError(error);});
  return databasePromise;
 }
 async function transaction(stores,mode,operation){
  allowed();const db=await open();allowed();if(!db)return operation(null);
  return new Promise((resolve,reject)=>{
   let tx,result,failure;try{tx=db.transaction(stores,mode);}catch(error){reject(storageError(error));return;}
   tx.oncomplete=()=>{available=true;lastError='';resolve(result);};
   tx.onabort=()=>reject(failure??storageError(tx.error));tx.onerror=()=>{};
   try{operation(tx,value=>{result=value;},error=>{failure=error;tx.abort();});}catch(error){failure=error;tx.abort();}
  });
 }
 return {
  status,
  async save(record){
   allowed();const value=sanitize(record),meta=metadata(value);
   return transaction(['media','metadata','chapter-audio'],'readwrite',(tx,done,fail)=>{
    if(!tx){fits([...memory.values()].map(metadata),value,limitBytes,limitRecords);memory.set(value.id,value);return {...meta};}
    const request=tx.objectStore('metadata').getAll();request.onsuccess=()=>{try{fits(request.result,value,limitBytes,limitRecords);tx.objectStore('media').put(mediaOnly(value));tx.objectStore('metadata').put(meta);if(value.production)tx.objectStore('chapter-audio').put({id:value.id,production:value.production});else tx.objectStore('chapter-audio').delete(value.id);done(meta);}catch(error){fail(error);}};
   });
  },
  async list({bookId}={}){
   allowed();return transaction(['metadata'],'readonly',(tx,done)=>{
    const finish=rows=>rows.filter(row=>bookId===undefined||row.bookId===String(bookId)).sort((a,b)=>b.created-a.created||a.id.localeCompare(b.id));
    if(!tx)return finish([...memory.values()].map(metadata));
    const request=tx.objectStore('metadata').getAll();request.onsuccess=()=>done(finish(request.result));
   });
  },
  async getMedia(id){allowed();id=identifier(id);return transaction(['media'],'readonly',(tx,done)=>{if(!tx)return mediaOnly(memory.get(id));const request=tx.objectStore('media').get(id);request.onsuccess=()=>done(request.result??null);});},
  async get(id){
   allowed();id=identifier(id);return transaction(['media','chapter-audio'],'readonly',(tx,done)=>{
    if(!tx){const value=memory.get(id);return value?{...value,production:copyProduction(value.production),...(value.audioIds?{audioIds:[...value.audioIds]}:{})}:null;}
    let media,production;const request=tx.objectStore('media').get(id),audio=tx.objectStore('chapter-audio').get(id);
    const finish=()=>done(media?{...media,...(production?{production}:{})}:null);
    request.onsuccess=()=>{media=request.result;finish();};audio.onsuccess=()=>{production=audio.result?.production;finish();};
   });
  },
  async remove(id){allowed();id=identifier(id);return transaction(['media','metadata','chapter-audio'],'readwrite',(tx,done)=>{if(!tx)return memory.delete(id);tx.objectStore('media').delete(id);tx.objectStore('metadata').delete(id);tx.objectStore('chapter-audio').delete(id);done(true);});},
  async clear(){allowed();return transaction(['media','metadata','chapter-audio'],'readwrite',(tx,done)=>{if(!tx){memory.clear();return;}tx.objectStore('media').clear();tx.objectStore('metadata').clear();tx.objectStore('chapter-audio').clear();done();});},
 };
}
export const productionLibrary=createProductionLibrary();
