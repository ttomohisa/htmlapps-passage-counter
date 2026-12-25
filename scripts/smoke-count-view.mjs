// Verify the actual generated editions, not a mock UI. No physical camera,
// identities, user media or external URLs are used in these tests.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';

const editions=['dist/index.html','dist/index.self-extract.html'];
const out='test-results/count-view';
const phase=(p,want)=>p.waitForFunction(s=>document.querySelector('#appMain')?.dataset.phase===s,want,{timeout:60000});
const active=(p,want)=>p.waitForFunction(on=>(document.querySelector('#appMain')?.dataset.countView==='true')===on,want);
const number=(p,id)=>p.locator(id).innerText().then(Number);
const visible=async(p,id)=>assert(await p.locator(id).isVisible(),id+' must be visible');
async function enter(p,mobile){
 const b=p.locator('#countViewToggle');await visible(p,'#countViewToggle');
 if(mobile)await b.tap();else{await b.focus();await p.keyboard.press('Enter');}
 await active(p,true);await visible(p,'#countView');
 for(const id of ['#cameraFeed','#cameraStage','#overlay'])assert(await p.locator(id).isHidden(),'No image, overlay or edit target in counts view: '+id);
 for(const id of ['#countViewSource','#countViewPhase','#counterSummary','#countA','#countB','#countViewReveal'])await visible(p,id);
}
async function checkCountLayout(page){
 const layout=await page.locator('#counterSummary').evaluate(summary=>{
   const bar=summary.closest('#countView')?.querySelector('.count-view-bar');
   const top=bar?.getBoundingClientRect().bottom??document.querySelector('.app-header').getBoundingClientRect().bottom;
   const heading=summary.querySelector('#counterHeading').getBoundingClientRect();
   const failures=[];
   // Measure the rendered grid with the production attributes without touching the ledger or the camera.
   for(const node of summary.querySelectorAll('.counter strong')){
     const probe=node.cloneNode(true);
     node.replaceWith(probe);
     try{
       for(const n of [3,4,5,6,7,8,9]){
         probe.textContent='8'.repeat(n);probe.dataset.digits=String(n);
         const range=document.createRange();range.selectNodeContents(probe);
         const value=range.getBoundingClientRect(),box=probe.getBoundingClientRect();
         if(range.getClientRects().length!==1||value.left<box.left-1||value.right>box.right+1)
           failures.push([node.id,n,Math.round(value.width),Math.round(box.width)]);
       }
     }finally{probe.replaceWith(node)}
   }
   return {failures,heading:heading.top,top};
 });
 assert.deepEqual(layout.failures,[],'Both directions fit without wrapping into the correction controls');
 assert(layout.heading>=layout.top-1,'Count heading and timer clear the sticky bar '+JSON.stringify(layout));
}
async function camera(page,{width,lang,edition}){
 const mobile=width===320;
 const use=async sel=>{if(mobile)await page.locator(sel).tap();else await page.locator(sel).click();};
 await page.locator('#helpButton').waitFor();
 if(await page.locator('html').getAttribute('lang')!==lang)await use('#languageButton');
 assert.equal(await page.locator('html').getAttribute('lang'),lang);
 assert(await page.locator('#countViewToggle').isHidden(),'Not offered before source setup');
 await active(page,false);await use('#cameraStart');await phase(page,'ready');
 assert(await page.locator('#countViewToggle').isHidden(),'Setup must keep the preview visible');
 await visible(page,'#cameraStage');
 if(mobile){for(const s of ['#dockStart','#dockStart','#dockStart'])await use(s);}
 else{for(const s of ['#testButton','#testButton','#beginCount'])await use(s);}
 await phase(page,'counting');await active(page,false);await visible(page,'#cameraFeed');
 await checkCountLayout(page);
 // Observe completion of real detector passes, not a timer frozen at its last value.
 await page.evaluate(()=>{
   window.originalCounts=document.querySelector('#counterSummary');
   window.initialStream=document.querySelector('#cameraFeed').srcObject;
   window.completedFrames=0;
   new MutationObserver(()=>window.completedFrames++).observe(document.querySelector('#detectorInfo'),{childList:true});
 });
 if(!mobile){
   // Browser-supplied PiP state: never describe an already floating image as hidden.
   await page.evaluate(()=>Object.defineProperty(document,'pictureInPictureElement',{configurable:true,get:()=>document.querySelector('#cameraFeed')}));
   await use('#countViewToggle');await active(page,false);await visible(page,'#cameraFeed');
   await page.evaluate(()=>delete document.pictureInPictureElement);
 }
 await enter(page,mobile);
 if(!mobile){
   assert.equal(await page.evaluate(()=>document.activeElement?.id),'countViewReveal','Keyboard focus enters the counts-only region');
   for(let i=0;i<5;i++){await page.keyboard.press('Tab');assert(await page.evaluate(()=>!document.activeElement?.closest('.video-panel')),'Tab reached masked controls');}
 }
 assert(await page.evaluate(()=>!('disablePictureInPicture' in document.querySelector('#cameraFeed'))||document.querySelector('#cameraFeed').disablePictureInPicture),'Prevent new PiP while footage is masked');
 const source=await page.locator('#countViewSource').innerText();
 assert.match(source,lang==='ja'?/カメラ使用中.*映像非表示/:/camera on.*preview hidden/i);
 assert.equal(await page.locator('#countViewSource').getAttribute('data-live'),'true');
 const counting=await page.locator('#countViewPhase').innerText();assert.match(counting,lang==='ja'?/計測中/:/counting/i);
 const baseFrames=await page.evaluate(()=>window.completedFrames);
 await page.waitForFunction(n=>window.completedFrames>n+1,baseFrames,{timeout:30000});
 assert(await page.evaluate(()=>window.originalCounts===document.querySelector('#counterSummary')&&document.querySelector('#cameraFeed').srcObject===window.initialStream&&window.initialStream.getVideoTracks()[0].readyState==='live'&&window.cameraRequests===1),'Display choice must preserve count DOM, active source and capture');
 for(const id of ['#countViewPause','#countViewFinish','#countViewCameraStop','#countViewReveal']){
   await visible(page,id);assert(await page.locator(id).isEnabled(),'Working control '+id);
   const hit=await page.locator(id).evaluate(el=>{
     const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
     const target=document.elementFromPoint(x,y);
     return {width:r.width,height:r.height,centerY:y,screenHeight:innerHeight,hit:el.contains(target),top:target?.id||target?.className};
   });
   assert(hit.width>=44&&hit.height>=44&&hit.centerY>=0&&hit.centerY<hit.screenHeight&&hit.hit,'Control unreachable: '+id+' '+JSON.stringify(hit));
 }
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow');
 await page.screenshot({path:out+'/camera-'+edition+'-'+lang+'-'+width+'.png'});
 const before=await number(page,'#countA');await use('#plusA');assert.equal(await number(page,'#countA'),before+1);
 await visible(page,'#undoCorrection');await use('#undoCorrection');assert.equal(await number(page,'#countA'),before);
 await use('#countViewPause');await phase(page,'paused');await active(page,true);
 assert.equal(await page.locator('#countViewSource').innerText(),source,'Pausing counts is not stopping capture');
 assert.notEqual(await page.locator('#countViewPhase').innerText(),counting);
 await use('#countViewResume');await phase(page,'counting');
 await checkCountLayout(page);
 const reveal=page.locator('#countViewReveal');
 if(mobile)await reveal.tap();else{await reveal.focus();await page.keyboard.press('Enter');}
 await active(page,false);await visible(page,'#cameraFeed');
 assert.equal(await page.evaluate(()=>document.activeElement?.id),'countViewToggle','Reveal returns focus to the entry button');
 assert(await page.evaluate(()=>window.originalCounts===document.querySelector('#counterSummary')&&window.initialStream===document.querySelector('#cameraFeed').srcObject&&window.cameraRequests===1),'Reveal must not restart capture');
 assert.equal(await number(page,'#countA'),before);
 await enter(page,mobile);await use('#plusB');const countB=await number(page,'#countB');
 if(!mobile&&lang==='ja'){
   // Reload an unfinished session, not only an already-finished report. Wait
   // for the real B correction to reach the existing v1 event store first.
   await page.waitForFunction(async()=>{
     const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
     try{return await new Promise((resolve,reject)=>{const q=db.transaction('events').objectStore('events').getAll();q.onsuccess=()=>resolve(q.result.some(e=>e.kind==='manual_adjustment'&&e.direction==='B_TO_A'));q.onerror=()=>reject(q.error);});}
     finally{db.close();}
   });
   await page.reload();await page.locator('#helpButton').waitFor();await active(page,false);
   await page.locator('#savedList .saved-session button').first().click();await phase(page,'interrupted');
   assert.equal(await number(page,'#countB'),countB);await active(page,false);
   assert.equal(await page.evaluate(()=>window.cameraRequests),0,'Reopening an interrupted record must not restart capture');
   return;
 }
 if(mobile){
   // Stopping physical capture while deliberately keeping the view open.
   await use('#countViewCameraStop');
   await page.waitForFunction(()=>!document.querySelector('#cameraFeed').srcObject&&window.initialStream.getTracks().every(t=>t.readyState==='ended'));
   await phase(page,'interrupted');await active(page,true);
   assert.notEqual(await page.locator('#countViewPhase').innerText(),counting);
   assert.match(await page.locator('#countViewSource').innerText(),lang==='ja'?/カメラ停止/:/camera off/i);
   assert.equal(await page.locator('#countViewSource').getAttribute('data-live'),'false');
   await visible(page,'#countViewCoverage');await visible(page,'#countViewReveal');
 }else{
   // Normal browser interruption, without invoking the application's handlers.
   await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});document.dispatchEvent(new Event('visibilitychange'));});
   await phase(page,'interrupted');
   await page.evaluate(()=>{delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'));});
   await active(page,true);await visible(page,'#countViewCoverage');
 }
 assert.equal(await number(page,'#countB'),countB);
 assert.match(await page.locator('#countViewCoverage').innerText(),lang==='ja'?/欠測/:/missing/i);
 await use('#countViewFinish');await phase(page,'done');
 // Finishing must not unexpectedly display a camera or final decoded frame.
 await active(page,true);assert(await page.locator('#cameraStage').isHidden());await visible(page,'#countViewReveal');
 // A saved row may already exist from the beginning of the session, even
 // though the finished snapshot is still queued for IndexedDB. Wait for the
 // actual persisted state and count, not merely a previously rendered button.
 const expectedCountA=await number(page,'#countA');
 const finishedStatus=lang==='ja'?'計測終了':'Finished';
 const waitForFinishedRecord=()=>page.waitForFunction(({status,a,b})=>
   [...document.querySelectorAll('#savedList .saved-session small')].some(el=>
     el.textContent.endsWith(' · '+status+' · A→B '+a+' / B→A '+b)),
   {status:finishedStatus,a:expectedCountA,b:countB},{timeout:15000});
 await waitForFinishedRecord();
 const stored=await page.evaluate(async()=>{
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   try{return await new Promise((resolve,reject)=>{
     const tx=db.transaction(['sessions','events'],'readonly');
     const sessions=tx.objectStore('sessions').getAll(),events=tx.objectStore('events').getAll();
     tx.oncomplete=()=>resolve({sessions:sessions.result,events:events.result});
     tx.onabort=tx.onerror=()=>reject(tx.error);
   });}finally{db.close();}
 });
 assert.equal(stored.sessions.length,1,'Exactly one durable session in this context');
 const saved=stored.sessions[0];
 assert.equal(saved.state,'done','Finished snapshot committed to IndexedDB');
 assert(Number.isFinite(Date.parse(saved.endedAt)),'Finished snapshot has an end time');
 assert.equal(saved.counts.a,expectedCountA);
 assert.equal(saved.counts.b,countB);
 assert(stored.events.some(e=>e.sessionId===saved.sessionId&&e.kind==='manual_adjustment'&&e.direction==='B_TO_A'),
   'Correction was committed to the same session');
 await page.reload();await page.locator('#helpButton').waitFor();await active(page,false);
 assert(await page.locator('#countView').isHidden());
 assert.equal(await page.evaluate(()=>window.cameraRequests),0,'Reload must never restart capture');
 await waitForFinishedRecord();
 await page.locator('#savedList .saved-session button').first().click();await phase(page,'done');
 assert.equal(await number(page,'#countB'),countB,'Saved count survives display mode and reload');
 await active(page,false);assert(await page.locator('#countView').isHidden(),'A restored record must not restore display-only mode');
 await page.locator('#newSession').click();
 const confirm=page.locator('#confirmDialog');if(await confirm.isVisible())await confirm.locator('button').last().click();
 await phase(page,'idle');await active(page,false);assert(await page.locator('#countViewToggle').isHidden());
 await page.locator('#sourceMode').selectOption('file');await page.waitForFunction(()=>document.querySelector('#appMain').dataset.source==='file');
 await active(page,false);assert(await page.locator('#countView').isHidden());await visible(page,'#videoFile');
}
async function makeClip(page){
 const data=await page.evaluate(async()=>{
   const c=document.createElement('canvas');c.width=160;c.height=120;const x=c.getContext('2d');
   const s=c.captureStream(8),r=new MediaRecorder(s,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
   r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};const done=new Promise(resolve=>{r.onstop=resolve;});
   let pos=0;const frame=()=>{x.fillStyle='#fff';x.fillRect(0,0,160,120);x.fillStyle='#375';x.fillRect(pos++%150,60,10,10);};
   frame();r.start(200);const timer=setInterval(frame,125);
   await new Promise(resolve=>setTimeout(resolve,6400));clearInterval(timer);r.stop();await done;s.getTracks().forEach(t=>t.stop());
   return new Uint8Array(await new Blob(chunks,{type:'video/webm'}).arrayBuffer()).join(',');
 });
 return Buffer.from(data.split(',').map(Number));
}
async function localVideo(page,clip){
 await page.locator('#sourceMode').selectOption('file');
 await page.locator('#analysisMode').selectOption('realtime');
 await page.locator('#videoFile').setInputFiles({name:'shapes.webm',mimeType:'video/webm',buffer:clip});
 await phase(page,'ready');
 await page.locator('#beginCount').click();await phase(page,'counting');await enter(page,false);
 const source=await page.locator('#countViewSource').innerText();
 assert.match(source,/local video|端末の動画/i);assert.equal(await page.locator('#countViewSource').getAttribute('data-live'),'false');assert(await page.locator('#countViewCameraStop').isHidden(),'No camera-stop control for a local file');
 assert.equal(await page.evaluate(()=>window.cameraRequests),0);
 await page.locator('#countViewPause').click();await phase(page,'paused');
 const media=()=>page.locator('#cameraFeed').evaluate(v=>({url:v.currentSrc,time:v.currentTime,hasStream:!!v.srcObject}));
 const before=await media();assert.match(before.url,/^blob:/);assert.equal(before.hasStream,false);
 await page.locator('#countViewReveal').click();await active(page,false);await visible(page,'#cameraStage');
 assert.deepEqual(await media(),before,'Pausing then revealing must not reopen, rewind or replace the file');
 await enter(page,false);await page.locator('#countViewFinish').click();await phase(page,'done');await active(page,true);
 assert(await page.locator('#cameraStage').isHidden());
}
await mkdir(out,{recursive:true});
const browser=await chromium.launch({channel:'chrome',args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
let clip;
try{for(const [idx,file] of editions.entries()){
 const url=pathToFileURL(resolve(file)).href,edition=idx?'loader':'readable';
 for(const [width,lang] of [[320,'ja'],[320,'en'],[1360,'ja'],[1360,'en'],[1024,idx?'ja':'en']]){
   const video=width===1024;
   const context=await browser.newContext({viewport:{width,height:width===320?568:860},locale:lang,hasTouch:width===320,reducedMotion:'reduce',permissions:['camera']});
   await context.addInitScript(()=>{
     window.cameraRequests=0;
     const media=navigator.mediaDevices,original=media?.getUserMedia.bind(media);
     if(original)Object.defineProperty(media,'getUserMedia',{value:constraints=>{window.cameraRequests++;return original(constraints);}});
   });
   await context.setOffline(true);const page=await context.newPage(),errors=[],external=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
   try{
     await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('#helpButton').waitFor();
     if(video){if(await page.locator('html').getAttribute('lang')!==lang)await page.locator('#languageButton').click();clip??=await makeClip(page);await localVideo(page,clip);}
     else await camera(page,{width,lang,edition});
     assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
     console.log('[count view] PASS',edition,lang,width,video?'local video':'camera, interruption and restore');
   }catch(e){
     await page.screenshot({path:out+'/failure-'+edition+'-'+lang+'-'+width+'.png'}).catch(()=>{});
     console.error('[count view] FAILED',edition,lang,width,{errors,external},e.message);throw e;
   }
   finally{await context.close();}
 }
}}finally{await browser.close();}
