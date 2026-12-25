'use strict';
// Offline CI regression for the three distributed files. No physical camera permissions.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
const app=require('../app.config.json');
const cfg={slug:app.slug,bp:610,meta:'helpAppInfo',badgeKey:'localBadge',badge:'.local-badge',body:'#helpDialogBody',head:'#helpDialog > .help-dialog-head',close:'#helpClose',license:'#embeddedLicenseNotice'};
const results=path.resolve(__dirname,'../test-results/mobile-help');
async function bounds(locator,width,height,label,vertical=true){const r=await locator.boundingBox();assert.ok(r&&r.x>=0&&r.x+r.width<=width+1&&(!vertical||(r.y>=0&&r.y+r.height<=height+1)),label+': bounds '+JSON.stringify(r));}
async function smoke(page,file){
 const b64=await page.evaluate(async()=>{const c=document.createElement('canvas');c.width=320;c.height=240;const x=c.getContext('2d'),stream=c.captureStream(15),chunks=[],r=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};const done=new Promise(resolve=>r.onstop=resolve);let f=0;const draw=()=>{x.fillStyle='#e8f0ea';x.fillRect(0,0,320,240);x.fillStyle='#16624f';x.fillRect((f++*3)%280,80,40,50);};draw();r.start(200);const timer=setInterval(draw,66);await new Promise(resolve=>setTimeout(resolve,3200));clearInterval(timer);r.stop();await done;stream.getTracks().forEach(t=>t.stop());return await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));});});
 await page.locator('#sourceMode').selectOption('file');await page.locator('#videoFile').setInputFiles({name:'synthetic-local.webm',mimeType:'video/webm',buffer:Buffer.from(b64,'base64')});await page.waitForFunction(()=>/動画準備完了|Video ready/.test(document.querySelector('#statusPill').textContent)&&!document.querySelector('#beginCount').disabled,null,{timeout:60000});assert.equal(await page.locator('#cameraFeed').evaluate(v=>v.videoWidth===320&&v.videoHeight===240),true);
 await page.locator('.session-controls').scrollIntoViewIfNeeded();await bounds(page.locator('.session-controls'),360,640,'loaded video functional actions');await page.locator('#beginCount').click();await page.waitForFunction(()=>!document.querySelector('#plusA').disabled);await page.locator('#plusA').click();await page.waitForFunction(()=>!document.querySelector('#report').hidden,null,{timeout:30000});await page.locator('#outputFilename').fill('mobile-help-passages');const pending=page.waitForEvent('download');await page.locator('#downloadButton').click();const d=await pending;assert.equal(d.suggestedFilename(),'mobile-help-passages.csv');const target=path.join(results,file.includes('self-extract')?'synthetic-loader.csv':'synthetic-readable.csv');await d.saveAs(target);const csv=fs.readFileSync(target,'utf8');assert.ok(csv.startsWith('\ufeff'));assert.ok(csv.includes('"manual_adjustment"'));assert.ok(csv.includes('"source_time_ms"'));console.log('PASS synthetic video analysis/manual correction/edited CSV '+file);
}

async function main(){
 fs.mkdirSync(results,{recursive:true});const browser=await chromium.launch();
 try{for(const file of ['dist/index.html','dist/index.self-extract.html',cfg.slug+'.html'])for(const language of ['ja','en'])for(const [width,height] of [[1360,900],[cfg.bp+1,568],[cfg.bp,568],[360,640],[320,568],[393,252]]){
  const context=await browser.newContext({viewport:{width,height},locale:language,reducedMotion:'reduce'}),page=await context.newPage(),errors=[],requests=[],diagnostics=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'){if(cfg.slug==='passage-counter'&&m.text()==='INFO: Created TensorFlow Lite XNNPACK delegate for CPU.')diagnostics.push(m.text());else errors.push(m.text());}});page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url());});
  const label=`${file} ${language} ${width}x${height}`;
  try{
   await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);await page.locator('#helpButton').waitFor();
   await page.waitForFunction(version=>document.querySelector('#helpVersion')?.textContent===version,app.version);
   if(await page.locator('html').getAttribute('lang')!==language)await page.locator('#languageButton').click();await page.locator('#languageButton').click();await page.locator('#languageButton').click();assert.equal(await page.locator('html').getAttribute('lang'),language,label+': repeated localization');
   assert.equal(await page.locator('#'+cfg.meta).count(),1,label+': unique metadata');assert.equal(await page.locator('#footerVersion').textContent(),'v'+app.version,label+': footer metadata');
   assert.equal(await page.locator('header #versionBadge').count(),0,label+': no header version');
   assert.equal(await page.getByRole('heading',{level:1}).textContent(),language==='ja'?app.nameJa:app.name,label+': accessible app title');
   assert.equal((await page.locator('[data-i18n="'+cfg.badgeKey+'"]').textContent()).trim(),language==='ja'?'完全ローカル処理':'Fully local processing');
   assert.equal(await page.locator(cfg.badge).isVisible(),width>820,label+': phone badge hidden');
   if(width>820)assert.ok(await page.locator(cfg.badge).evaluate(el=>{const b=el.getBoundingClientRect(),range=document.createRange();range.selectNodeContents(el.querySelector('span'));return b.left>=0&&b.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1&&[...range.getClientRects()].every(r=>r.left>=b.left-1&&r.right<=b.right+1&&r.top>=b.top-1&&r.bottom<=b.bottom+1);}),label+': actual badge bounds');
   assert.equal(await page.locator('main #'+cfg.meta).count(),0);assert.equal(await page.locator('body > footer').isVisible(),page.viewportSize().width > 820,label+': footer breakpoint');
   for(const selector of ['.video-footer']){await page.locator(selector).scrollIntoViewIfNeeded();await bounds(page.locator(selector),width,height,label+': functional controls',height>300);}assert.equal(await page.locator('main #processingSpeed').count(),1);assert.equal(await page.locator('#beginCount').isEnabled(),false,label+': no automatic camera/counting');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+': page width');
   await page.evaluate(()=>scrollTo(0,0));await page.locator('#helpButton').focus();await page.keyboard.press('Enter');const body=page.locator(cfg.body);
   assert.ok(await body.evaluate((el,id)=>el.lastElementChild.id===id,cfg.meta),label+': metadata final in scroll body');
   const about=page.locator('#'+cfg.meta),summary=about.locator(':scope > summary');
   assert.equal(await about.getAttribute('open'),null,label+': app information initially collapsed');
   await summary.focus();await page.keyboard.press('Enter');
   assert.equal(await about.getAttribute('open'),'',label+': keyboard opens app info');
   assert.equal(await page.locator('#helpVersion').innerText(),app.version);
   const generated=await page.evaluate(()=>window.StandaloneAssets.manifest.generatedAtUtc);
   assert.match(generated,/^\d{4}-\d{2}-\d{2}T.*Z$/,label+': actual build manifest is UTC');
   const expectedUtc=new Date(generated).toISOString().slice(0,16).replace('T',' ')+' UTC';
   const buildTime=page.locator('#helpBuildUtc time');
   assert.equal(await buildTime.innerText(),expectedUtc,label+': actual build time to the minute');
   assert.equal(await buildTime.getAttribute('datetime'),new Date(generated).toISOString(),label+': build instant at HTML time precision');
   assert.equal(await about.getByText('MIT License',{exact:true}).count(),1);
   const license=page.locator(cfg.license),licenseSummary=license.locator(':scope > summary');
   await licenseSummary.focus();await page.keyboard.press('Enter');
   assert.equal(await license.getAttribute('open'),'');assert.equal(await page.locator('#helpDialog').isVisible(),true,label+': nested keyboard activation');
   await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const finalSelector='#embeddedEigenLicenseReadme';
   // Full legal notices have their own bounded, scrollable text area on narrow screens.
   await page.locator(finalSelector).evaluate(el=>{el.scrollIntoView({block:"end"});el.scrollTop=el.scrollHeight;});
   const geometry=await page.locator(finalSelector).evaluate(el=>{const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let last;while(walker.nextNode())if(walker.currentNode.textContent.trim())last=walker.currentNode;const range=document.createRange();range.setStart(last,last.textContent.trimEnd().length-1);range.setEnd(last,last.textContent.trimEnd().length);const r=range.getBoundingClientRect();return{x:r.x,y:r.y,width:r.width,height:r.height};});
   const bb=await body.boundingBox(),db=await page.locator('#helpDialog').boundingBox();console.log('GEOMETRY '+label+' '+JSON.stringify({final:geometry,body:bb,dialog:db}));
   assert.ok(geometry.x>=0&&geometry.x+geometry.width<=width&&geometry.y>=Math.max(0,bb.y,db.y)-1&&geometry.y+geometry.height<=Math.min(height,bb.y+bb.height,db.y+db.height)+1,label+': last Help character reachable');
   assert.ok(await body.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+': Help width');await bounds(page.locator(cfg.head),width,height,label+': Help header');await bounds(page.locator(cfg.head+' h2'),width,height,label+': Help title');await bounds(page.locator(cfg.close),width,height,label+': Help Close');
   const hb=await page.locator(cfg.head).boundingBox(),cb=await page.locator(cfg.close).boundingBox();assert.ok(cb.y>=hb.y&&cb.y+cb.height<=hb.y+hb.height+1);
   await licenseSummary.click();await body.evaluate(el=>{el.scrollTop=el.scrollHeight;});
   if(file==='dist/index.html'&&[1360,320].includes(width))await page.screenshot({path:path.join(results,`help-${language}-${width}.png`)});
   assert.ok(db.y>1,label+': genuine backdrop');const before=await page.evaluate(()=>scrollY);await page.mouse.move(2,1);await page.mouse.wheel(0,400);await page.waitForTimeout(100);assert.equal(await page.evaluate(()=>scrollY),before,label+': background locked');
   await page.keyboard.press('Escape');assert.equal(await page.locator('#helpDialog').isVisible(),false);await page.locator('#helpButton').click();await page.locator(cfg.close).click();assert.equal(await page.locator('#helpDialog').isVisible(),false);await page.locator('#helpButton').click();await page.mouse.click(2,1);assert.equal(await page.locator('#helpDialog').isVisible(),false,label+': backdrop dismissal');
   await page.waitForFunction(()=>document.activeElement?.id==='helpButton'&&!document.body.classList.contains('help-scroll-locked'));
   if(file!==cfg.slug+'.html'&&language==='ja'&&width===360)await smoke(page,file);
   assert.deepEqual(errors,[],label+': runtime errors');assert.deepEqual(requests,[],label+': external runtime requests');if(diagnostics.length)console.log('ENGINE DIAGNOSTIC '+JSON.stringify(diagnostics));console.log('PASS '+label);
  }catch(e){await page.screenshot({path:path.join(results,`failure-${file.replace(/[^a-z0-9]/gi,'-')}-${language}-${width}x${height}.png`)}).catch(()=>{});console.error('CONTEXT '+label+' '+JSON.stringify({errors,requests,diagnostics}));throw e;}finally{await context.close();}
 }}finally{await browser.close();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
