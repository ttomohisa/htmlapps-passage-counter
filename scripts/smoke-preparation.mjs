// Exercise the generated files offline. Permission and first Worker message gates make
// cancellation races repeatable; successful retries use Chrome's real local detector.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';

const out='test-results/preparation';
const phase=(p,value)=>p.waitForFunction(v=>document.querySelector('#appMain')?.dataset.phase===v,value,{timeout:60000});
const prep=p=>p.locator('#sourcePreparation');
const cancel=p=>p.locator('#cancelPreparation');
const status=p=>p.locator('#preparationStatus');
const waitTwoFrames=p=>p.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
function installGates(){
  // Gate only the capabilities this test owns. No app event handler is called by a test.
  const q=window.prepTest={requests:[],streams:[],workerCount:0,terminated:0,holdPermission:false,holdWorker:false};
  const media=navigator.mediaDevices,open=media.getUserMedia.bind(media);
  Object.defineProperty(media,'getUserMedia',{value:async constraints=>{
    const entry={}; q.requests.push(entry);
    if(q.holdPermission){
      q.holdPermission=false;
      await new Promise((resolve,reject)=>{
        entry.allow=resolve;
        entry.deny=()=>reject(new DOMException('Synthetic permission denied','NotAllowedError'));
      });
    }
    const stream=await open(constraints);
    q.streams.push(stream);return stream;
  }});
  const createBitmap=window.createImageBitmap.bind(window);
  window.createImageBitmap=async(...args)=>{
    const image=await createBitmap(...args);
    if(q.holdNextLiveBitmap&&args[0]===document.querySelector('#cameraFeed')&&document.querySelector('#appMain').dataset.phase==='ready'){
      q.holdNextLiveBitmap=false;q.oldBitmap=image;
      await new Promise(resolve=>q.releaseBitmap=resolve);
    }
    return image;
  };
  const BrowserWorker=window.Worker;
  window.Worker=class ObservedWorker extends BrowserWorker{
    constructor(...args){
      super(...args);q.workerCount++;
      const info=[];(q.workers??=[]).push(info);
      this.addEventListener('message',e=>{if(info.length<10)info.push([e.data.type,e.data.stage,e.data.message]);});
      this.holdFirst=q.holdWorker;q.holdWorker=false;
    }
    postMessage(...args){
      if(args[0]?.type==='detect'&&q.failNextInference){
        // Signal a native worker error while one detect request is outstanding.
        // No detector result is supplied and no app failure handler is invoked.
        q.failNextInference=false;
        args[0].frame.close();
        setTimeout(()=>this.dispatchEvent(new ErrorEvent('error',{message:'Synthetic worker failure',cancelable:true})),0);
        return;
      }
      if(args[0]?.type==='init'&&q.corruptOneModel){
        // Fault injection on a fresh message copy, not on the app's model assets.
        // This exercises a real unpack error; a retry still sees the original data.
        q.corruptOneModel=false;
        const m=args[0];args[0]={...m,assets:{...m.assets,model:{...m.assets.model,base64:'AA=='}}};
      }
      if(!this.holdFirst){super.postMessage(...args);return;}
      this.holdFirst=false;
      // Hold the real init message. Releasing it after terminate() must not resurrect
      // the canceled source or break the next one. No fake detector result is injected.
      q.releaseWorker=()=>{q.releaseWorker=undefined;super.postMessage(...args);};
    }
    terminate(){q.terminated++;return super.terminate();}
  };
}
async function loadingActions(page,mobile,lang){
  assert(await prep(page).isVisible()&&await cancel(page).isVisible()&&await cancel(page).isEnabled());
  assert(await status(page).innerText(), 'Preparation must explain what is happening');
  assert.equal(await status(page).getAttribute('role'),'status');
  const focused=await cancel(page).evaluate(el=>{
    const r=el.getBoundingClientRect();
    return {w:r.width,h:r.height,overflow:document.documentElement.scrollWidth>innerWidth+1};
  });
  assert(!focused.overflow,'Preparation overflows at '+page.viewportSize().width+'px');
  if(mobile)assert(focused.w>=44&&focused.h>=44,'Make cancel tappable on a phone');
  const before=await status(page).innerText();
  await page.locator('#languageButton').click();await waitTwoFrames(page);
  assert.notEqual(await status(page).innerText(),before,'Current loading status must follow a language change');
  await page.locator('#languageButton').click();
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  await page.locator('#helpButton').click();await page.locator('#helpDialog').waitFor({state:'visible'});
  await page.keyboard.press('Escape');await page.locator('#helpDialog').waitFor({state:'hidden'});
  await phase(page,'loading');assert(await prep(page).isVisible(),'Help must not cancel preparation');
}
async function clickCancel(page,mobile){
  if(mobile)await cancel(page).tap();
  else{await cancel(page).focus();await page.keyboard.press('Enter');}
  await phase(page,'idle');assert(await prep(page).isHidden());
  assert(await page.locator('#beginCount').isDisabled(),'Cancel must not allow counting');
}
async function permissionRaces(page,mobile,lang) {
  const open=page.locator('#cameraStart');
  await page.evaluate(()=>{window.prepTest.holdPermission=true;});
  await open.click();await phase(page,'loading');
  await page.waitForFunction(()=>typeof window.prepTest.requests[0]?.allow==='function');
  assert.equal(await prep(page).getAttribute('data-stage'),'permission');
  await loadingActions(page,mobile,lang);assert(await open.isDisabled());
  assert.equal(await page.evaluate(()=>window.prepTest.requests.length),1);
  await page.screenshot({path:out+'/waiting-'+lang+'-'+page.viewportSize().width+'.png'});
  await clickCancel(page,mobile);
  await page.locator('#sourceMode').selectOption('file');
  await page.waitForFunction(()=>document.querySelector('#appMain').dataset.source==='file');
  await page.evaluate(()=>window.prepTest.requests[0].allow());
  await page.waitForFunction(()=>window.prepTest.streams.length===1&&window.prepTest.streams[0].getTracks().every(t=>t.readyState==='ended'));
  await phase(page,'idle');assert.equal(await page.locator('#cameraFeed').evaluate(v=>v.srcObject),null);
  assert(await page.locator('#videoFile').isEnabled());
  await page.locator('#sourceMode').selectOption('camera');
  // An old denial delivered during a fresh attempt cannot overwrite the new status.
  await page.evaluate(()=>window.prepTest.holdPermission=true);await open.click();await phase(page,'loading');
  await clickCancel(page,mobile);
  await page.evaluate(()=>window.prepTest.holdPermission=true);await open.click();await phase(page,'loading');
  await page.evaluate(()=>window.prepTest.requests[1].deny());await waitTwoFrames(page);
  await phase(page,'loading');assert.equal(await prep(page).getAttribute('data-stage'),'permission');
  await page.evaluate(()=>window.prepTest.requests[2].deny());await phase(page,'error');
  assert(await prep(page).isHidden()&&await open.isEnabled());
  assert.match(await page.locator('#statusDetails').innerText(),lang==='ja'?/許可|権限/:/permission|allow/i);
}
async function sourceSwitch(page,mobile,clip){
  const workerCount=()=>page.evaluate(()=>window.prepTest.workerCount);
  const before=await workerCount();
  // The implementation must actually opt into the background worker on a capable
  // browser. A loading spinner over the old blocking path is not a passing test.
  await page.evaluate(()=>{window.prepTest.holdWorker=true;});await page.locator('#cameraStart').click();
  await page.waitForFunction(()=>typeof window.prepTest.releaseWorker==='function',null,{timeout:60000});
  assert((await workerCount())>before,'Embedded detector did not use a background worker');
  await page.waitForFunction(()=>document.querySelector('#cameraFeed').srcObject?.active);
  await loadingActions(page,mobile,await page.locator('html').getAttribute('lang'));
  await clickCancel(page,mobile);
  assert(await page.evaluate(()=>window.prepTest.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended'))),'Cancel closes the active camera tracks');
  await page.waitForFunction(()=>window.prepTest.terminated>0);
  await page.locator('#sourceMode').selectOption('file');
  await page.evaluate(()=>window.prepTest.releaseWorker());await waitTwoFrames(page);
  assert(await prep(page).isHidden());assert.equal(await page.locator('#sourceMode').inputValue(),'file');
  // Hold the analogous local-video initialisation, then retry through the same
  // picker with the same file. Camera permission must never be requested for it.
  const cameraRequests=await page.evaluate(()=>window.prepTest.requests.length);
  await page.evaluate(()=>window.prepTest.holdWorker=true);await page.locator('#videoFile').setInputFiles(clip);
  await page.waitForFunction(()=>typeof window.prepTest.releaseWorker==='function',null,{timeout:60000});
  await phase(page,'loading');await clickCancel(page,mobile);
  assert.equal(await page.locator('#cameraFeed').evaluate(v=>v.hasAttribute('src')||Boolean(v.srcObject)),false,'Cancel must release the movie');
  assert(await page.locator('#videoFile').isEnabled());await page.evaluate(()=>window.prepTest.releaseWorker());
  await page.evaluate(()=>window.prepTest.corruptOneModel=true);
  await page.locator('#videoFile').setInputFiles(clip);await page.waitForFunction(()=>['ready','error'].includes(document.querySelector('#appMain').dataset.phase),null,{timeout:60000});
  assert.equal(await page.locator('#appMain').getAttribute('data-phase'),'error',JSON.stringify(await page.evaluate(()=>window.prepTest.workers)));
  assert(await prep(page).isHidden()&&await page.locator('#videoFile').isEnabled());
  assert.match(await page.locator('#statusDetails').innerText(),/モデル|model/i,'Report the model fault, not a corrupt video');
  await page.locator('#videoFile').setInputFiles(clip);await phase(page,'ready');
  assert(await prep(page).isHidden());assert(await page.locator('#beginCount').isEnabled());
  assert.equal(await page.evaluate(()=>window.prepTest.requests.length),cameraRequests);
}
// Compare real, completed inference on the fixed four-second input with and without
// frames shown. Sample timestamps and auto events should agree; analysis wall times,
// IDs and volatile throughput measurements are intentionally not compared.
async function sequentialResult(page,masked){
  await page.evaluate(()=>{
    const video=document.querySelector('#cameraFeed'),fps=document.querySelector('#detectorInfo');
    window.prepTest.samples=[];
    new MutationObserver(()=>{
      if(document.querySelector('#appMain').dataset.phase==='counting'&&/^[0-9]+(?:\.[0-9]+)? fps$/.test(fps.textContent))
        window.prepTest.samples.push(Math.round(video.currentTime*1000));
    }).observe(fps,{childList:true});
  });
  await page.locator('#beginCount').click();await phase(page,'counting');
  if(masked){
    await page.locator('#countViewToggle').click();
    assert.equal(await page.locator('#appMain').getAttribute('data-count-view'),'true');
  }
  await phase(page,'done');
  assert.equal(await page.locator('#appMain').getAttribute('data-count-view')==='true',masked);
  await page.waitForFunction(()=>Array.from(document.querySelectorAll('#savedList small')).some(e=>/計測終了|Finished/.test(e.textContent)));
  const evidence=await page.evaluate(async()=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    try{
      return await new Promise((resolve,reject)=>{
        const tx=db.transaction(['sessions','events'],'readonly'),sessions=tx.objectStore('sessions').getAll(),events=tx.objectStore('events').getAll();
        tx.oncomplete=()=>{
          const saved=sessions.result.find(s=>s.state==='done');
          if(!saved){reject(Error('Missing finished record'));return;}
          resolve({samples:window.prepTest.samples,counts:[saved.counts.a,saved.counts.b],
            source:saved.sourceType,coverage:(saved.coverageIntervals||[]).map(i=>i.type),
            events:events.result.filter(e=>e.sessionId===saved.sessionId).map(e=>[e.kind,e.direction,e.sourceTimeMs])});
        };
        tx.onabort=tx.onerror=()=>reject(tx.error);
      });
    }finally{db.close();}
  });
  assert.equal(evidence.source,'file');assert.deepEqual(evidence.coverage,['observed'],'A continuous video has no missing segment');
  assert(evidence.events.every(e=>e[0]==='auto'),'No manual counts in the comparison');
  assert.deepEqual(evidence.samples,[...Array.from({length:40},(_,i)=>i*100),3999],'All 41 decoded media positions must actually be analyzed');
  return evidence;
}
async function unrelatedSnapshotMustNotBlockRestart(page){
  const button=page.locator('#cameraStart');
  await page.evaluate(()=>{window.prepTest.holdNextLiveBitmap=true;});
  await button.click();await phase(page,'ready');
  await page.waitForFunction(()=>typeof window.prepTest.releaseBitmap==='function',null,{timeout:10000});
  await page.locator('#cameraStop').click();await phase(page,'idle');
  await button.click();await phase(page,'ready');
  // The new, healthy source must finish an actual pass while the old source's
  // bitmap promise is still pending. Warming the new model does not satisfy this.
  await page.waitForFunction(()=>/^\d+(?:\.\d+)? fps$/.test(document.querySelector('#detectorInfo').textContent),null,{timeout:15000});
  await page.evaluate(()=>window.prepTest.releaseBitmap());
  await page.waitForFunction(()=>window.prepTest.oldBitmap.width===0,null,{timeout:8000});
  await phase(page,'ready');await page.locator('#cameraStop').click();await phase(page,'idle');
}
async function failClosedWhileCounting(page){
  await page.locator('#cameraStart').click();await phase(page,'ready');
  for(const id of ['#testButton','#testButton','#beginCount'])await page.locator(id).click();
  await phase(page,'counting');
  await page.locator('#countViewToggle').click();
  assert.equal(await page.locator('#appMain').getAttribute('data-count-view'),'true');
  await page.locator('#plusA').click();
  await page.evaluate(()=>window.prepTest.failNextInference=true);
  await phase(page,'interrupted');
  await page.waitForFunction(()=>!document.querySelector('#cameraFeed').srcObject&&window.prepTest.streams.every(s=>s.getTracks().every(t=>t.readyState==='ended')));
  assert.equal(await page.locator('#countViewSource').getAttribute('data-live'),'false');
  assert(await page.locator('#beginCount').isDisabled()&&await page.locator('#dockResume').isDisabled());
  const resume=page.locator('#countViewResume');assert(await resume.isHidden()||await resume.isDisabled(),'No Resume from unusable detector');
  assert.match(await page.locator('#countViewCoverage').innerText(),/欠測|missing/i);
  // A fault is not a fabricated heal/finish and does not discard prior adjustments.
  assert.equal(await page.locator('#countA').innerText(),'1');await page.locator('#undoCorrection').click();
  assert.equal(await page.locator('#countA').innerText(),'0');
  await page.locator('#countViewFinish').click();await phase(page,'done');
}
async function compatibilityCheck(page,clip){
  // Simulate missing worker support only. Use the same real model on the fallback.
  await page.evaluate(()=>{
    window.Worker=undefined;window.prepTest.stages=[];
    new MutationObserver(()=>{const e=document.querySelector('#sourcePreparation');if(!e.hidden)window.prepTest.stages.push(e.dataset.stage);})
      .observe(document.querySelector('#sourcePreparation'),{subtree:true,attributes:true,childList:true});
  });
  await page.locator('#sourceMode').selectOption('file');
  await page.locator('#videoFile').setInputFiles(clip);await phase(page,'ready');
  assert(await page.evaluate(()=>window.prepTest.stages.includes('compatibility')),'Fallback must identify compatibility setup');
  await page.locator('#beginCount').click();await phase(page,'counting');await phase(page,'done');
  assert(await page.evaluate(()=>window.prepTest.workerCount===0&&window.prepTest.requests.length===0));
}
await mkdir(out,{recursive:true});
const browser=await chromium.launch({
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-angle=swiftshader','--enable-unsafe-swiftshader']
});
const clip=resolve('tests/fixtures/moving-block.webm');
let comparison;
try{
 for(const [edition,lang,width] of [
   ['index.html','ja',320],['index.self-extract.html','ja',1360],
   ['index.html','en',1360],['index.self-extract.html','en',320]
 ]){
   const mobile=width===320;const context=await browser.newContext({offline:true,permissions:['camera'],
     locale:lang,viewport:{width,height:mobile?568:860},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
   await context.addInitScript(installGates);
   const page=await context.newPage(),errors=[],requests=[];
   page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});page.on('pageerror',e=>errors.push(e.message));
   try{
     await page.goto(pathToFileURL(resolve('dist',edition)).href);await phase(page,'idle');
     if(await page.locator('html').getAttribute('lang')!==lang)await page.locator('#languageButton').click();
     assert(await prep(page).isHidden());
     await permissionRaces(page,mobile,lang);
     if(edition==='index.self-extract.html'&&!mobile)await unrelatedSnapshotMustNotBlockRestart(page);
     await sourceSwitch(page,mobile,clip);
     const result=await sequentialResult(page,mobile);
     if(comparison)assert.deepEqual(result,comparison,'Masks and delivery variants must not change the result');else comparison=result;
     if(!mobile){
       const clean=await context.newPage();clean.on('pageerror',e=>errors.push(e.message));
       clean.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
       await clean.goto(pathToFileURL(resolve('dist',edition)).href);await phase(clean,'idle');
       if(await clean.locator('#sourceMode').inputValue()!=='camera')await clean.locator('#sourceMode').selectOption('camera');
       if(edition==='index.html')await compatibilityCheck(clean,clip);
       else await failClosedWhileCounting(clean);
       await clean.close();
     }
     assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);console.log('[preparation] PASS',edition,lang,width);
   }catch(e){
     await page.screenshot({path:out+'/failure-'+edition+'-'+lang+'-'+width+'.png'}).catch(()=>{});
     const state=await page.evaluate(()=>({phase:document.querySelector('#appMain')?.dataset.phase,
       stage:document.querySelector('#sourcePreparation')?.dataset.stage,details:document.querySelector('#statusDetails')?.textContent,
       workers:window.prepTest?.workers,permissions:window.prepTest?.requests?.length})).catch(()=>null);
     console.error('[preparation] FAILED',edition,lang,width,{requests,errors,state});throw e;
   }finally{await context.close();}
 }
 console.log('[preparation] Matched sequential result:',JSON.stringify({
   samples:comparison.samples.length,firstMs:comparison.samples[0],lastMs:comparison.samples.at(-1),
   counts:comparison.counts,autoEvents:comparison.events.length,coverage:comparison.coverage
 }));
}finally{await browser.close();}
