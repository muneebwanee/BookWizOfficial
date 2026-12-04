// Reproduce the locally shipped runtime without downloading any model weights.
import {createHash} from 'node:crypto';
import {mkdir,readFile,readdir,rm,writeFile} from 'node:fs/promises';
import {dirname,join,relative,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const target=join(root,'dist/vendor/phonon-tts');
const runtime={
 name:'phonon-tts',version:'0.8.1',license:'MIT OR Apache-2.0',
 source:'https://github.com/gradium-ai/xn-ptts',
 sourceRevision:'c59d579471b6fb5d90bff307ed109b55b6e2c294',
 tarball:'https://registry.npmjs.org/phonon-tts/-/phonon-tts-0.8.1.tgz',
 integrity:'sha512-3goNcrp2BManLqUPEM+Z+fLrPvS2mMRL09Gf5c+CDi9wEHIf76NAPhSc7dnj1UyOIJsYdQ5WGgtqmHaIExStEg==',
};
const revision='92741c5b07d085ff840e26fea8ce43110b87852f';
const model={
 id:'gradium/phonon-31m-en',revision,license:'Apache-2.0',language:'en',
 source:'https://huggingface.co/gradium/phonon-31m-en',
 baseURL:`https://huggingface.co/gradium/phonon-31m-en/resolve/${revision}/`,
 downloadBytes:65051089,
 files:{
  'config.json':{bytes:4634,sha256:'b5d0f88353638370d94035b7d73d7d6577c0554d78f8d7ecfd40490aae39ae85'},
  'tokenizer.json':{bytes:277967,sha256:'691a00068fa7b989f2f3e5ae5daa2d1a5bb319f2d5360deafcfb19a8bb6e7936'},
  'model.q8.gguf':{bytes:64512352,sha256:'a7d9aad2cd6dc66473f24a08bc6d2939030ef4d751ef82349361fbef3272dbae'},
  'default-voice.safetensors':{bytes:256136,sha256:'dc537478eaadc1a5257fcda2e3501ab81e14c111a5d95a5838f350db2afd0f1a'},
 },
 // The later revision adds a LICENSE file; the four artifacts and model card are identical.
 licenseURL:'https://huggingface.co/gradium/phonon-31m-en/resolve/8f7a37c94a4c58b04c8287300c53f11d2e208eae/LICENSE',
};
const notices=[
 {file:'MODEL-LICENSE-APACHE-2.0.txt',url:model.licenseURL,sha256:'c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4'},
 {file:'MODEL-README.md',url:model.baseURL+'README.md',sha256:'fc04467c0e5560e89cd5bbded052e9b7f6c23e2abcdd03a32a3a07a27a7ea3ed'},
];
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
// Git and browser uploads can convert CRLF to LF. Preserve upstream byte hashes
// separately, then distribute and verify UTF-8 text with canonical LF endings.
// WebAssembly is always byte-exact, including any CRLF-like byte sequence.
const textNormalization='utf8-lf';
function canonicalBytes(file,bytes){
 if(file.endsWith('.wasm'))return bytes;
 try{new TextDecoder('utf-8',{fatal:true}).decode(bytes);}catch{throw Error(`Neural voice vendor text is not UTF-8: ${file}`);}
 return Buffer.from(bytes.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
}
async function paths(dir){
 const result=[];
 for(const entry of await readdir(dir,{withFileTypes:true})){
  const path=join(dir,entry.name);
  if(entry.isDirectory())result.push(...await paths(path));
  else if(entry.isFile())result.push(path);
  else throw Error(`Unexpected vendor entry: ${path}`);
 }
 return result.sort();
}
if(process.argv.includes('--check')){
 const source=JSON.parse(await readFile(join(target,'SOURCE.json'),'utf8'));
 if(source.format!==2||source.textNormalization!==textNormalization||JSON.stringify(source.runtime)!==JSON.stringify(runtime)||JSON.stringify(source.model)!==JSON.stringify(model)||JSON.stringify(source.notices)!==JSON.stringify(notices))throw Error('Neural voice source pins differ; run node tools/sync-neural-voice.mjs.');
 const actual=(await paths(target)).map(path=>relative(target,path).replaceAll('\\','/')).filter(path=>path!=='SOURCE.json');
 if(JSON.stringify(actual)!==JSON.stringify(Object.keys(source.files).sort()))throw Error('Neural voice vendor file inventory changed.');
 if(JSON.stringify(Object.keys(source.upstreamFiles).sort())!==JSON.stringify(actual))throw Error('Neural voice upstream inventory changed.');
 for(const file of actual)if(digest(canonicalBytes(file,await readFile(join(target,file))))!==source.files[file])throw Error(`Neural voice vendor file changed: ${file}`);
 console.log(`Verified ${actual.length} pinned neural voice runtime and notice files; model weights are not bundled.`);
}else{
 async function download(url){const response=await fetch(url);if(!response.ok)throw Error(`HTTP ${response.status}: ${url}`);return Buffer.from(await response.arrayBuffer());}
 const archive=await download(runtime.tarball);
 const integrity='sha512-'+createHash('sha512').update(archive).digest('base64');
 if(integrity!==runtime.integrity)throw Error('Neural voice npm tarball integrity mismatch.');
 const tar=gunzipSync(archive),files=new Map();
 for(let offset=0;offset+512<=tar.length;){
  const header=tar.subarray(offset,offset+512);
  if(header.every(byte=>byte===0))break;
  const field=(start,end)=>header.subarray(start,end).toString('utf8').replace(/\0.*$/s,'');
  const name=field(0,100),prefix=field(345,500),path=prefix?prefix+'/'+name:name;
  const size=Number.parseInt(field(124,136).trim()||'0',8),type=field(156,157);
  if(!Number.isSafeInteger(size)||size<0||offset+512+size>tar.length)throw Error('Invalid npm tar entry size.');
  if(type==='0'||type===''){
   if(!path.startsWith('package/'))throw Error(`Unexpected npm tar entry: ${path}`);
   const local=path.slice(8);
   if(!local||local.split('/').some(part=>!part||part==='.'||part==='..')||local.includes('\\'))throw Error(`Unsafe npm tar entry: ${path}`);
   files.set(local,tar.subarray(offset+512,offset+512+size));
  }else if(type!=='5')throw Error(`Unsupported npm tar entry type: ${type}`);
  offset+=512+Math.ceil(size/512)*512;
 }
 if(files.size!==35||JSON.parse(files.get('package.json').toString()).version!==runtime.version)throw Error('Unexpected neural voice npm package.');
 for(const notice of notices){const bytes=await download(notice.url);if(digest(bytes)!==notice.sha256)throw Error(`Neural voice notice integrity mismatch: ${notice.file}`);files.set(notice.file,bytes);}
 // Record original npm/notice bytes before the documented text-only conversion.
 const upstreamFiles=Object.fromEntries([...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([name,bytes])=>[name,digest(bytes)]));
 for(const [name,bytes]of files)files.set(name,canonicalBytes(name,bytes));
 // Do not remove the previous, verified runtime until every download is validated.
 await rm(target,{recursive:true,force:true});
 for(const [file,bytes] of files){await mkdir(dirname(join(target,file)),{recursive:true});await writeFile(join(target,file),bytes);}
 const hashes=Object.fromEntries([...files].sort(([a],[b])=>a.localeCompare(b,'en')).map(([name,bytes])=>[name,digest(bytes)]));
 await writeFile(join(target,'SOURCE.json'),JSON.stringify({format:2,textNormalization,runtime,model,notices,upstreamFiles,files:hashes},null,2)+'\n');
 console.log(`Vendored ${runtime.name}@${runtime.version}; no model weights downloaded. Verify with --check.`);
}
