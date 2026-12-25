// Research-grade audit of the actual pinned npm archive: package license,
// embedded JS+WASM SHA256, LICENSE/NOTICE files, and v1.5.0 source evidence.
// Does NOT claim legal clearance for compiled third-party dependencies.
// The downloaded archive and binaries are kept in memory.
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const hash=x=>createHash('sha256').update(x).digest('hex');
const dep=JSON.parse(await readFile('dependencies.json','utf8')).dependencies.find(x=>x.id==='mediapipe');
const lock=JSON.parse(await readFile('dependencies.lock.json','utf8')).dependencies.find(x=>x.id==='mediapipe');
if(!dep||!lock||dep.version!=='1.5.0'||dep.version!==lock.version)throw Error('Pinned npm package version mismatch');
const archiveUrl='https://registry.npmjs.org/@mediapipe/tasks-vision/-/tasks-vision-'+dep.version+'.tgz';
const response=await fetch(archiveUrl,{redirect:'follow',signal:AbortSignal.timeout(45000)});
if(!response.ok)throw Error('Could not fetch pinned npm archive: '+response.status);
const archive=Buffer.from(await response.arrayBuffer());
const digest=hash(archive);
if(digest!==lock.tarballSha256)throw Error('npm archive hash does not match checked-in lock: '+digest);
const tar=gunzipSync(archive);
const members=[];
function text(buf){return buf.toString('utf8').replace(/\0.*$/s,'').trim();}
for(let pos=0;pos+512<=tar.length;){
 const header=tar.subarray(pos,pos+512);
 if(header.every(v=>v===0))break;
 const name=text(header.subarray(0,100));
 const prefix=text(header.subarray(345,500));
 const fullName=prefix?prefix+'/'+name:name;
 const mode=text(header.subarray(100,108));
 const size=parseInt(text(header.subarray(124,136)).trim()||'0',8);
 const type=header.subarray(156,157).toString('ascii');
 if(!fullName||!Number.isSafeInteger(size)||size<0||
    fullName.includes('..')||fullName.startsWith('/')||fullName.includes('\\'))
  throw Error('Unsafe npm archive path/header');
 const start=pos+512;
 if(start+size>tar.length)throw Error('Truncated npm archive member: '+fullName);
 if(type==='0'||type==='\0'||type===''){
  const bytes=tar.subarray(start,start+size);
  members.push({name:fullName,bytes});
 }
 pos=start+512*Math.ceil(size/512);
}
const get=name=>members.find(m=>m.name===name)?.bytes;
const pkgBuf=get('package/package.json');
if(!pkgBuf)throw Error('Actual published package.json missing');
const packageJson=JSON.parse(pkgBuf.toString('utf8'));
if(packageJson.version!==dep.version||packageJson.license!=='Apache-2.0')
 throw Error('Published package metadata does not match pinned version/license');
const noticeMatches=members.filter(m=>/(^|\/)(LICEN[CS]E|NOTICE|COPYING|AUTHORS|THIRD_PARTY|THIRDPARTY)(?:$|[._-])/i.test(m.name))
 .map(m=>({path:m.name,bytes:m.bytes.length,sha256:hash(m.bytes),preview:m.bytes.toString('utf8').slice(0,180)}));
const publishedMembers=members.filter(m=>m.name.startsWith('package/wasm/')||m.name==='package/vision_bundle.mjs')
 .map(m=>({path:m.name,bytes:m.bytes.length,sha256:hash(m.bytes)}));
const wasmEntry=publishedMembers.find(x=>x.path==='package/wasm/vision_wasm_internal.wasm');
const moduleEntry=publishedMembers.find(x=>x.path==='package/vision_bundle.mjs');
if(!wasmEntry||!moduleEntry)throw Error('Actual distribution binary entries were not found in tarball');
const review=JSON.parse(await readFile('src/mediapipe-distribution.json','utf8'));
const app=JSON.parse(await readFile('app.config.json','utf8'));
const releaseGates=JSON.parse(await readFile('docs/release-gates.v'+app.version+'.json','utf8'));
const accepted=releaseGates.gates.find(x=>x.id==='LICENSE-STANDALONE');
if(releaseGates.decision!=='GO'||accepted?.status!=='risk_accepted'||
 accepted?.severity!=='release_exception'||accepted?.releaseAcceptance?.notLegalClearance!==true)
 throw Error('Risk-managed GO must disclose explicit owner acceptance');
if(digest!==accepted.expectedNpmTarballSha256||wasmEntry.sha256!==accepted.expectedWasmSha256||
 wasmEntry.bytes!==accepted.expectedWasmBytes)
 throw Error('Pinned MediaPipe bytes differ from the release acceptance; re-review required');
if(review.package!==packageJson.name||review.version!==dep.version||
   review.tarballSha256!==digest||accepted.expectedPackageVersion!==review.version||
   releaseGates.version!==app.version||accepted.releaseAcceptance.date!=='2026-12-25')
 throw Error('Review or acceptance scope mismatch');
const reviewedFiles=review.assets.map(item=>{
 const observed=publishedMembers.find(x=>x.path==='package/'+item.path);
 if(!observed||observed.bytes!==item.bytes||observed.sha256!==item.sha256)
  throw Error('npm runtime member differs from review: '+item.path);
 return {...observed,embeddedSha256:item.path==='vision_bundle.mjs'?review.embeddedModuleSha256:item.sha256};
});
const approved=[accepted.expectedModuleSha256,accepted.expectedLoaderSha256,accepted.expectedWasmSha256];
if(reviewedFiles.length!==3||reviewedFiles.some((x,i)=>x.sha256!==approved[i])||
   review.embeddedModuleSha256!==accepted.expectedModifiedModuleSha256)
 throw Error('Reviewed JS or WASM outside the approved scope');
for(const [name,approvedHash] of [['LICENSE',accepted.expectedLicenseSha256],['NOTICE',accepted.expectedNoticeSha256]]){
 const body=get('package/'+name);
 const document=review.documents[name];
 if(!body||hash(body)!==document.sha256||document.sha256!==approvedHash||
    !body.equals(await readFile(document.file)))
  throw Error('Missing or changed npm '+name);
}
if(!get('package/NOTICE').includes('https://eigen.googlesource.com/mirror/'))
 throw Error('Expected Eigen notice source is missing');
const source=review.upstream;
const upstream={
 repo:'google-ai-edge/mediapipe',
 sourceTag:source.tag,sourceCommit:source.commit,
 workspace:'https://github.com/google-ai-edge/mediapipe/blob/'+source.commit+'/WORKSPACE',
 eigenCommit:source.eigenWorkspaceRef,eigenTarballSha256:source.eigenArchiveSha256,
 eigenSource:source.eigenNoticeUrl+'+/'+source.eigenWorkspaceRef,
 bazelVisionWasmSha256:source.wasmSha256,
 bazelVisionWasmUrl:'https://github.com/google-ai-edge/mediapipe/blob/'+source.commit+'/third_party/wasm_files.bzl'
};
const matchingTagWasm=wasmEntry.sha256===upstream.bazelVisionWasmSha256;
if(upstream.bazelVisionWasmSha256!==accepted.expectedTaggedBazelWasmSha256)
 throw Error('Tagged reference SHA changed; re-review provenance');
const report={
 auditedAt:new Date().toISOString(),
 package:{name:dep.package,version:dep.version,declaredLicense:packageJson.license,
  lockSha256:lock.tarballSha256,verifiedTarballSha256:digest,archiveBytes:archive.length,
  packageDependencies:packageJson.dependencies||{},fileCount:members.length},
 licenseNoticeFiles:noticeMatches,
 shippedRuntimeFiles:reviewedFiles,
 packageLicenseAndNoticeVerified:true,
 upstream,
 sourceCorrelation:{wasmByteIdenticalToReleaseTagBazelArtifact:matchingTagWasm,
   actualNpmWasmSha256:wasmEntry.sha256,
   releaseTagBazelWasmSha256:upstream.bazelVisionWasmSha256,
   sourceMappingStatus:matchingTagWasm?'TAG_WASM_HASH_MATCHES':
     'TAG_WASM_HASH_DIFFERS_EXACT_WASM_SOURCE_REVISION_NOT_ESTABLISHED',
   exactCorrespondingSourceVerified:false,completeBinaryThirdPartyNoticeSetVerified:false,
   releaseDisposition:'GO_BY_OWNER_RISK_ACCEPTANCE_NOT_LEGAL_CLEARANCE'},
 notes:[
  'The npm archive includes LICENSE and NOTICE. Both match the copies used by Help.',
  'The JS usage logger is removed locally. The loader and WASM are unmodified.',
  'See docs/MEDIAPIPE_1.5.0.md for the separate Code and Data comparison and Eigen reference archive.',
  'Binary-to-source attribution and comprehensive notice coverage remain unverified. Owner approval only covers the pinned distribution.'
 ]
};
await mkdir('dist',{recursive:true});
await writeFile('dist/compiled-runtime-license-audit.json',JSON.stringify(report,null,2)+'\n');
console.log('[runtime-license] npm tarball SHA256 verified '+digest);
console.log('[runtime-license] published tarball files='+members.length+
 ' LICENSE/NOTICE candidates='+JSON.stringify(noticeMatches));
console.log('[runtime-license] pinned WASM '+JSON.stringify(wasmEntry));
console.log('[runtime-license] tag provenance '+report.sourceCorrelation.sourceMappingStatus);
console.log('[runtime-license] Exact npm source/NOTICE mapping remains unverified; GO exception accepted for unchanged hashes');
console.log('[runtime-license] Eigen upstream pinned '+upstream.eigenCommit);
