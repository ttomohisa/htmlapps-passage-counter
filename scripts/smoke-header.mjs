// Browser Kitty header, visible workspace entry, responsive typography and desktop privacy badge.
import assert from 'node:assert/strict';
import {readFile,mkdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium} from '../.smoke/node_modules/playwright/index.mjs';
const html=await readFile('dist/index.html');
const expectedIcon='data:image/svg+xml;base64,'+(await readFile('assets/favicon.svg')).toString('base64');
const server=createServer((req,res)=>{
  if(req.url==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);}
  else{res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
let browser;
const http='http://127.0.0.1:'+server.address().port;
try{
 browser=await chromium.launch({channel:'chrome',headless:true});
 await mkdir('dist/screenshots',{recursive:true});
 for(const width of [320,360,390,820,1280]){
  const context=await browser.newContext({viewport:{width,height:750}});
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(http+'/',{waitUntil:'domcontentloaded'});
  const design=await page.evaluate(()=>{
    const header=document.querySelector('.app-header');
    const inner=document.querySelector('.header-inner');
    const hero=document.querySelector('.page-intro');
    const badge=document.querySelector('.local-badge');
    const brand=document.querySelector('.brand-name');
    const action=document.querySelector('.header-actions');
    const rect=element=>element.getBoundingClientRect().toJSON();
    return {
      viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
      header:rect(header),inner:rect(inner),hero:rect(hero),badge:rect(badge),
      brand:rect(brand),actions:rect(action),
      sticky:getComputedStyle(header).position,
      iconMatches:document.querySelector('#appBrandIcon').src===document.querySelector('link[rel="icon"]').href,
      helpSvg:document.querySelectorAll('#helpButton svg').length,
      helpStyle:(()=>{
        const button=document.querySelector('#helpButton');
        const style=getComputedStyle(button),icon=button.querySelector('svg');
        const rect=button.getBoundingClientRect();
        return {borderWidth:style.borderTopWidth,background:style.backgroundColor,
          iconWidth:icon.getBoundingClientRect().width,buttonWidth:rect.width,
          buttonHeight:rect.height};
      })(),
      singleHeading:document.querySelectorAll('h1').length===1&&brand.matches('h1#brandName')
    };
  });
  assert.equal(design.sticky,'sticky','Non-sticky BK header at '+width);
  assert.equal(design.iconMatches,true,'Favicon/header icon mismatch');
  assert.equal(await page.locator('link[rel="icon"]').getAttribute('href'),expectedIcon,
    'Standalone favicon and header must embed the exact user-provided icon asset');
  assert.equal(design.helpSvg,1,'Header help icon is missing');
  assert.equal(design.helpStyle.borderWidth,'0px','Wi-Fi Share style Help must be unboxed');
  assert.equal(design.helpStyle.background,'rgba(0, 0, 0, 0)','Header Help needs transparent background');
  assert.equal(design.helpStyle.iconWidth,20,'Header Help must use the Wi-Fi Share 20px SVG');
  assert(design.helpStyle.buttonWidth>=44&&design.helpStyle.buttonHeight>=44,'Header Help tap target must be 44px');
  assert(design.singleHeading,'One primary heading names the app');
  assert.equal(await page.locator('.app-header #versionBadge').count(),0);
  assert(design.scrollWidth<=width+1,'Horizontal overflow at '+width+'px');
  assert(design.brand.right<=design.actions.left+2,'Header action overlaps app name at '+width);
  assert.equal(await page.locator('.local-badge').isVisible(),width>820,'Local badge hidden on phones');
  if(width>820)assert(design.badge.top>=design.hero.top-1 &&
    Math.abs(design.badge.right-design.hero.right)<=2 &&
    design.badge.bottom<=design.hero.bottom+1,
    'Local processing badge escapes the introductory block at '+width);
  let headingStyle;
  for(const lang of ['en','ja']){
    if((await page.locator('html').getAttribute('lang'))!==lang)await page.locator('#languageButton').click();
    assert.equal(await page.locator('html').getAttribute('lang'),lang);
    assert.equal(await page.locator('#brandName').textContent(),lang==='en'?'Passage Counter':'通過カウンター');
    assert.equal(await page.locator('#languageButton').textContent(),lang==='en'?'JA':'EN');
    assert.match(await page.locator('.local-badge').textContent(),lang==='en'?/local processing/i:/完全ローカル処理/);
    const title=await page.locator('h1#brandName').evaluate(el=>{
      const text=document.createRange();text.selectNodeContents(el);
      const box=el.getBoundingClientRect(),actions=document.querySelector('.header-actions').getBoundingClientRect();
      return {type:[getComputedStyle(el).fontFamily,getComputedStyle(el).fontSize],
        visible:[...text.getClientRects()].every(r=>r.left>=box.left-1&&r.right<=box.right+1&&r.right<=actions.left+1&&r.top>=box.top-1&&r.bottom<=box.bottom+1)};
    });
    assert(title.visible,'Clipped header title at '+width+' / '+lang);
    if(headingStyle)assert.deepEqual(title.type,headingStyle,'JA and EN heading typography must match');else headingStyle=title.type;
    for(const id of ['#helpButton','#languageButton']){
      const box=await page.locator(id).boundingBox();assert(box&&box.width>=44&&box.height>=44,'Header action tap target: '+id);
    }
    // Source selection and the first action belong on the first screen in either language.
    for(const id of ['#sourceMode','#cameraStart']){
      const b=await page.locator(id).boundingBox();
      assert(b&&b.y>=design.header.bottom-1&&b.y+b.height<=750&&b.x>=0&&b.x+b.width<=width+1,'Initial '+id+' unreachable at '+width+' / '+lang);
    }
    assert(await page.locator('#helpButton').getAttribute('aria-label'));
    assert(await page.locator('#languageButton').getAttribute('aria-label'));
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
      'Language switch caused overflow at '+width);
    if(width===320||width===1280)
      await page.screenshot({path:'dist/screenshots/'+lang+'-'+width+'.png',fullPage:true});
  }
  assert.deepEqual(errors,[],'Browser errors at width '+width);
  console.log('[header] '+width+'px bilingual/brand/help/badge/overflow passed');
  await context.close();
 }
}finally{
 if(browser)await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
console.log('[header] PASS: Browser Kitty header and local badge responsive visual geometry');
