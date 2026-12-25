const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/index.template.html'),'utf8');
const help=html.match(/<dialog\b[^>]*id="helpDialog"[^>]*>([\s\S]*?)<\/dialog>/)[1];
test('one bilingual header title; build information stays out of the header and workspace',()=>{
 const header=html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)[1];
 assert.match(header,/<h1\b[^>]*id="brandName"/);
 assert.doesNotMatch(header,/versionBadge|footerVersion|helpVersion|\bv\d+\.\d+/);
 const main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
 for(const id of ['processingSpeed','detectorInfo','statusPill'])assert.ok(main.includes('id="'+id+'"'));
 assert.doesNotMatch(main,/id="(?:helpVersion|helpBuildUtc|pageTitle)"/);
});
test('Help ends in an app-info disclosure containing version, license, build UTC and full notices',()=>{
 const about=help.slice(help.indexOf('id="helpAppInfo"'));
 assert.match(help,/<details\b[^>]*id="helpAppInfo"[^>]*>/);
 assert.match(about,/<\/details>\s*<\/div>\s*$/);
 for(const id of ['helpVersion','helpBuildUtc','embeddedAppMitLicense','embeddedLicenseNotice']){
  assert.ok(about.includes('id="'+id+'"'));assert.equal(html.split('id="'+id+'"').length-1,1);
 }
 assert.match(about,/MIT License/);
});
test('local processing indicator and detailed privacy information remain distinct',()=>{
 assert.match(html,/localBadge:'Fully local processing'/);
 assert.match(help,/<p\b[^>]*data-i18n="helpPrivacyBody"[^>]*>[^<]*端末内/);
 assert.match(html,/helpPrivacyBody:'Camera footage,[^']*not sent to a server\./);
 assert.match(html,/<footer\b[^>]*>[\s\S]*?id="footerVersion"[\s\S]*?<\/footer>/);
});
