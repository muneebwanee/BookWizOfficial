import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createPreviewServer} from '../tools/preview.mjs';

let playwright;
try { playwright=await import(process.env.BOOKWIZ_PLAYWRIGHT_MODULE||'playwright'); }
catch(error) { if(process.env.BOOKWIZ_BROWSER_REQUIRED==='1')throw error; }

test('real video progress preserves held controls and saved audio across studio tabs, writing and completion',{
 skip:!playwright&&'Install Playwright for concurrent playback and real recording coverage',timeout:90000,
},async t=>{
 const server=await createPreviewServer({port:0});
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const browser=await playwright.chromium.launch({headless:true,
  executablePath:process.env.BOOKWIZ_BROWSER_EXECUTABLE||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});
 t.after(()=>browser.close());
 const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];
 page.setDefaultTimeout(12000);page.on('pageerror',error=>errors.push(error.message));
 await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
 await page.locator('[data-action="open-project"]').first().click();
 await page.evaluate(async()=>{
  const {productionLibrary}=await import('/production-library.js');
  const {encodeWAV}=await import('/voice-media.js');
  const book=JSON.parse(localStorage.getItem('bookwiz-v1')).projects[0];
  for(const [id,title,seconds]of [['listen-long','Echoes on the Current',60],['film-a','First chapter',10],['film-b','Second chapter',10]]){
   const audio=new Float32Array(24000*seconds);
   for(let index=0;index<audio.length;index++)audio[index]=Math.sin(index/24000*Math.PI*300)*.1;
   const production={chunks:[{audio,sampleRate:24000,text:'A chapter for listening and creating a book film.',chapterTitle:title}],rate:1,title,provenance:'local'};
   await productionLibrary.save({kind:'audio',id,bookId:book.id,title,provenance:'local',production,blob:encodeWAV(production)});
  }
 });
 await page.locator('[data-action="read-aloud"]:visible').first().click();
 await page.locator('.voice-tabs [data-value="saved"]').click();
 await page.waitForSelector('[data-media-id="listen-long"] audio');
 for(const id of ['film-a','film-b'])await page.locator('[data-action="creator-add-clip"][data-id="'+id+'"]').click();
 const startFilm=async()=>{
  await page.locator('[data-action="creator-combine"]').click();
  await page.waitForFunction(()=>document.querySelector('.creator-job[data-state="running"] progress')?.value>0);
 };
 const toggle=async scope=>{
  await page.locator(scope+' [data-action="pause-narration"]').click();
  assert.equal(await page.evaluate(()=>window.testAudio.paused),true);
  await page.locator(scope+' [data-action="resume-narration"]').click();
  assert.equal(await page.evaluate(()=>window.testAudio.paused),false);
 };
 const heldCancel=async selector=>{
  const target=page.locator(selector).first();await target.scrollIntoViewIfNeeded();
  await target.evaluate(element=>{window.heldCancel=element;});
  const box=await target.boundingBox();
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  // At least several actual rendering progress events occur during a touch-length press.
  await page.waitForTimeout(350);
  assert.equal(await page.evaluate(()=>window.heldCancel.isConnected),true,'Progress must preserve the pressed button.');
  await page.mouse.up();
 };
 await startFilm();
 await page.locator('[data-media-id="listen-long"] audio').evaluate(element=>{window.testAudio=element;return element.play();});
 await page.waitForFunction(()=>!document.querySelector('#creator-transport').hidden);
 assert.equal(await page.evaluate(()=>document.querySelector('[data-media-id="listen-long"] audio')===window.testAudio),true);
 await toggle('#creator-transport');
 for(const tab of ['create','listen','saved']){
  await page.locator('.voice-tabs [data-value="'+tab+'"]').click();
  assert.equal(await page.evaluate(()=>window.testAudio.paused),false);
  await toggle(tab==='listen'?'.voice-simple-player':'#creator-transport');
  if(tab==='create'){
   await page.selectOption('[name="animation"]','rise');
   assert.equal(await page.locator('[name="animation"]').inputValue(),'rise');
  }
 }
 assert.equal(await page.evaluate(()=>document.querySelector('[data-media-id="listen-long"] audio')===window.testAudio),true);
 await heldCancel('#creator-job-list [data-action="creator-cancel"]:visible');
 await page.waitForFunction(()=>!!document.querySelector('.creator-job[data-state="cancelled"]'));
 await startFilm();
 await page.locator('#dialog .dialog-actions [data-action="close-dialog"]').click();
 assert.equal(await page.evaluate(()=>window.testAudio.paused),false);
 await toggle('#voice-dock');
 await heldCancel('#voice-dock [data-action="creator-cancel"]');
 await page.waitForFunction(()=>!document.querySelector('#voice-dock [data-action="creator-cancel"]'));
 await page.locator('#voice-dock [data-action="creator-open-listen"]').click();
 await page.locator('.voice-tabs [data-value="saved"]').click();
 await startFilm();
 await page.waitForSelector('.production-card video',{timeout:60000});
 assert.equal(await page.evaluate(()=>document.querySelector('[data-media-id="listen-long"] audio')===window.testAudio),true,'Finishing a video must retain the playing native control.');
 assert.equal(await page.evaluate(()=>window.testAudio.paused),false);
 for(const width of [1280,768,390,320]){
  await page.setViewportSize({width,height:1000});
  const dimensions=await page.locator('#dialog .dialog-body').evaluate(element=>({width:element.clientWidth,scroll:element.scrollWidth}));
  assert.ok(dimensions.scroll<=dimensions.width+1,'Studio overflows at '+width+'px.');
 }
 await page.locator('#creator-transport [data-action="stop-narration"]').click();
 assert.equal(await page.evaluate(()=>window.testAudio.paused),true);
 assert.equal(await page.locator('#creator-transport').isHidden(),true);
 assert.deepEqual(errors,[]);
});
