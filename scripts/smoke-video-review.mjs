// Exercise the real finished-session review on both generated distributions.
// Synthetic local clips only. No camera, external network, or real subjects.
import assert from 'node:assert/strict';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {mkdir,readFile} from 'node:fs/promises';
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH,headless:true}:{channel:'chrome',headless:true});
const phase=(p,v)=>p.waitForFunction(x=>document.querySelector('#appMain')?.dataset.phase===x,v,{timeout:60000});
const shown=(p,s)=>p.locator(s).waitFor({state:'visible',timeout:20000});
async function makeClip(p,length){
 return Buffer.from(await p.evaluate(async length=>{
  const c=document.createElement('canvas');c.width=160;c.height=120;
  const g=c.getContext('2d'),stream=c.captureStream(15),chunks=[];
  const r=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
  const done=new Promise(resolve=>r.onstop=resolve);
  r.ondataavailable=e=>chunks.push(e.data);
  let i=0;const draw=()=>{g.fillStyle='#eef4ed';g.fillRect(0,0,160,120);g.fillStyle='#16624f';g.fillRect(i++%100,30,50,60);};
  draw();r.start();const t=setInterval(draw,65);await new Promise(r=>setTimeout(r,length));
  clearInterval(t);r.stop();await done;for(const track of stream.getTracks())track.stop();
  return Array.from(new Uint8Array(await new Blob(chunks,{type:'video/webm'}).arrayBuffer()));
 },length));
}
const dbRead=p=>p.evaluate(async()=>{
 const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(['sessions','events'],'readonly'),sessions=tx.objectStore('sessions').getAll(),events=tx.objectStore('events').getAll();
  tx.oncomplete=()=>resolve({sessions:sessions.result,events:events.result});tx.onerror=()=>reject(tx.error);
 });}finally{db.close();}
});
const waitRecord=async p=>{
 for(let i=0;i<100;i++){const d=await dbRead(p);if(d.sessions.some(s=>s.state==='done'&&s.counts?.a===1)&&d.events.some(e=>e.kind==='manual_adjustment'))return d;await p.waitForTimeout(50);}
 throw Error('Finished record did not reach persistent storage');
};
const upload=(p,buf,id='#reviewFile')=>p.locator(id).setInputFiles({name:'review-fixture.webm',mimeType:'video/webm',buffer:buf});
const openReview=async p=>{await p.locator('#videoReview>summary').click();};
async function playAndSeek(p,expected){
 await shown(p,'#reviewPlayer');
 assert.equal(await p.locator('#reviewMedia video').evaluate(v=>v.paused),true);
 await p.locator('#reviewEvent').selectOption({index:1});
 await p.locator('#reviewJump').click();
 await p.waitForFunction(ms=>Math.abs(document.querySelector('#reviewMedia video').currentTime*1000-ms)<125,expected);
 assert.equal(await p.locator('#reviewMedia video').evaluate(v=>v.paused),true);
 await p.locator('#reviewLeadIn').click();
 await p.waitForFunction(ms=>Math.abs(document.querySelector('#reviewMedia video').currentTime*1000-Math.max(0,ms-3000))<125,expected);
 await p.locator('#reviewSeek').focus();await p.keyboard.press('Home');
 await p.locator('#reviewPlay').click();
 await p.waitForFunction(()=>{const v=document.querySelector('#reviewMedia video');return v&&!v.paused&&v.currentTime>0.08;});
 await p.locator('#reviewPlay').click();assert(await p.locator('#reviewMedia video').evaluate(v=>v.paused));
}
try{
 await mkdir('test-results/video-review',{recursive:true});
 for(const [edition,width,height,lang] of [['index.html',1280,780,'ja'],['index.self-extract.html',320,660,'en'],['index.html',390,844,'ja']]){
  const mobile=width<=820,label=edition+' '+width+' '+lang;
  const context=await browser.newContext({viewport:{width,height},locale:lang==='ja'?'ja-JP':'en-US',hasTouch:mobile,isMobile:mobile,offline:true});
  const page=await context.newPage(),errors=[],requests=[];
  page.on('pageerror',err=>errors.push(err.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
  await context.addInitScript(()=>{
   window.cameraRequests=0;window.workerInit=0;window.workerFrames=0;
   if(navigator.mediaDevices){navigator.mediaDevices.getUserMedia=()=>{window.cameraRequests++;return Promise.reject(Error('Unexpected camera request'));};}
   const original=Worker.prototype.postMessage;
   Worker.prototype.postMessage=function(m,...args){if(m?.type==='init')window.workerInit++;if(m?.type==='detect')window.workerFrames++;return original.call(this,m,...args);};
   // Keep the real decoder, bytes and native buffered/seekable ranges. In
   // an isolated review load only, hide the finite metadata and reject the
   // high end seek. A buffered prefix is not a verified full duration.
   const proto=HTMLMediaElement.prototype,duration=Object.getOwnPropertyDescriptor(proto,'duration'),
     currentTime=Object.getOwnPropertyDescriptor(proto,'currentTime');
   const unresolved=media=>window.unresolvedReview&&!media.id&&media.tagName==='VIDEO';
   Object.defineProperty(proto,'duration',{...duration,get(){
    return unresolved(this)?Infinity:duration.get.call(this);
   }});
   Object.defineProperty(proto,'currentTime',{...currentTime,set(value){
    if(unresolved(this)&&value>=1e6){
     window.reviewEndFault={nativeDuration:duration.get.call(this),
       buffered:this.buffered.length?this.buffered.end(this.buffered.length-1):0,
       seekable:this.seekable.length?this.seekable.end(this.seekable.length-1):0};
     throw new DOMException('Injected unavailable end seek','InvalidStateError');
    }
    return currentTime.set.call(this,value);
   }});
   // Hold a real review-media loadeddata callback, not the original analysis
   // source. Releasing it after cancellation exercises the discarded generation.
   const add=HTMLMediaElement.prototype.addEventListener;
   HTMLMediaElement.prototype.addEventListener=function(type,fn,...args){
    if(window.holdReview&&type==='loadeddata'&&!this.id&&this.tagName==='VIDEO'){
      return add.call(this,type,event=>{window.releaseHeldReview=()=>fn.call(this,event);},...args);
    }
    return add.call(this,type,fn,...args);
   };
  });
  try{
   await page.goto(pathToFileURL(resolve('dist',edition)).href);await phase(page,'idle');
   if(await page.locator('html').getAttribute('lang')!==lang)await page.locator('#languageButton').click();
   assert(await page.locator('#videoReview').isHidden());
   // A known four-second, constant fixture makes the unavailable-duration
   // negative control meaningful: a native range would otherwise match.
   const clip=width===1280?await readFile(new URL('../tests/fixtures/moving-block.webm',import.meta.url)):await makeClip(page,3000),
     wrong=await makeClip(page,850);
   await page.locator('#sourceMode').selectOption('file');await page.locator('#analysisMode').selectOption('realtime');
   await upload(page,clip,'#videoFile');await phase(page,'ready');
   await page.locator(mobile?'#dockStart':'#beginCount').click();await phase(page,'counting');
   await page.locator('#countViewToggle').click();
   await page.waitForFunction(()=>document.querySelector('#cameraFeed').currentTime>.35);
   await page.locator('#countViewPause').click();await phase(page,'paused');
   await page.locator('#plusA').click();await page.locator('#countViewFinish').click();await phase(page,'done');
   assert(await page.locator('#videoReview').isHidden(),'Masked counts never expose review');
   assert.equal(await page.locator('#reviewMedia video').count(),0);
   const before=await waitRecord(page),evt=before.events.find(e=>e.kind==='manual_adjustment');
   assert(Number.isFinite(evt.sourceTimeMs));
   const totals=await page.locator('#countTotal').innerText();
   await page.locator('#countViewReveal').click();await shown(page,'#videoReview');
   assert.equal(await page.locator('#videoReview').getAttribute('open'),null);
   await page.waitForTimeout(100);const active=await page.evaluate(()=>[window.cameraRequests,window.workerInit,window.workerFrames]);
   await openReview(page);await playAndSeek(page,evt.sourceTimeMs);
   assert.equal(await page.locator('#countTotal').innerText(),totals);
   assert.deepEqual(await dbRead(page),before,'Read-only review must not rewrite records');
   assert.deepEqual(await page.evaluate(()=>[window.cameraRequests,window.workerInit,window.workerFrames]),active,'Review must not run detection or request media');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.locator('#reviewEvent').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/video-review/'+width+'-'+lang+'-retained.png'});
   await page.locator('#videoReview>summary').click();await page.waitForFunction(()=>!document.querySelector('#reviewMedia video'));
   await page.reload();await phase(page,'idle');await page.locator('#savedList .saved-session button').first().waitFor();
   await page.locator('#savedList .saved-session button').first().click();await phase(page,'done');
   assert.equal(await page.locator('#videoReview').getAttribute('open'),null);
   await openReview(page);
   assert(await page.locator('#reviewPlayer').isHidden());
   assert.equal(await page.locator('#reviewFallback').isVisible(),mobile);
   await page.locator('#reviewFile').setInputFiles({name:'bad.webm',mimeType:'video/webm',buffer:Buffer.from('not a video')});
   await page.locator('#reviewStatus[data-kind="error"]').waitFor();
   assert(await page.locator('#reviewPlayer').isHidden());
   await upload(page,wrong);await page.waitForFunction(()=>/duration differs|長さが異なります/.test(document.querySelector('#reviewStatus')?.textContent));
   assert(await page.locator('#reviewPlayer').isHidden());assert.deepEqual(await dbRead(page),before);
   if(width===1280){
    await page.evaluate(()=>{window.unresolvedReview=true;window.reviewEndFault=null;});
    await upload(page,clip);
    await page.waitForFunction(()=>window.reviewEndFault!==null);
    const fault=await page.evaluate(()=>window.reviewEndFault);
    assert(Math.abs(fault.nativeDuration-4)<.25,'Known real fixture duration');
    assert(Math.abs(Math.max(fault.buffered,fault.seekable)-4)<.25,'Actual native range would otherwise match');
    await page.waitForFunction(()=>!document.querySelector('#reviewPlayer').hidden||
      document.querySelector('#reviewStatus').dataset.kind==='error');
    assert(await page.locator('#reviewPlayer').isHidden(),'Unresolved EOF must never substitute a native buffered/seekable range');
    assert.match(await page.locator('#reviewStatus').innerText(),/長さを確認できません|Could not determine the duration/);
    assert.deepEqual(await dbRead(page),before);
    await page.evaluate(()=>window.unresolvedReview=false);
   }
   await page.evaluate(()=>window.holdReview=true);
   await upload(page,clip);
   await page.waitForFunction(()=>typeof window.releaseHeldReview==='function');
   await page.locator('#reviewCancel').click();
   await page.evaluate(()=>{window.holdReview=false;window.releaseHeldReview();});
   assert(await page.locator('#reviewPlayer').isHidden());
   await upload(page,clip,mobile?'#reviewFallbackFile':'#reviewFile');await playAndSeek(page,evt.sourceTimeMs);
   assert.deepEqual(await dbRead(page),before);
   assert.deepEqual(await page.evaluate(()=>[window.cameraRequests,window.workerInit,window.workerFrames]),[0,0,0]);
   await page.locator('#videoReview>summary').scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/video-review/'+width+'-'+lang+'-restored.png'});
   await page.locator('#newSession').click();await page.locator('#cancelReset').click();
   assert(await page.locator('#reviewPlayer').isVisible(),'Cancel switching preserves review');
   await page.locator('#newSession').click();await page.locator('#confirmReset').click();await phase(page,'idle');
   assert(await page.locator('#videoReview').isHidden());assert.equal(await page.locator('#reviewMedia video').count(),0);
   assert.deepEqual(await dbRead(page),before,'Switching away retains completed record');
   if(width===1280){
    // A legacy completed record without stored source duration and more events
    // than fit on one selector page. Only this disposable test DB is modified.
    const extra=await page.evaluate(async ({record,base})=>{
     const session=JSON.parse(JSON.stringify(record));session.runtimeInfo.sourceDurationMs=null;
     const rows=Array.from({length:51},(_,i)=>({...base,eventId:crypto.randomUUID(),
       ordinal:base.ordinal+i+1,sourceTimeMs:1000+i*10,kind:'auto',delta:1,referenceEventId:null}));
     session.counts.a+=rows.length;session.counts.autoA+=rows.length;
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     try{await new Promise((resolve,reject)=>{
      const tx=db.transaction(['sessions','events'],'readwrite');
      tx.objectStore('sessions').put(session);for(const row of rows)tx.objectStore('events').put(row);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
     });}finally{db.close();}
     return rows.length;
    },{record:before.sessions[0],base:evt});
    const legacy=await dbRead(page);
    await page.reload();await phase(page,'idle');await page.locator('#savedList .saved-session button').first().click();await phase(page,'done');
    await openReview(page);await upload(page,clip);await shown(page,'#reviewAccept');
    assert(await page.locator('#reviewPlayer').isHidden(),'Unknown original duration requires explicit opt-in');
    await page.locator('#reviewAccept').click();await shown(page,'#reviewPlayer');
    assert.equal(await page.locator('#reviewEvent option').count(),51);
    await page.locator('#reviewNext').click();
    assert.equal(await page.locator('#reviewEvent option').count(),before.events.filter(e=>Number.isFinite(e.sourceTimeMs)).length+extra-50+1);
    await page.locator('#reviewEvent').selectOption({index:1});await page.locator('#reviewJump').click();
    await page.locator('#reviewPrev').click();assert.equal(await page.locator('#reviewEvent option').count(),51);
    assert.deepEqual(await dbRead(page),legacy);
    // Switch away while the new review's decoder is pending. Late completion
    // must not attach footage to the next session.
    await page.evaluate(()=>{window.holdReview=true;window.releaseHeldReview=null;});await upload(page,clip);
    await page.waitForFunction(()=>typeof window.releaseHeldReview==='function');
    await page.locator('#newSession').click();await page.locator('#confirmReset').click();await phase(page,'idle');
    await page.evaluate(()=>{window.holdReview=false;window.releaseHeldReview();});
    assert(await page.locator('#videoReview').isHidden());assert.equal(await page.locator('#reviewMedia video').count(),0);
    assert.deepEqual(await dbRead(page),legacy);
   }
   assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
   console.log('[video-review] PASS '+label);
  }catch(error){await page.screenshot({path:'test-results/video-review/fail-'+width+'.png'}).catch(()=>{});throw error;}
  finally{await context.close();}
 }
}finally{await browser.close();}
