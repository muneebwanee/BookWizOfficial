// Real layout coverage: BOOKWIZ_BROWSER_REQUIRED=1 makes a missing browser a failure.
// Install Playwright locally, or set BOOKWIZ_PLAYWRIGHT_MODULE to its index.mjs.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {createPreviewServer} from '../tools/preview.mjs';
import {seedProjects} from '../dist/core.js';
import {frontMatterPages,trimOf,designOf,printBookHTML} from '../dist/book.js';

let playwright;
try{playwright=await import(process.env.BOOKWIZ_PLAYWRIGHT_MODULE||'playwright');}catch(error){if(process.env.BOOKWIZ_BROWSER_REQUIRED==='1')throw error;}

function manuscript(language){
 const rtl=language==='Arabic',sentence=rtl?'تحتوي صفحات هذا الكتاب على قصة واضحة لمراجعة النص والتأكد من ظهور كل فقرة.':'The harbour keeps a different memory for each visitor, and the light changes as the story continues.';
 const p={...seedProjects()[0],language,title:rtl?'ذاكرة البحر':'A visible book',author:rtl?'مؤلف الكتاب':'Test author',frontMatter:{halfTitle:true,contents:true,includePreface:true,dedication:rtl?'إلى كل قارئ':'For every reader'},preface:Array.from({length:12},(_,i)=>`${i+1}. ${sentence.repeat(4)}`).join('\n\n')};
 p.chapters=[{id:'long',title:rtl?'بداية القصة':'A long chapter',text:Array.from({length:28},(_,i)=>`<p>${i+1}. ${sentence.repeat(4)}</p>`).join('')+'<p>FINAL CHAPTER MARKER</p>',status:'Drafting'},{id:'empty',title:rtl?'فصل قادم':'A planned chapter',text:'',status:'Planned'}];
 return p;
}
async function loaded(page,id){
 await page.waitForFunction(id=>{const frame=document.querySelector('#book-proof'),doc=frame?.contentDocument;return doc?.body?.dataset.proofSection===id&&doc.querySelector('.book-page')?.style.transform&&doc.fonts.status==='loaded';},id);
}
async function visiblePage(page){
 return page.locator('#book-proof').evaluate(frame=>{
  const doc=frame.contentDocument,section=doc.querySelector('.book-page'),walker=doc.createTreeWalker(section,NodeFilter.SHOW_TEXT),texts=[];
  let node;
  while(node=walker.nextNode()){
   if(!node.textContent.trim())continue;
   const range=doc.createRange();range.selectNodeContents(node);
   if([...range.getClientRects()].some(r=>r.width>0&&r.height>0&&r.right>0&&r.left<frame.clientWidth&&r.bottom>0&&r.top<frame.clientHeight))texts.push(node.textContent);
  }
  return {texts,width:frame.clientWidth,height:frame.clientHeight,label:document.querySelector('#proof-position').textContent,section:doc.body.dataset.proofSection};
 });
}
async function paintedInk(page){
 // Inspect the rendered page, so invisible fonts or an empty iframe cannot pass via textContent.
 const png=await page.locator('#book-proof').screenshot();
 return page.evaluate(async base64=>{const img=new Image();img.src='data:image/png;base64,'+base64;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;let ink=0;for(let i=0;i<rgba.length;i+=4)if(rgba[i]<220||rgba[i+1]<220||rgba[i+2]<220)ink++;return ink;},png.toString('base64'));
}

test('book proof paints every front-matter and chapter page, including RTL and narrow views',{skip:!playwright&&'Install Playwright to run real browser coverage',timeout:120000},async t=>{
 const server=await createPreviewServer({port:0});t.after(()=>new Promise(resolve=>server.close(resolve)));
 let browser;
 try{browser=await playwright.chromium.launch({headless:true,executablePath:process.env.BOOKWIZ_BROWSER_EXECUTABLE||(existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),args:['--no-sandbox']});}
 catch(error){if(process.env.BOOKWIZ_BROWSER_REQUIRED==='1')throw error;t.skip('A Chromium browser is required for real layout coverage');return;}
 t.after(()=>browser.close());
 const origin='http://127.0.0.1:'+server.address().port;
 for(const [language,viewport]of [['English',{width:1280,height:900}],['Arabic',{width:390,height:844}]]){
  await t.test(`${language} at ${viewport.width}px`,async()=>{
   const page=await browser.newPage({viewport}),errors=[];page.on('pageerror',error=>errors.push(error.message));
   try{
    const p=manuscript(language),[w,h]=trimOf(p),margin=designOf(p).margin;
    await page.addInitScript(p=>localStorage.setItem('bookwiz-v1',JSON.stringify({version:1,projects:[p],connections:[],settings:{name:'Writer',theme:'night',themePack:'graphite',dailyGoal:500,font:19},activity:{}})),p);
    await page.goto(origin+'/index.html');assert.deepEqual(errors,[]);
    await page.locator('[data-action="open-project"]').first().click();
    if(viewport.width<760)await page.locator('[data-action="studio-more"]').click();
    else await page.locator('.studio-tools summary').click();
    await page.getByRole('button',{name:'Preview book',exact:true}).click();
    const ids=[...frontMatterPages(p).map(part=>part.id),'chapter-0','chapter-1'];
    assert.deepEqual(await page.locator('#proof-page option').evaluateAll(options=>options.map(option=>option.value)),ids);
    await loaded(page,ids[0]);assert.equal(await page.locator('[data-action="proof-previous"]').isDisabled(),true);
    for(const id of ids){
     await page.selectOption('#proof-page',id);await loaded(page,id);
     const total=Number((await page.locator('#proof-position').textContent()).split(' of ')[1]);
     assert.ok(total>0&&total<100,`${id} has a usable page count`);
     if(id==='chapter-0')assert.ok(total>2,'long chapter has continuation pages');
     let last;
     for(let leaf=0;leaf<total;leaf++){
      const rendered=last=await visiblePage(page);
      assert.equal(rendered.label,`Page ${leaf+1} of ${total}`);
      assert.equal(rendered.width,Math.round(w*96));assert.equal(rendered.height,Math.round(h*96));
      assert.ok(rendered.texts.join('').trim(),`${language} ${id} page ${leaf+1} has visible text`);
      assert.ok(await paintedInk(page)>15,`${language} ${id} page ${leaf+1} paints text`);
      if(leaf<total-1)await page.locator('[data-action="proof-next"]').click();
     }
     if(id==='chapter-0')assert.match(last.texts.join(''),/FINAL CHAPTER MARKER/,'the end of the long chapter is reachable');
    }
    assert.equal(await page.locator('[data-action="proof-next"]').isDisabled(),true);
    // Crossing a section backwards must return to the preceding section's last leaf.
    await page.locator('[data-action="proof-previous"]').click();await loaded(page,'chapter-0');
    const backwards=await visiblePage(page);assert.match(backwards.texts.join(''),/FINAL CHAPTER MARKER/);
    const position=backwards.label.match(/Page (\d+) of (\d+)/);assert.equal(position[1],position[2]);
    for(const zoom of ['fit','actual','page']){await page.selectOption('#proof-zoom',zoom);const size=await page.locator('#book-proof').evaluate(frame=>({w:frame.clientWidth,h:frame.clientHeight}));assert.deepEqual(size,{w:w*96,h:h*96},'zoom preserves the book trim');}
    assert.ok(margin>0);assert.deepEqual(errors,[]);
   }finally{await page.close();}
  });
 }
});

test('screen pagination leaves printable export geometry unchanged',()=>{
 const dom=new JSDOM('');globalThis.document=dom.window.document;globalThis.NodeFilter=dom.window.NodeFilter;
 const p=manuscript('English'),html=printBookHTML(p,{proof:false});dom.window.close();delete globalThis.document;delete globalThis.NodeFilter;
 assert.match(html,/@page\{size:5\.5in 8\.5in;margin:0\.7in/);
 assert.match(html,/<body class="">/);
 assert.doesNotMatch(html,/data-proof-section|column-fill:auto/);
 assert.match(html,/FINAL CHAPTER MARKER/);
});
