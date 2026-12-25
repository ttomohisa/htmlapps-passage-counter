// Check real scroll geometry rather than requiring a particular CSS positioning strategy.
// Test offline distributions with Chrome's synthetic camera; no user media or network.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';

const out='test-results/workspace-scroll';
// 00:30 JST on the 24th, still the 23rd in UTC. Only Date is fixed; timers run normally.
const tokyoMidnight='2026-12-23T15:30:00.123Z';
const phase=(page,value)=>page.waitForFunction(v=>document.querySelector('#appMain')?.dataset.phase===v,value,{timeout:60000});

async function scrollRecords(page,label) {
  assert(await page.locator('.support-panel').isVisible(),label+': record panel not open');
  const result=await page.evaluate(async()=>{
    const console=document.querySelector('.measure-console'),records=document.querySelector('.support-panel');
    const initial=scrollY,end=document.scrollingElement.scrollHeight-innerHeight;
    const rect=el=>el.getBoundingClientRect();
    const controls=[...records.querySelectorAll('input:not([hidden]),button')];
    const hits=new Set(),step=Math.max(48,Math.min(100,innerHeight/4));
    const positions=new Set([0,end,...controls.map(el=>scrollY+rect(el).top+rect(el).height/2-innerHeight/2)]);
    for(let y=0;y<=end;y+=step)positions.add(y);
    const at=async y=>{scrollTo({top:y,behavior:'instant'});await new Promise(requestAnimationFrame);};
    try {
      for(const y of [...positions].sort((a,b)=>a-b)){
        await at(y);
        const a=rect(console),b=rect(records);
        if(a.width&&a.height&&Math.min(a.right,b.right)>Math.max(a.left,b.left)+1&&
           Math.min(a.bottom,b.bottom,innerHeight)>Math.max(a.top,b.top,0)+1)
          return {problem:'Count controls overlap the record panel',y:scrollY,console:a.toJSON(),records:b.toJSON()};
        const head=rect(document.querySelector('.app-header')),dock=rect(document.querySelector('#liveDock'));
        for(const el of controls){
          const r=rect(el),x=r.x+r.width/2,cy=r.y+r.height/2;
          // Skip natural occlusion by the sticky header or mobile dock. Each control
          // must still be hit in the unobscured viewport at another scroll position.
          if(cy<=Math.max(0,head.bottom)+1||cy>=Math.min(innerHeight,dock.height?dock.top:innerHeight)-1)continue;
          const target=document.elementFromPoint(x,cy);
          // A transient status message can legitimately cover a control at one
          // offset. It must still be hit at another offset (checked below).
          if(target?.closest('#appToast'))continue;
          if(!el.contains(target))return {problem:'Record control obscured',control:el.id,y:scrollY,hit:target?.id||target?.className};
          hits.add(el.id);
        }
      }
      return {missed:controls.filter(el=>!hits.has(el.id)).map(el=>el.id)};
    } finally {await at(initial);}
  });
  assert(!result.problem,label+': '+JSON.stringify(result));
  assert.deepEqual(result.missed,[],label+': unreachable record control(s)');
}

async function checkHelpLayout(page,width,height,lang){
  await page.setViewportSize({width,height});
  const result=await page.evaluate(()=>{
    const h=document.querySelector('#helpDialog');
    const read=type=>Array.from(h.querySelectorAll('[data-help-layout="'+type+'"]'),el=>({
      text:el.innerText,shown:el.checkVisibility()
    }));
    const fallback=h.querySelector('[data-help-fallback]');
    return {desktop:read('desktop'),mobile:read('mobile'),fallback:fallback?.checkVisibility(),
      fallbackOffered:document.querySelector('#fileFallbackButton').checkVisibility(),
      body:h.querySelector('#helpDialogBody').innerText,
      overflow:h.scrollWidth>h.clientWidth+1||h.querySelector('#helpDialogBody').scrollWidth>h.querySelector('#helpDialogBody').clientWidth+1};
  });
  const label=width+'x'+height+' / '+lang;
  for(const [layout,expected] of [['desktop',width>820],['mobile',width<=820]]){
    assert(result[layout].length>0,label+': missing '+layout+' guidance');
    for(const item of result[layout]){
      assert.equal(item.shown,expected,label+': '+layout+' guidance');
      if(!expected)assert(!result.body.includes(item.text.trim()),label+': irrelevant '+layout+' guidance leaks into rendered Help');
      else assert(item.text.trim(),label+': empty '+layout+' Help');
    }
  }
  assert.equal(result.fallback,result.fallbackOffered,label+': fallback instructions must match the actual file picker');
  assert(!result.overflow,label+': clipped Help');
}

async function help(page,width,height){
  // Make the ordinary file selector visible so instructions can be compared
  // directly against the actual control, even as an open dialog crosses breakpoints.
  await page.locator('#sourceMode').selectOption('file');
  const fileBox=page.locator('#videoSourceBox');
  if(await fileBox.getAttribute('open')===null)await fileBox.locator('summary').click();
  assert(await page.locator('#videoFile').isVisible());
  for(const lang of ['ja','en']){
    if(await page.locator('html').getAttribute('lang')!==lang)await page.locator('#languageButton').click();
    await page.locator('#helpButton').click();
    const dialog=page.locator('#helpDialog');
    await dialog.waitFor({state:'visible'});
    assert.equal(await dialog.locator('[data-i18n="helpBasicsTitle"]').innerText(),lang==='ja'?'計測の始め方':'Start a count');
    // Include optional guidance in rendered-text checks, just as a reader could.
    for(const topic of await dialog.locator('.help-topic').all()){
      if(await topic.getAttribute('open')===null)await topic.locator('summary').click();
    }
    for(const [w,h] of [[width,height],[820,height],[821,height],[width,height]])await checkHelpLayout(page,w,h,lang);
    // A click retargeted to the dialog after a crossing drag is not a backdrop click.
    const head=await dialog.locator('h2').boundingBox();
    const inside={x:head.x+3,y:head.y+head.height/2},outside={x:2,y:inside.y};
    for(const [from,to] of [[inside,outside],[outside,inside],[outside,{x:2,y:inside.y+20}]]){
      await page.mouse.move(from.x,from.y);await page.mouse.down();
      await page.mouse.move(to.x,to.y,{steps:5});await page.mouse.up();
      assert(await dialog.isVisible(),'Crossing or dragging on the backdrop must not close Help');
    }
    await page.mouse.click(outside.x,outside.y,{button:'right'});
    assert(await dialog.isVisible(),'Secondary click must not close Help');
    await page.mouse.move(outside.x,outside.y);await page.mouse.down();
    await dialog.dispatchEvent('pointercancel',{pointerType:'mouse',pointerId:1,isPrimary:true});
    await page.mouse.up();
    assert(await dialog.isVisible(),'Canceled backdrop press must not close Help');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.body.classList.contains('help-scroll-locked')&&document.activeElement?.id==='helpButton');
    await page.locator('#helpButton').click();
    if(width<=820)await page.touchscreen.tap(outside.x,outside.y);else await page.mouse.click(outside.x,outside.y);
    await page.waitForFunction(()=>!document.body.classList.contains('help-scroll-locked')&&!document.querySelector('#helpDialog').open);
  }
}

// A fixed mobile dock must leave enough usable viewport for keyboard focus,
// not just allow Playwright to scroll/click controls with a pointer.
async function shortDockFocus(page){
  const original=page.viewportSize();
  const resize=async size=>{
    const old=page.viewportSize();
    await page.setViewportSize(size);
    if((old.width>=old.height)!==(size.width>=size.height)){
      // Orientation changes intentionally interrupt camera counting so the
      // operator can verify the line again. Do not suppress other failures.
      await phase(page,'interrupted');
      assert.match(await page.locator('#statusDetails').textContent(),
        /画面の向きが変わったため|The screen orientation changed/);
      const resume=page.locator(size.width<=820?'#dockResume':'#beginCount');
      await resume.click();
      await phase(page,'counting');
    }else{
      await phase(page,'counting');
    }
  };
  for(const [width,height] of [[740,320],[320,300]]){
    await resize({width,height});
    await page.locator('#liveDock').waitFor({state:'visible'});
    await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));
    await page.locator('#helpButton').focus();
    const expected=['plusA','plusB'];
    if(await page.locator('#videoSeek').isVisible()&&await page.locator('#videoSeek').isEnabled())expected.push('videoSeek');
    const reached=new Set();
    for(let i=0;i<40;i++){
      await page.keyboard.press('Tab');
      const focus=await page.evaluate(async()=>{
        await new Promise(requestAnimationFrame);
        const el=document.activeElement,r=el.getBoundingClientRect(),dock=document.querySelector('#liveDock');
        const y=r.top+r.height/2,target=document.elementFromPoint(r.left+r.width/2,y);
        return {id:el.id,top:r.top,bottom:r.bottom,head:document.querySelector('.app-header').getBoundingClientRect().bottom,
          dock: dock.getBoundingClientRect().top,covered:dock.contains(target)};
      });
      if(expected.includes(focus.id)){
        assert(!focus.covered&&focus.bottom<=focus.dock+1&&focus.top>=focus.head-1,
          'Keyboard focus hidden in '+width+'x'+height+': '+JSON.stringify(focus));
        reached.add(focus.id);
      }
      if(reached.size===expected.length)break;
    }
    assert.deepEqual([...reached].sort(),expected.sort(),'Keyboard cannot reach live controls at '+width+'x'+height);
  }
  await resize(original);
}

async function measure(page,width){
  const mobile=width<=820,toggle=mobile?'#dockSettings':'#focusToggle';
  const act=id=>page.locator(id).click();
  await page.locator('#sourceMode').selectOption('camera');
  await act('#cameraStart');await phase(page,'ready');
  await scrollRecords(page,'camera ready');
  const check=mobile?'#dockStart':'#testButton';
  await act(check);await phase(page,'testing');await scrollRecords(page,'setup check');
  await act(check);await act(mobile?'#dockStart':'#beginCount');await phase(page,'counting');
  assert(await page.locator('.support-panel').isHidden(),'Intentional focused measurement view');
  if(width===1308||width===320)await shortDockFocus(page);
  await act(toggle);await scrollRecords(page,'live settings');
  if(width===1308){
    await act('#plusA');
    const pending=page.waitForEvent('download');await act('#downloadButton');
    const dl=await pending;
    assert.equal(dl.suggestedFilename(),'evening-count.csv','Keep user-edited file name');
    const chunks=[];for await(const chunk of await dl.createReadStream())chunks.push(chunk);
    const csv=Buffer.concat(chunks).toString('utf8');
    assert(csv.includes('"'+tokyoMidnight+'"')&&csv.includes('"manual_adjustment"'),'Event timestamps stay exact UTC in CSV');
  }
  await act(toggle);await act(mobile?'#dockPause':'#pauseCount');await phase(page,'paused');
  if(await page.locator('.support-panel').isHidden())await act(toggle);
  await scrollRecords(page,'paused settings');
  if(mobile && await page.locator('#dockFinish').isHidden())await act(toggle);
  await act(mobile?'#dockFinish':'#finishCount');await phase(page,'done');
  await scrollRecords(page,'finished result');
  const name=page.locator('#outputFilename');
  await name.click();await name.fill('passages');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(()=>document.activeElement?.id),'bundleButton','Keyboard reaches ZIP from filename');
  const pending=page.waitForEvent('download');await page.keyboard.press('Enter');
  assert.match((await pending).suggestedFilename(),/\.zip$/i,'Keyboard activates the real bundle export');
  await act('#resetButton');await act('#cancelReset');await phase(page,'done');
  assert(await page.locator('#bundleButton').isEnabled(),'Cancel keeps the record available');
  await page.reload();await page.locator('#savedList .saved-session button').first().click();
  await phase(page,'done');await scrollRecords(page,'reopened saved result');
  if(width===1308){
    await page.locator('#outputFilename').fill('next-round');await act('#newSession');
    const confirm=page.locator('#confirmDialog');
    if(await confirm.isVisible())await confirm.locator('#confirmReset').click();
    await phase(page,'idle');assert.equal(await name.inputValue(),'next-round','A new session keeps the custom export name');
    const expected=await page.evaluate(()=>new Date().toLocaleDateString(document.documentElement.lang==='ja'?'ja-JP':'en-US'));
    assert.equal(await page.locator('#sessionName').inputValue(),'Passage Counter '+expected);
  }
}

await mkdir(out,{recursive:true});
const browser=await chromium.launch({
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']
});
try {
  for(const [edition,width,height,touch,live] of [
    ['readable',1308,768,false,true],['readable',1280,568,false,false],
    ['self-extract',821,400,false,true],['self-extract',820,680,true,false],
    ['readable',768,360,true,false],['self-extract',320,568,true,true]
  ]){
    const label=edition+' '+width+'x'+height;
    const context=await browser.newContext({viewport:{width,height},locale:'ja-JP',hasTouch:touch,timezoneId:'Asia/Tokyo',
      isMobile:touch,permissions:['camera'],offline:true,reducedMotion:'reduce',acceptDownloads:true});
    const page=await context.newPage(),errors=[],requests=[];
    page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
    try{
      const file=edition==='readable'?'dist/index.html':'dist/index.self-extract.html';
      if(width===1308)await page.clock.setFixedTime(new Date(tokyoMidnight));
      await page.goto(pathToFileURL(resolve(file)).href);await phase(page,'idle');
      await scrollRecords(page,label+' idle');
      if(width===1308){
        assert.equal(await page.locator('#sessionName').inputValue(),'Passage Counter 2026/12/24');
        assert.equal(await page.locator('#outputFilename').inputValue(),'passage-counter-2026-12-24','Default filename uses the local calendar day');
        await page.locator('#outputFilename').evaluate(el=>el.scrollIntoView({block:'center'}));
        await page.screenshot({path:out+'/desktop-records.png'});
        await page.locator('#outputFilename').fill('evening-count');
      }
      await help(page,width,height);
      await scrollRecords(page,label+' file settings');
      if(width===1308)assert.equal(await page.locator('#outputFilename').inputValue(),'evening-count','Language and layout changes keep a custom filename');
      if(live)await measure(page,width);
      assert.deepEqual(errors,[],label+': browser errors');assert.deepEqual(requests,[],label+': unexpected network');
      console.log('[workspace-scroll] PASS '+label+(live?' (including synthetic session)':''));
    }catch(e){
      await page.screenshot({path:out+'/failure-'+width+'.png'}).catch(()=>{});throw e;
    }finally{await context.close();}
  }
}finally{await browser.close();}
