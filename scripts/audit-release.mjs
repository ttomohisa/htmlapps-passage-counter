// Release mechanical audit. This script does NOT approve field/mobile/legal gates.
import assert from 'node:assert/strict';
import {appVersion} from './release-plan.mjs';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {basename,join,dirname} from 'node:path';
const read=async file=>await readFile(file,'utf8');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const config=JSON.parse(await read('app.config.json'));
const expectedVersion=appVersion(config);
const model=JSON.parse(await read('model.config.json'));
const locked=JSON.parse(await read('dependencies.lock.json'));
const dependencies=JSON.parse(await read('dependencies.json'));
const gates=JSON.parse(await read(`docs/release-gates.v${expectedVersion}.json`));
assert.equal(gates.schemaVersion,1);
assert.equal(gates.version,expectedVersion);
assert(Array.isArray(gates.gates)&&gates.gates.length>=7);
const unresolved=gates.gates.filter(g=>g.severity==='blocker'&&
  g.status!=='verified'&&g.status!=='passed');
const futureWork=gates.gates.filter(g=>g.severity==='future_work');
const licenseException=gates.gates.find(g=>g.id==='LICENSE-STANDALONE');
const modelLicenseGate=gates.gates.find(g=>g.id==='LICENSE-MODEL');
assert(modelLicenseGate?.status==='verified'&&modelLicenseGate?.evidence?.some(x=>x.includes('issuecomment-5997480830')),
  'Model Apache 2.0 assessment must be based on actual MediaPipe maintainer policy, not merely local config');
const deferred=['AC-04','AC-06','AC-07-WIN','AC-07-ANDROID','AC-07-IOS'];
assert(licenseException,'LICENSE-STANDALONE must not disappear');
assert.equal(licenseException.status,'risk_accepted');
assert.equal(licenseException.severity,'release_exception');
assert.equal(licenseException.releaseAcceptance?.notLegalClearance,true,
 'Risk acceptance must never be presented as legal clearance');
assert.equal(licenseException.releaseAcceptance?.date,'2026-12-25');
assert.equal(gates.assessedAt,'2026-12-25');
assert.equal(gates.reviewProtocol,'docs/MEDIAPIPE_1.5.0.md');
assert.equal(licenseException.expectedPackageVersion,'1.5.0');
assert.equal(licenseException.expectedNpmTarballSha256,'a7c5ae711487d0d68b30d8d725d8fd468f89b3573a80d37d22879cab57db1350');
assert.equal(licenseException.expectedWasmSha256,'19a52123f13011bc106556d5c40f5deda922e01220ebb9acca9b2c7292bd0122');
assert.equal(licenseException.expectedWasmBytes,13793926);
assert.equal(licenseException.expectedModelSha256,model.sha256);
const review=JSON.parse(await read('src/mediapipe-distribution.json'));
assert.equal(licenseException.expectedModuleSha256,review.assets[0].sha256);
assert.equal(licenseException.expectedModifiedModuleSha256,review.embeddedModuleSha256);
assert.equal(licenseException.expectedLoaderSha256,review.assets[1].sha256);
assert.equal(licenseException.expectedLicenseSha256,review.documents.LICENSE.sha256);
assert.equal(licenseException.expectedNoticeSha256,review.documents.NOTICE.sha256);
assert.equal(licenseException.expectedTaggedBazelWasmSha256,review.upstream.wasmSha256);
assert.equal(licenseException.expectedCodeSectionSha256,review.upstream.codeSectionSha256);
assert.equal(review.exactCorrespondingSourceVerified,false);
assert.equal(review.completeBinaryThirdPartyNoticeSetVerified,false);
await import('./check-mediapipe-distribution.cjs');
assert(licenseException.residualRisk?.includes('NOT verified corresponding source'));
for(const id of deferred){
 const value=gates.gates.find(g=>g.id===id);
 assert(value,'Future Work gate '+id+' must not disappear');
 assert(value.severity==='future_work'&&value.status==='future_work',
   'Deferred field evidence must not be marked tested or removed: '+id);
}
assert.equal(unresolved.length,0,'GO cannot ignore unaccepted blockers');
assert.equal(gates.decision,'GO','GO requires the owner-approved, SHA-scoped exception');
const output=config.build.output;
const selfOutput=config.build.selfExtract?.output;
assert(typeof output==='string'&&typeof selfOutput==='string','Configured HTML output missing');
const htmlBytes=await readFile(output),wrapperBytes=await readFile(selfOutput);
const html=htmlBytes.toString('utf8');
assert(html.startsWith('<!doctype html>'));
const rootFilename=config.repository.name.replace(/^htmlapps-/,'')+'.html';
const rootCopy=await readFile(rootFilename);
assert.deepEqual(rootCopy,htmlBytes,'Repository root standalone must byte-match');
function embeddedJson(name) {
 const match=html.match(new RegExp('^\\s*const '+name+' = (\\{[^\\r\\n]*\\});\\s*$','m'));
 assert(match,'Standalone lacks embedded '+name);
 return JSON.parse(match[1]);
}
assert.deepEqual(embeddedJson('APP_CONFIG'),config,'Embedded config differs from release config');
for(const id of ['helpVersion','helpBuildUtc'])
 assert.equal(html.split('id="'+id+'"').length-1,1,'Missing or duplicate Help field: '+id);
assert(!html.includes('v0.8.0'),'Stale previous version appears in distribution');
const favicon=await readFile('assets/favicon.svg');
const actualSvgSha=sha(favicon);
const expectedSvgSha='8a536f0010588eee74f3b0d800c5406b0015543cc58dcbaf3b84b411294209e9';
assert.equal(actualSvgSha,expectedSvgSha,'Supplied Passage Counter SVG changed unexpectedly');
const iconDataUri='data:image/svg+xml;base64,'+favicon.toString('base64');
assert.equal(html.split(iconDataUri).length-1,2,
  'Exactly same supplied SVG must be embedded as favicon and header icon');
assert.match(html,/connect-src blob:\s*;/,'Expected blob-only CSP connect-src');
assert(!/<script[^>]+src\s*=\s*["']https?:/i.test(html),'External script left in standalone');
const manifest=JSON.parse(await read(join(dirname(output),'dependency-manifest.json')));
const sizes=JSON.parse(await read(join(dirname(output),'build-size-report.json')));
assert.equal(manifest.app.version,config.version);
assert.deepEqual(embeddedJson('BUILD_MANIFEST'),manifest,'Embedded build manifest differs from the audited manifest');
assert.match(manifest.generatedAtUtc,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/);
assert(Number.isFinite(Date.parse(manifest.generatedAtUtc)),'Invalid build UTC');
assert.equal(sizes.readableHtmlBytes,htmlBytes.length);
assert.equal(sizes.selfExtractHtmlBytes,wrapperBytes.length);
const modelAsset=manifest.dependencies.find(x=>x.id==='person-model');
assert(modelAsset,'Model missing from build manifest');
assert.equal(modelAsset.assets.find(x=>x.key==='tflite')?.sha256,model.sha256);
const runtimeAsset=manifest.dependencies.find(x=>x.id==='mediapipe');
assert(runtimeAsset,'SIMD MediaPipe missing from manifest');
assert.equal(runtimeAsset.package,'@mediapipe/tasks-vision');
assert.equal(runtimeAsset.version,dependencies.dependencies.find(x=>x.id==='mediapipe').version);
assert.equal(runtimeAsset.tarballSha256,locked.dependencies.find(x=>x.id==='mediapipe').tarballSha256);
assert.equal(runtimeAsset.tarballSha256,licenseException.expectedNpmTarballSha256,
 'The exact npm archive must remain in the accepted scope');
assert.equal(runtimeAsset.assets.find(x=>x.key==='simd-wasm')?.sha256,
 licenseException.expectedWasmSha256,'The exact SIMD WASM must remain in the accepted scope');
const assetKeys=runtimeAsset.assets.map(x=>x.key);
for(const key of ['module','simd-loader','simd-wasm'])
 assert(assetKeys.includes(key),'Embedded MediaPipe asset missing: '+key);
assert(!assetKeys.some(x=>/baseline|non-simd/i.test(x)),
  'Non-SIMD asset reintroduced unexpectedly');
const licenseText=await read('licenses/Apache-2.0.txt');
assert(licenseText.includes('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION')&&
  licenseText.length>11000,'Full Apache 2.0 license text missing');
assert(html.includes('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION')&&
  html.includes('id="embeddedApacheLicense"')&&
  !html.includes('__MEDIAPIPE_APACHE_LICENSE_TEXT__'),
  'Standalone HTML must visibly carry full MediaPipe Apache 2.0 license text');
const extraLicenses=[
 ['licenses/Eigen-MPL-2.0.txt','embeddedEigenMplLicense','__EIGEN_MPL_LICENSE_TEXT__'],
 ['licenses/Eigen-COPYING.BSD.txt','embeddedEigenBsdNotice','__EIGEN_BSD_NOTICE_TEXT__'],
 ['licenses/Eigen-COPYING.MINPACK.txt','embeddedEigenMinpackNotice','__EIGEN_MINPACK_NOTICE_TEXT__'],
 ['licenses/Eigen-COPYING.README.txt','embeddedEigenLicenseReadme','__EIGEN_LICENSE_README_TEXT__'],
 ['LICENSE','embeddedAppMitLicense','__APP_MIT_LICENSE_TEXT__']
];
for(const [filepath,id,placeholder] of extraLicenses){
 const txt=await read(filepath);
 assert(txt.length>250,'Missing/incomplete offline license '+filepath);
 assert(html.includes('id="'+id+'"')&&!html.includes(placeholder),
   'Standalone HTML lacks readable notice '+filepath);
 if(filepath==='licenses/Eigen-MPL-2.0.txt')
   assert(html.includes('Mozilla Public License Version 2.0'),'Bundled MPL-2.0 full license text absent');
 if(filepath==='LICENSE')
   assert(html.includes('Permission is hereby granted'),'MIT application notice absent');
}
assert.equal(model.license,'Apache-2.0',
  'Exact model license must match upstream maintainer policy');
assert(model.licenseBasis?.evidence?.some(x=>x.includes('issuecomment-5997480830')),
  'The model license config must preserve verifiable upstream evidence');
const thirdParty=await read('THIRD_PARTY_NOTICES.md');
for(const needle of [model.sha256,runtimeAsset.tarballSha256,'UNVERIFIED','licenses/Apache-2.0.txt'])
 assert(thirdParty.includes(needle),'Third-party notice incomplete: '+needle);
const specs=[
 {name:'screenshot.png',width:1360,minHeight:900,language:'ja'},
 {name:'screenshot-en.png',width:1360,minHeight:900,language:'en'},
 {name:'screenshot-mobile.png',width:390,minHeight:844,language:'ja'},
 {name:'screenshot-mobile-en.png',width:390,minHeight:844,language:'en'}
];
const pngMagic=Buffer.from([137,80,78,71,13,10,26,10]);
const pics=[];
for(const entry of specs){
 const filepath='assets/'+entry.name;
 const bytes=await readFile(filepath);
 assert(bytes.subarray(0,8).equals(pngMagic),'Invalid PNG: '+filepath);
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 assert.equal(width,entry.width,'Unexpected PNG width for '+filepath);
 assert(height>=entry.minHeight,'Unexpected PNG height for '+filepath);
 assert(bytes.length>3000,'Suspected blank/truncated screenshot '+filepath);
 pics.push({file:filepath,width,height,bytes:bytes.length,sha256:sha(bytes),language:entry.language});
}
const en=await read('README.md'),ja=await read('README.ja.md');
for(const name of ['screenshot.png','screenshot-en.png','screenshot-mobile.png','screenshot-mobile-en.png']){
 assert(en.includes('assets/'+name),'EN README missing screenshot link '+name);
 assert(ja.includes('assets/'+name),'JA README missing screenshot link '+name);
}
const provenance=await read('assets/SCREENSHOTS.md');
assert(provenance.includes('local synthetic video')&&provenance.includes('camera-off')&&provenance.includes('manual correction'),
  'Screenshot provenance must explain the local sample and actual manual correction');
const docs=await read(gates.reviewProtocol);
assert(docs.includes('risk-managed GO')&&docs.includes('LICENSE-MODEL')&&
 docs.includes('LICENSE-STANDALONE')&&docs.includes('not legal clearance'),
  'Release memo must disclose risk and the remaining source/NOTICE gap');
const report={
 schemaVersion:1,appVersion:expectedVersion,
 automatedEngineering:'PASS',releaseDecision:'GO',
 releaseDecisionBasis:'Owner accepted SHA-scoped provenance risk; NOT legal clearance',
 auditIsNotLegalAdvice:true,
 distribution:{
  readable:{path:output,bytes:htmlBytes.length,sha256:sha(htmlBytes)},
  selfExtract:{path:selfOutput,bytes:wrapperBytes.length,sha256:sha(wrapperBytes)},
  repositoryRoot:{path:rootFilename,sha256:sha(rootCopy)}
 },
 pinnedAssets:{
  icon:{sha256:actualSvgSha,embeddedOccurrences:2},
  model:{name:model.name,version:model.version,sha256:model.sha256,licenseStatus:'Apache-2.0 upstream maintainer default unless otherwise noted'},
  mediapipe:{version:runtimeAsset.version,tarballSha256:runtimeAsset.tarballSha256,
    wasmKey:'simd-wasm'}
 },
 readmeScreenshots:pics,
 unresolvedReleaseGates:unresolved.map(g=>({id:g.id,subject:g.subject,status:g.status})),
 acceptedReleaseExceptions:[{id:licenseException.id,status:licenseException.status,
   expectedNpmTarballSha256:licenseException.expectedNpmTarballSha256,
   expectedWasmSha256:licenseException.expectedWasmSha256,
   correspondingSourceVerified:false,completeBinaryThirdPartyNoticeSetVerified:false,
   notLegalClearance:true,acceptanceDate:licenseException.releaseAcceptance.date}],
 futureWork:futureWork.map(g=>({id:g.id,subject:g.subject,status:g.status})),
 hostedCsp:{historicalPreview:'v1.0.0 PR #10 only',currentPreview:'not covered by this standalone audit',productionSite:'not covered by this standalone audit'},
 note:'CI verifies reproducibility, not full legal clearance. The model has maintainer Apache-2.0 support; compiled npm WASM corresponding-source and completeness of transitive notices remain unverified but have an explicit owner release exception. Real-device and accuracy work remain deferred.'
};
await mkdir('dist',{recursive:true});
await writeFile('dist/release-audit.json',JSON.stringify(report,null,2)+'\n','utf8');
console.log('[release-audit] PASS mechanical integrity: '+htmlBytes.length+' + '+wrapperBytes.length+' bytes');
console.log('[release-audit] PASS 4 genuine README screenshots, pinned model/SIMD, SVG/license/notices');
console.log('[release-audit] GO: owner-accepted source/NOTICE evidence risk; not legal clearance ('+licenseException.id+')');
console.log('[release-audit] Future Work (not passed): '+futureWork.map(g=>g.id).join(', '));
console.log('[release-audit] Official notices verified. Exact source and exhaustive coverage remain unverified. Hosted CSP requires a separate check.');
