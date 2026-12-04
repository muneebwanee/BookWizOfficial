import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';

// Full repositories contain both hosts. Portable build sources deliberately contain
// only their selected host, as declared by the source packager's manifest.
let sourceManifest;
try{sourceManifest=JSON.parse(await readFile(new URL('../SOURCE-MANIFEST.json',import.meta.url),'utf8'));}
catch(error){if(error.code!=='ENOENT')throw error;}
if(sourceManifest)assert.ok(sourceManifest.format===1&&['android','ios','watchos','tvos','windows','macos','linux','web'].includes(sourceManifest.platform),'The source manifest must declare a known build platform.');
async function nativeSource(relative,platforms,t){
 try{return await readFile(new URL('../'+relative,import.meta.url),'utf8');}
 catch(error){
  // Missing selected-host files and any missing host in the full repository are
  // failures. Only an explicitly unrelated portable host may omit this source.
  if(error.code!=='ENOENT'||!sourceManifest||platforms.includes(sourceManifest.platform))throw error;
  t.skip('This '+sourceManifest.platform+' source package excludes '+relative+'.');return null;
 }
}
const inlineURLs=['about:blank','about:srcdoc'];
const otherURLs=[null,'about:srcdoc#chapter','about:blank#chapter','about:srcdoc-evil','about:blank?url=https://evil.test','data:text/html,proof','javascript:alert(1)','blob:https://bookwiz.local/proof','https://evil.test/proof'];

test('Android allows generated inline proofs only below its still-local main frame',async t=>{
 const android=await nativeSource('native/android/app/src/main/java/com/muneebwanee/bookwiz/MainActivity.java',['android'],t);if(android===null)return;
 const method=android.match(/private static boolean isStudioInlineFrame\([^)]*\)\{[^}]*\}/)?.[0];
 assert.ok(method,'The native navigation decision must have a testable inline-frame guard.');
 assert.match(android,/if\(url\.startsWith\(ORIGIN\+"\/"\)\|\|isStudioInlineFrame\(url,request\.isForMainFrame\(\),view\.getUrl\(\)\)\)return false/);
 assert.match(android,/if\(request\.hasGesture\(\)\)openExternal\(url\);return true/);
 const cases=[];
 const add=(url,mainFrame,topUrl,expected)=>cases.push({url,mainFrame,topUrl,expected});
 for(const url of inlineURLs){
  add(url,false,'https://bookwiz.local/index.html',true);
  add(url,false,'https://bookwiz.local/nested/studio.html',true);
  add(url,true,'https://bookwiz.local/index.html',false);
  for(const top of [null,'','about:blank','https://evil.test/index.html','http://bookwiz.local/index.html','https://bookwiz.local.evil.test/index.html','https://bookwiz.local@evil.test/index.html','https://bookwiz.local:444/index.html'])add(url,false,top,false);
 }
 for(const url of otherURLs)add(url,false,'https://bookwiz.local/index.html',false);
 // Execute the actual Java guard with the JDK source launcher. No Android mocks or
 // translated copy of the native decision are needed for these primitive inputs.
 let java;
 for(const candidate of [process.env.JAVA_HOME&&path.join(process.env.JAVA_HOME,'bin','java'),'java','/usr/lib/jvm/default-java/bin/java'].filter(Boolean)){
  try{execFileSync(candidate,['--version'],{stdio:'ignore'});java=candidate;break;}catch{}
 }
 if(!java){t.skip('A JDK is required to execute the Android policy decision table.');return;}
 const directory=await mkdtemp(path.join(tmpdir(),'bookwiz-native-proof-'));t.after(()=>rm(directory,{recursive:true,force:true}));
 const literal=value=>value===null?'null':JSON.stringify(value);
 const checks=cases.map(({url,mainFrame,topUrl,expected},index)=>`if(isStudioInlineFrame(${literal(url)},${mainFrame},${literal(topUrl)})!=${expected})throw new AssertionError("Policy case ${index}");`).join('\n');
 const file=path.join(directory,'NativeProofPolicy.java');
 await writeFile(file,`class NativeProofPolicy { private static final String ORIGIN="https://bookwiz.local"; ${method}\n public static void main(String[] args) { ${checks} } }`);
 assert.doesNotThrow(()=>execFileSync(java,[file],{encoding:'utf8'}));
});

test('iOS permits inline proof subframes only from the studio security origin',async t=>{
 const apple=await nativeSource('native/apple/iOS/BookWizApp.swift',['ios','watchos','tvos'],t);if(apple===null)return;
 const body=apple.match(/private func isStudioInlineFrame\(_ action:WKNavigationAction\)->Bool \{([\s\S]*?)\n    \}/)?.[1];
 assert.ok(body,'The native navigation decision must retain its inline-frame guard.');
 assert.match(apple,/url\.port==4318 \|\| isStudioInlineFrame\(action\) \{decisionHandler\(\.allow\)\}/);
 assert.match(apple,/if action\.navigationType == \.linkActivated \{openExternal\(url\)\};decisionHandler\(\.cancel\)/);
 // The Swift guard consists of local bindings and boolean/property expressions
 // that share JavaScript syntax. Execute that exact source with WKFrameInfo-style
 // fixtures, so changing a native restriction changes the exercised decision.
 const allows=new Function('action','web',body);
 const fixture=(url='about:srcdoc')=>({action:{request:{url:url===null?null:{absoluteString:url}},sourceFrame:{securityOrigin:{protocol:'http',host:'127.0.0.1',port:4318}},targetFrame:{isMainFrame:false}},web:{url:{scheme:'http',host:'127.0.0.1',port:4318}}});
 const check=(data,expected,label)=>assert.equal(allows(data.action,data.web),expected,label);
 for(const url of inlineURLs){
  check(fixture(url),true,url+' in the local studio');
  for(const targetFrame of [null,{isMainFrame:true}]){const data=fixture(url);data.action.targetFrame=targetFrame;check(data,false,'A main-frame or new-window inline navigation must stay blocked.');}
  for(const [key,value]of [['protocol','https'],['host','evil.test'],['port',4319]]){const data=fixture(url);data.action.sourceFrame.securityOrigin[key]=value;check(data,false,'Untrusted source '+key);}
  for(const [key,value]of [['scheme','https'],['host','evil.test'],['port',4319]]){const data=fixture(url);data.web.url[key]=value;check(data,false,'Untrusted main-frame '+key);}
  const unloaded=fixture(url);unloaded.web.url=null;check(unloaded,false,'The top-level studio must be loaded.');
 }
 for(const url of otherURLs)check(fixture(url),false,'Disallowed inline URL '+url);
});
