// Actual IndexedDB transactions and event CSVs in offline browser profiles.
// Synthetic records only; no physical camera or user data.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--no-default-browser-check']});
const editions=['dist/index.html','dist/index.self-extract.html'];
const phase=(p,s)=>p.waitForFunction(value=>document.querySelector('#appMain').dataset.phase===value,s);
async function stored(page,id){
 return page.evaluate(async id=>{
  const db=await new Promise((res,rej)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
  return new Promise((res,rej)=>{
   const tx=db.transaction(['sessions','events'],'readonly');
   const s=tx.objectStore('sessions').get(id),e=tx.objectStore('events').index('bySession').getAll(id);
   tx.oncomplete=()=>{db.close();res({session:s.result||null,events:e.result.sort((a,b)=>a.ordinal-b.ordinal)});};
   tx.onerror=()=>rej(tx.error);
  });
 },id);
}
try{
 for(let i=0;i<editions.length;i++){
  const mobile=i===1,lang=mobile?'ja-JP':'en-US',context=await browser.newContext({
   offline:true,locale:lang,viewport:{width:mobile?320:1280,height:800},acceptDownloads:true
  });
  const page=await context.newPage(),errors=[],external=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',r=>{if(/^https?:/.test(r.url()))external.push(r.url());});
  await page.addInitScript(()=>{
   const put=IDBObjectStore.prototype.put,del=IDBObjectStore.prototype.delete;
   IDBObjectStore.prototype.put=function(...args){
    if(this.name==='events'&&window.abortEventWrite){
     this.transaction.abort();throw new DOMException('Synthetic write abort','AbortError');
    }
    return put.apply(this,args);
   };
   IDBObjectStore.prototype.delete=function(...args){
    if(this.name==='sessions'&&window.abortSessionDelete){
     // Abort before the store mutation. Return the real request so the app's
     // asynchronous transaction handlers see the abort, not a fabricated success.
     const req=del.apply(this,args);this.transaction.abort();return req;
    }
    return del.apply(this,args);
   };
  });
  const url=pathToFileURL(resolve(editions[i])).href;
  await page.goto(url);await page.waitForFunction(()=>document.querySelector('#storageNotice').hidden);
  await page.evaluate(async()=>{
   const db=await new Promise((res,rej)=>{const r=indexedDB.open('passage-counter-sessions-v1',1);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);});
   await new Promise((res,rej)=>{
    const tx=db.transaction(['sessions','events'],'readwrite');
    const t0='2026-05-01T10:00:00.000Z',t1='2026-05-01T10:01:00.000Z';
    for(const [sessionId,name,b] of [['good','Synthetic session',0],['bad','Incomplete historical session',2]]){
     tx.objectStore('sessions').put({schemaVersion:1,sessionId,name,sourceType:'camera',createdAt:t0,startedAt:t0,endedAt:t1,updatedAt:t1,lastCheckpointAt:t1,state:'done',
      directionLabels:{A_TO_B:'Changed later',B_TO_A:'Return'},line:[{x:.12,y:.52},{x:.88,y:.52}],configSegments:[],
      coverageIntervals:[{intervalId:sessionId+'-c1',type:'observed',startedAt:t0,endedAt:t1,reason:''}],
      runtimeInfo:{appVersion:'1.1.0',modelVersion:'EfficientDet-Lite0-int8-1'},counts:{a:1,b}});
     tx.objectStore('events').put({schemaVersion:1,eventId:'old-'+sessionId,sessionId,ordinal:1,occurredAt:t0,elapsedMs:0,sourceTimeMs:null,direction:'A_TO_B',
      directionLabel:sessionId==='good'?'Earlier name':undefined,kind:'auto',delta:1,referenceEventId:null});
    }
    tx.oncomplete=()=>{db.close();res();};tx.onabort=()=>rej(tx.error);
   });
  });
  await page.reload();
  const open=async name=>{await page.locator('#savedList .saved-session').filter({hasText:name}).locator('button').first().click();await phase(page,'done');};
  await open('Synthetic session');
  await page.locator('#plusA').waitFor();
  await page.waitForFunction(()=>!document.querySelector('#plusA').disabled);
  await page.locator('#setupOptions summary').click();
  await page.locator('#labelA').fill('New label');await page.locator('#labelA').press('Tab');
  await page.evaluate(()=>window.abortEventWrite=true);
  await page.locator('#plusA').click();
  await page.waitForFunction(()=>document.querySelector('#storageNotice').dataset.kind==='error'&&!document.querySelector('#storageNotice').hidden);
  assert.equal(await page.locator('#countA').innerText(),'2');
  let snapshot=await stored(page,'good');assert.equal(snapshot.session.counts.a,1);assert.equal(snapshot.events.length,1);
  await page.locator('#labelA').fill('Undo label');await page.locator('#labelA').press('Tab');
  await page.locator('#undoCorrection').click();
  assert.equal(await page.locator('#countA').innerText(),'1');
  assert(await page.locator('#storageNotice').isVisible());
  await page.evaluate(()=>window.abortEventWrite=false);
  await page.waitForFunction(()=>document.querySelector('#storageNotice').hidden,null,{timeout:20000});
  snapshot=await stored(page,'good');assert.equal(snapshot.session.counts.a,1);
  assert.deepEqual(snapshot.events.map(e=>[e.ordinal,e.directionLabel,e.delta]),[[1,'Earlier name',1],[2,'New label',1],[3,'Undo label',-1]]);
  const download=page.waitForEvent('download');await page.locator('#downloadButton').click();
  const csv=await readFile(await (await download).path(),'utf8');
  assert(csv.includes('Earlier name')&&csv.includes('New label')&&csv.includes('Undo label'));
  // A failed delete does not clear the currently open result.
  await page.evaluate(()=>window.abortSessionDelete=true);
  await page.locator('#resetButton').click();await page.locator('#confirmReset').click();
  await page.waitForFunction(()=>!document.querySelector('#resetButton').disabled);
  assert.equal(await page.locator('#countA').innerText(),'1');assert.equal((await stored(page,'good')).events.length,3);
  // A permanent write failure followed by a cancelled switch retains the
  // active ledger, CSV rescue and original committed records.
  await page.evaluate(()=>window.abortEventWrite=true);
  await page.locator('#plusA').click();await page.waitForFunction(()=>document.querySelector('#storageNotice').dataset.kind==='error');
  await page.locator('#newSession').click();await page.locator('#cancelReset').click();
  assert.equal(await page.locator('#countA').innerText(),'2');
  assert.equal((await stored(page,'good')).events.length,3);
  // Accept the explicit unsaved warning; no stale queue may rewrite a later session.
  await page.locator('#newSession').click();await page.locator('#confirmReset').click();
  await phase(page,'idle');await page.evaluate(()=>{window.abortEventWrite=false;window.abortSessionDelete=false;});
  await open('Incomplete historical session');
  await page.waitForFunction(()=>!document.querySelector('#downloadButton').disabled);
  const notice=await page.locator('#storageNotice').textContent();
  assert.match(notice,mobile?/一致しません/:/do not agree/);
  assert(await page.locator('#plusA').isDisabled());
  assert.equal(await page.locator('#countA').innerText(),'1');assert.equal(await page.locator('#countB').innerText(),'0');
  const incomplete=await stored(page,'bad');assert.equal(incomplete.session.counts.b,2);
  assert.equal((await stored(page,'good')).events.length,3);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  await context.close();console.log('[storage browser] PASS '+editions[i]+' '+lang+': transactional retry, immutable CSV label, failed delete, canceled/confirmed switch, older mismatch');
 }
}finally{await browser.close();}
