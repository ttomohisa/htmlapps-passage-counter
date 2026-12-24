// Exercise sparse video-position totals using real v1 IndexedDB data and
// actual offline downloads. No camera, model substitution or external media.
import assert from 'node:assert/strict';
import {mkdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';
const out='test-results/media-buckets';
await mkdir(out,{recursive:true});
function unzipStored(bytes){
 const files=new Map();let p=0;
 while(bytes.readUInt32LE(p)===0x04034b50){
  assert.equal(bytes.readUInt16LE(p+8),0);
  const size=bytes.readUInt32LE(p+18),n=bytes.readUInt16LE(p+26),extra=bytes.readUInt16LE(p+28);
  const data=p+30+n+extra;
  files.set(bytes.toString('utf8',p+30,p+30+n),bytes.subarray(data,data+size));
  p=data+size;
 }
 return files;
}
async function download(page,id){
 const [file]=await Promise.all([page.waitForEvent('download'),page.locator(id).click()]);
 return [file.suggestedFilename(),await readFile(await file.path())];
}
async function seedLegacy(){
 // Seed the database only after the app created the v1 stores.
 const db=await new Promise((ok,no)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);
   r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
 const tx=db.transaction(['sessions','events'],'readwrite');
 const start='2026-04-02T10:00:00.000Z',end='2026-04-02T10:02:00.000Z';
 const s={schemaVersion:1,sessionId:'sample',name:'Archived video',sourceType:'file',createdAt:start,
   startedAt:start,endedAt:end,updatedAt:end,lastCheckpointAt:end,state:'done',
   directionLabels:{A_TO_B:'In',B_TO_A:'Out'},line:[{x:.1,y:.5},{x:.9,y:.5}],configSegments:[],
   coverageIntervals:[{intervalId:'s1',type:'observed',startedAt:start,endedAt:end}],
   counts:{a:1,b:1,autoA:2,autoB:1,manualA:-1,manualB:0},runtimeInfo:{sourceDurationMs:1200000}};
 tx.objectStore('sessions').put(s);
 tx.objectStore('sessions').put({...s,sessionId:'empty',name:'Empty file',counts:{a:0,b:0}});
 tx.objectStore('sessions').put({...s,sessionId:'cam',name:'Camera',sourceType:'camera',counts:{a:0,b:0},runtimeInfo:{}});
 const records=[['auto','A_TO_B',1,0],['manual_adjustment','A_TO_B',-1,300700],
   ['manual_adjustment','B_TO_A',1,308000],['undo_adjustment','B_TO_A',-1,1200000,'e3'],
   ['auto','B_TO_A',1,1200000],['auto','A_TO_B',1,undefined]];
 records.forEach(([kind,direction,delta,sourceTimeMs,ref],i)=>{
   const event={schemaVersion:1,eventId:'e'+(i+1),ordinal:i+1,sessionId:'sample',
     kind,direction,delta,elapsedMs:i*1000,occurredAt:new Date(Date.parse(start)+i*1000).toISOString(),
     referenceEventId:ref||null};
   if(sourceTimeMs!==undefined)event.sourceTimeMs=sourceTimeMs;
   tx.objectStore('events').add(event);
 });
 await new Promise((ok,no)=>{tx.oncomplete=ok;tx.onerror=()=>no(tx.error);});db.close();
}
async function openRecord(page,text){
 await page.locator('#savedList .saved-session').filter({hasText:text}).getByRole('button').first().click();
 await page.waitForFunction(name=>document.querySelector('#sessionName').value===name,text);
}
const browser=await chromium.launch({channel:'chrome'});
try{
 for(const [edition,path] of [['readable','dist/index.html'],['packed','dist/index.self-extract.html']]){
  for(const [lang,width] of [['ja',320],['en',1360]]){
   const ctx=await browser.newContext({viewport:{width,height:width===320?620:840},locale:lang,hasTouch:width===320,reducedMotion:'reduce'});
   await ctx.setOffline(true);const page=await ctx.newPage(),errors=[],requests=[];
   page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
   try{
    await page.goto(pathToFileURL(resolve(path)).href);await page.locator('#helpButton').waitFor();
    await page.waitForFunction(()=>document.querySelector('#storageNotice')?.hidden===true);
    await page.evaluate(seedLegacy);await page.reload();
    await openRecord(page,'Archived video');assert(await page.locator('#timeBasis').isVisible());
    assert.equal(await page.locator('#timeBasis').inputValue(),'wall');
    assert(await page.locator('#mediaIntervalsButton').isHidden());
    await page.locator('#outputFilename').fill('demo');
    const [wallName,wall]=await download(page,'#intervalsButton');
    assert.equal(wallName,'demo-intervals.csv');assert.match(wall.toString(),/"observed_seconds","paused_seconds","missing_seconds"/);
    const basis=page.locator('#timeBasis');await basis.focus();await page.keyboard.press('End');await page.keyboard.press('Escape');
    assert.equal(await basis.inputValue(),'media');
    assert.equal(await page.locator('#timelineRows [data-coverage]').count(),0);
    assert.deepEqual(await page.locator('#timelineRows strong').allTextContents(),[
       '00:00:00 – 00:05:00','00:05:00 – 00:10:00','00:15:00 – 00:20:00',
       lang==='ja'?'動画内時刻が不明':'Unknown video position']);
    assert.match(await page.locator('#timelineRows .meta').nth(1).innerText(),/In: -1 · Out: 0/);
    const screen=page.locator('#timelineSection');await screen.scrollIntoViewIfNeeded();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'No horizontal overflow');
    for(const id of ['#timeBasis','#aggregationMinutes','#mediaIntervalsButton']){
     assert((await page.locator(id).boundingBox()).height>=44);
    }
    await screen.evaluate(el=>window.scrollTo({top:window.scrollY+el.getBoundingClientRect().top-74,behavior:'instant'}));
    await page.locator('#appToast').waitFor({state:'hidden'});
    await page.screenshot({path:out+'/'+edition+'-'+lang+'-'+width+'.png'});
    await page.locator('#languageButton').click();assert.equal(await basis.inputValue(),'media');
    assert.match(await page.locator('#timelineHeading').innerText(),lang==='ja'?/video position/:/動画内時刻/);
    const [mediaName,bytes]=await download(page,'#mediaIntervalsButton');assert.equal(mediaName,'demo-video-intervals.csv');
    assert.deepEqual([...bytes.subarray(0,3)],[239,187,191]);
    const media=bytes.toString().slice(1).trimEnd().split('\r\n');
    assert.equal(media[0],'"session_id","position_status","video_start_ms","video_end_ms","bucket_minutes","auto_a","manual_a","total_a","auto_b","manual_b","total_b"');
    assert.equal(media.length,5);
    assert.equal(media[2],'"sample","located","300000","600000","5","0","-1","-1","0","0","0"');
    assert.equal(media[3],'"sample","located","900000","1200000","5","0","0","0","1","0","1"');
    assert.equal(media[4],'"sample","unknown","","","5","1","0","1","0","0","0"');
    const [,wallAgain]=await download(page,'#intervalsButton');assert.deepEqual(wallAgain,wall);
    const [zipName,bytesZip]=await download(page,'#bundleButton');assert.equal(zipName,'demo.zip');
    const bundle=unzipStored(bytesZip);
    assert.deepEqual([...bundle.keys()],['demo.csv','demo-summary.csv','demo-intervals.csv']);
    assert.deepEqual(bundle.get('demo-intervals.csv'),wall);
    await page.locator('#aggregationMinutes').selectOption('15');assert.equal(await page.locator('#timelineRows strong').count(),3);
    await page.locator('#aggregationMinutes').selectOption('60');assert.equal(await page.locator('#timelineRows strong').count(),2);
    await page.reload();await openRecord(page,'Empty file');assert.equal(await basis.inputValue(),'wall');
    await basis.selectOption('media');assert.equal(await page.locator('#timelineRows strong').count(),0);
    const [,emptyBytes]=await download(page,'#mediaIntervalsButton');assert.equal(emptyBytes.toString().trim().split('\r\n').length,1);
    await page.reload();await openRecord(page,'Camera');assert(await basis.isHidden());assert(await page.locator('#mediaIntervalsButton').isHidden());
    if(lang==='en'){
      // Create a fresh recording with the real embedded detector, not only a
      // restored archive. A geometric fixture contains no human crossings.
      await page.reload();await page.locator('#sourceMode').selectOption('file');
      await page.locator('#videoFile').setInputFiles(resolve('tests/fixtures/moving-block.webm'));
      await page.waitForFunction(()=>document.querySelector('#appMain')?.dataset.phase==='ready',null,{timeout:60000});
      await page.locator('#beginCount').click();await page.locator('#pauseCount').click();
      assert.equal(await page.locator('#timeBasis').inputValue(),'wall');
      if(await page.locator('#timeBasis').isHidden())await page.locator('#focusToggle').click();
      await page.locator('#timeBasis').selectOption('media');assert(await page.locator('#timelineRows .saved-empty').isVisible());
      await page.locator('#plusA').click();assert.match(await page.locator('#timelineRows .meta').innerText(),/: 1/);
      await page.locator('#undoCorrection').click();assert.equal(await page.locator('#timelineRows strong').count(),1);
      await page.locator('#finishCount').click();await page.waitForFunction(()=>document.querySelector('#appMain')?.dataset.phase==='done');
      const [,counts]=await download(page,'#mediaIntervalsButton');const liveRow=counts.toString().trim().split('\r\n');
      assert.equal(liveRow.length,2);assert.match(liveRow[1],/"located","0","4000","5","0","0","0","0","0","0"$/);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
    console.log('[media buckets] PASS',edition,lang,width,'saved video, signed counts/Undo, EOF, unknown, legacy CSV+ZIP, camera and empty');
   }finally{await ctx.close();}
  }
 }
}finally{await browser.close();}
