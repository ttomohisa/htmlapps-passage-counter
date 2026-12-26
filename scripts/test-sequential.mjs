// Exercise the real async generation/seek loop without loading a model.
// These tests validate control flow, not detector accuracy or decoder behavior.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const source=readFileSync('src/index.template.html','utf8');
const ops=source.match(/\/\/ OPERATIONS:BEGIN([\s\S]*?)\/\/ OPERATIONS:END/)[1];
const loop=source.slice(source.indexOf('      function cancelSequential(){'),source.indexOf('      async function analyzeFrame('));
function fixture({hold=false,duration=255,cursor=-1,detect}={}){
 const state={analysisGeneration:0,sequentialRunning:false,phase:'counting',sampleCursorMs:cursor,videoDurationMs:duration,frameHandle:0};
 let time=0,pending=null;const listeners=new Map(),frames=[];
 const fire=()=>{pending=null;video.seeking=false;for(const callback of [...(listeners.get('seeked')||[])])callback();};
 const video={readyState:2,seeking:false,pause(){},addEventListener(name,fn){if(!listeners.has(name))listeners.set(name,new Set());listeners.get(name).add(fn);},removeEventListener(name,fn){listeners.get(name)?.delete(fn);},
  get currentTime(){return time;},set currentTime(next){time=next;video.seeking=true;pending=fire;if(!hold)queueMicrotask(fire);}};
 const context={state,video,frames,DOMException,setTimeout,clearTimeout,performance,document:{visibilityState:'visible'},
  cancelAnimationFrame(){},analyzeFrame(now,ms){frames.push(ms);return detect?detect():true;},draw(){},renderVideoTime(){},$:()=>({textContent:''}),tr:()=>'{percent}',
  finishCount(){state.phase='done';},interrupt(message){state.phase='interrupted';},console};
 const api=vm.runInNewContext(`(()=>{${ops}\n${loop};return {runSequential,cancelSequential};})()`,{...context,TextEncoder,Uint8Array,DataView});
 return {api,state,frames,release(){pending?.();},listenerCount(){return [...listeners.values()].reduce((n,s)=>n+s.size,0);}};
}
const first=fixture();await first.api.runSequential();
assert.deepEqual(first.frames,[0,100,200,254]);assert.equal(first.state.phase,'done');assert.equal(first.state.sampleCursorMs,254);assert.equal(first.listenerCount(),0);
const resumed=fixture({cursor:100});await resumed.api.runSequential();assert.deepEqual(resumed.frames,[200,254]);
const paused=fixture({hold:true});const running=paused.api.runSequential();
await new Promise(r=>setTimeout(r,0)); // sample zero analyzed; sample 100 seek is held
assert.deepEqual(paused.frames,[0]);paused.state.phase='paused';paused.api.cancelSequential();paused.release();await running;
assert.deepEqual(paused.frames,[0]);assert.equal(paused.state.sampleCursorMs,0);assert.equal(paused.state.phase,'paused');assert.equal(paused.listenerCount(),0);
const replaced=fixture({hold:true,cursor:0});const obsolete=replaced.api.runSequential();
replaced.api.cancelSequential();replaced.state.phase='ready';replaced.release();await obsolete;
assert.deepEqual(replaced.frames,[]);assert.equal(replaced.state.sampleCursorMs,0);assert.equal(replaced.listenerCount(),0);
console.log('[sequential] PASS ordered samples, resume cursor, pending-seek cancellation and source replacement');

// Pausing while a worker owns the frame must not advance the resume cursor.
let resolveDetection;
const delayed=fixture({detect:()=>new Promise(resolve=>{resolveDetection=resolve;})});
const waiting=delayed.api.runSequential();
await new Promise(resolve=>setTimeout(resolve,0));
assert.deepEqual(delayed.frames,[0]);delayed.state.phase='paused';delayed.api.cancelSequential();
resolveDetection(false);await waiting;
assert.equal(delayed.state.sampleCursorMs,-1);assert.equal(delayed.state.phase,'paused');
console.log('[sequential] PASS pending detection cancelled without committing its sample');

// Inference now crosses an asynchronous boundary. Exercise the real result
// gate, not just the seek loop: no stale tracks, queue or updated sample time.
const analyze=source.slice(source.indexOf('      async function analyzeFrame('),source.indexOf('      function renderState(message)'));
{
  const results=[],inferences=[],recorded=[],doc={visibilityState:'visible'},fps={};
  const detector={detectForVideo(){return new Promise((resolve,reject)=>inferences.push({resolve,reject}));}};
  const st={detector,frameEpoch:0,lastTimestamp:0,frameInFlight:null,phase:'counting',fileNeedsReanalysis:false};
  const frame=vm.runInNewContext('('+analyze.trim()+')',{state:st,document:doc,performance,video:{},
    inferencePacer:{record(...a){recorded.push(a);},snapshot:()=>({fps:9})},$:()=>fps,
    isFileMode:()=>true,trackPeople:(boxes,ms)=>results.push([boxes.length,ms]),updateRecognitionStatus(){}});
  const hit={detections:[{boundingBox:{width:10},categories:[{categoryName:'person'}]}]};
  const a=frame(10,100);assert.equal(await frame(11,111),false);assert.equal(inferences.length,1);
  st.frameEpoch++;inferences.shift().resolve(hit);assert.equal(await a,false);assert.equal(results.length,0);
  const b=frame(20,200),c=frame(21,300,true);assert.equal(inferences.length,1);
  inferences.shift().resolve(hit);assert.equal(await b,true);await Promise.resolve();assert.equal(inferences.length,1);
  inferences.shift().resolve(hit);assert.equal(await c,true);assert.deepEqual(results,[[1,200],[1,300]]);
  const old=frame(30,400);st.detector=null;inferences.shift().reject(Error('closed'));
  assert.equal(await old,false);assert.equal(recorded.length,2);
}
console.log('[frames] PASS single in-flight, drops stale results, ordered media timestamps and stale errors');

// A browser can offer OffscreenCanvas for 2D but WebGL only on a DOM canvas.
// A failed worker graphics probe must not lead back to that same canvas type.
const initSource = source.slice(source.indexOf('async function initEmbeddedDetector('), source.indexOf('function closeCamera()'));
assert(initSource.includes('await openWorkerDetector'));
async function exerciseDetectorInit(mode) {
  class WorkerUnavailable extends Error {}
  const canvas = { nodeName: 'CANVAS' };
  const worker = { close() {} };
  const state = {};
  const calls = [];
  const local = {
    close() { calls.push('close'); },
    detectForVideo(video, time) { calls.push([video, time]); return { detections: [] }; }
  };
  const ctx = {
    state, WorkerUnavailable, DOMException, setTimeout, $: () => ({}),
    getAsset() {}, checkPreparation() {}, setPreparationStage() {},
    document: { createElement(tag) { assert.equal(tag, 'canvas'); return canvas; } },
    async openWorkerDetector() {
      if (mode === 'unsupported') throw new WorkerUnavailable('No worker graphics context');
      if (mode === 'broken') throw new Error('bad model');
      return worker;
    },
    async buildEmbeddedDetector(assets, step, check, selected) {
      assert.equal(selected, canvas, 'Use a DOM canvas when worker graphics are unavailable');
      calls.push('local');
      return local;
    }
  };
  const init = vm.runInNewContext('(' + initSource.trim() + ')', ctx);
  await init({ signal: { aborted: false } });
  if (mode === 'unsupported') {
    state.detector.detectForVideo('frame', 2000);
    state.detector.close();
    assert.deepEqual(calls, ['local', ['frame', 2000], 'close']);
  } else {
    assert.equal(state.detector, worker);
    assert.deepEqual(calls, []);
  }
}
await exerciseDetectorInit('unsupported');
await exerciseDetectorInit('normal');
await assert.rejects(exerciseDetectorInit('broken'), /bad model/);
console.log('[sequential] PASS graphics fallback, worker reuse and error propagation');
