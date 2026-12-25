// Developer-only annotation helper: local video, A/B labeling and offline CSV.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';
const errors=[],external=[];
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
  const context=await browser.newContext({viewport:{width:320,height:690},
    acceptDownloads:true,serviceWorkers:'block'});
  await context.setOffline(true);
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:\/\//.test(r.url()))external.push(r.url());});
  await page.goto(pathToFileURL(resolve('evaluation/label-passages.html')).href,
    {waitUntil:'domcontentloaded'});
  assert.equal(await page.locator('#save').isDisabled(),true);
  // Read the same silent test file on fast and busy runners. Check the
  // decoded frame and its position instead of depending on an encoder timer.
  const clip=resolve('tests/fixtures/moving-block.webm');
  await page.locator('#movieFile').setInputFiles(clip);
  await page.waitForFunction(()=>!document.querySelector('#addA')?.disabled,null,{timeout:20000});
  assert.equal(await page.locator('#cover').isHidden(),true);
  const movie=page.locator('#movie');
  assert.deepEqual(await movie.evaluate(v=>[v.videoWidth,v.videoHeight,v.duration]),[160,96,4]);
  await movie.evaluate(v=>{v.currentTime=0.5;});
  await page.waitForFunction(()=>{
    const v=document.querySelector('#movie');
    return !v.seeking&&v.readyState>=2&&Math.round(v.currentTime*1000)===500;
  });
  await page.locator('#addA').click();
  await page.locator('#addB').click();
  await page.keyboard.press('a');
  assert.match(await page.locator('#counter').textContent(),/3 件/);
  await page.keyboard.press('z');
  assert.match(await page.locator('#counter').textContent(),/2 件/);
  const handle=page.locator('.line-handle').first();
  // Label buttons are below the video; scrolling to them can move the handle
  // outside a short mobile viewport. Bring it back before physical pointer input.
  await handle.scrollIntoViewIfNeeded();
  const previousX=parseFloat(await handle.evaluate(el=>el.style.left));
  assert(await handle.evaluate(el=>getComputedStyle(el).width==='44px'),
    'Labeler line handle must have a 44px touch target');
  const bounds=await handle.boundingBox();
  assert(bounds,'Draggable endpoint not found');
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width/2+10,bounds.y+bounds.height/2+3,{steps:3});
  await page.mouse.up();
  assert(parseFloat(await handle.evaluate(el=>el.style.left))>previousX,
    'Counting line endpoint cannot be dragged on the annotation helper');
  const download=page.waitForEvent('download');
  await page.locator('#save').click();
  const exported=await readFile(await(await download).path(),'utf8');
  assert(exported.startsWith('\uFEFF'),'Ground truth CSV must include UTF-8 BOM');
  assert.match(exported,/source_time_ms/);assert.match(exported,/A_TO_B/);
  assert.match(exported,/"A_TO_B","500"/);
  assert.match(exported,/"B_TO_A","500"/);
  assert.equal(exported.trim().split(/\r?\n/).length,3,'Expected header + 2 labeled crossings');
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
    'Annotation helper overflows 320px');
  assert.deepEqual(errors,[],'Unexpected annotation script exception');
  assert.deepEqual(external,[],'Annotation helper attempted network access');
  console.log('[annotation] PASS offline file, native WebM, A/B/Undo, BOM CSV, narrow viewport and zero requests');
  await context.close();
}finally{await browser.close();}
