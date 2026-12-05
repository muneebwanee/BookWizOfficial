import {readdir,readFile,access} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
const files=['voice-studio.js','pixel-effects.js','preview.js','preview-mode.js','assets/effects/catalog.js','draft-flow.js','draft-flow-view.js','model-stream.js','fluid-ui.js','support.js','provider-brand.js','themes.js','settings-ui.js','loading.js','motion.js','reference-pdf.js','local-cache.js','outline-engine.js','session.js','reminders.js','device-tools.js','app.js','draft-history.js','story-entities.js','narration.js','book-proof.js','book.js','cover-designs.js','cover-studio.js','core.js','experience.js','control-styles.js','native.js','devices.js','providers.js','story.js','text.js','wizard.js'].map(x=>'dist/'+x);
files.push('dist/production-library.js','dist/creator-jobs.js','dist/cloud-voice.js','dist/voice-media.js','dist/neural-voice.js','tools/sync-neural-voice.mjs','tools/preview.mjs','tools/build-effects.mjs','dist/local-services.js','dist/compiler-client.js','tools/prepare-native.mjs','tools/latex-service.mjs','tools/latex-engine.mjs','tools/ci-release.mjs');
for(const name of ['native/desktop/runtime/main.cjs','native/desktop/runtime/preload.cjs','native/desktop/after-pack.cjs']){
 try{await access(name);files.push(name);}catch{}
}
for(const file of files){
 const result=spawnSync(process.execPath,['--check',file],{stdio:'inherit'});
 if(result.status!==0)process.exit(result.status||1);
}
const shell=await readFile('dist/sw.js','utf8');
const match=shell.match(/const ASSETS=(\[[\s\S]*?\]);/);
if(!match)throw Error('The offline asset manifest could not be read.');
const assets=JSON.parse(match[1].replace(/'/g,'"'));
for(const name of assets){if(name==='./')continue;await access(path.join('dist',name));}
// Every worker dependency and both SIMD builds must remain available offline. Model
// weights belong only in the explicit-download voice cache, never in the app shell.
const neuralSource=JSON.parse(await readFile('dist/vendor/phonon-tts/SOURCE.json','utf8'));
for(const name of ['neural-voice.js','vendor/phonon-tts/SOURCE.json',...Object.keys(neuralSource.files).map(name=>'vendor/phonon-tts/'+name)]){
 if(!assets.includes('./'+name))throw Error(`The offline app shell is missing ${name}.`);
}
if(assets.some(name=>/^https?:/.test(name)||/\.(?:gguf|safetensors)(?:$|\?)/.test(name)))throw Error('Model weights must not be downloaded by the offline app shell.');
const neuralCheck=spawnSync(process.execPath,['tools/sync-neural-voice.mjs','--check'],{stdio:'inherit'});
if(neuralCheck.status!==0)process.exit(neuralCheck.status||1);
// Visible workflow copies make browser uploads auditable without hidden folders.
for(const name of ['source-checks.yml','sync-source-archives.yml']){
 let expected,actual;
 try{[expected,actual]=await Promise.all([readFile('packaging/github/'+name,'utf8'),readFile('.github/workflows/'+name,'utf8')]);}catch(error){if(error.code==='ENOENT')continue;throw error;}
 if(expected.replace(/\r\n/g,'\n')!==actual.replace(/\r\n/g,'\n'))throw Error(`GitHub workflow ${name} is out of date. Copy packaging/github/${name} into .github/workflows/${name}. See docs/UPLOAD_UPDATE.md for the direct GitHub editor links.`);
}
await access('dist/index.html');
console.log(`${files.length} source modules and ${assets.length} offline assets checked.`);
