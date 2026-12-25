// Deterministic coverage/recovery/bucket calculations extracted from the
// actual standalone HTML. The runtime retains no camera frames in these records.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('src/index.template.html','utf8');
const b=html.indexOf('// SESSION:BEGIN'),e=html.indexOf('// SESSION:END');
assert(b>=0&&e>b,'SESSION model markers missing');
const factory=vm.runInNewContext('(()=>{'+html.slice(b+16,e)+';return createSessionTimeline;})()');
const time=factory();
let passes=0;
function pass(name,run){run();passes++;console.log('[sessions] PASS '+name);}
const at=iso=>Date.parse(iso);
const base=()=>time.create({sessionId:'fixture-1',name:'People crossings',
  createdAt:at('2026-10-11T10:00:00.000Z'),
  labels:{A_TO_B:'Entry',B_TO_A:'Exit'},
  line:[{x:.1,y:.5},{x:.9,y:.5}],appVersion:'0.4.0',modelVersion:'EfficientDet-Lite0-int8-1'});
pass('time segments and coverage',()=>{
 const s=base();
 time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
 time.transition(s,'paused',at('2026-10-11T10:00:50Z'));
 time.transition(s,'counting',at('2026-10-11T10:01:10Z'));
 time.transition(s,'interrupted',at('2026-10-11T10:01:40Z'));
 time.transition(s,'done',at('2026-10-11T10:02:00Z'));
 assert.equal(s.coverageIntervals.length,4);
 assert.deepEqual(Object.assign({},time.durations(s)),{
   observedMs:80000,pausedMs:20000,missingMs:20000
 });
 assert.equal(s.state,'done');
 assert.equal(s.endedAt,'2026-10-11T10:02:00.000Z');
});
pass('crash recovery closes observed exactly at last checkpoint and creates missing interval',()=>{
 const s=base();
 time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
 time.checkpoint(s,at('2026-10-11T10:00:30Z'));
 time.recover(s,at('2026-10-11T10:07:00Z'));
 assert.equal(s.state,'interrupted');
 assert.equal(s.coverageIntervals[0].endedAt,'2026-10-11T10:00:30.000Z');
 assert.equal(s.coverageIntervals[1].type,'missing');
 assert.equal(s.coverageIntervals[1].startedAt,'2026-10-11T10:00:30.000Z');
 const d=time.durations(s,at('2026-10-11T10:07:00Z'));
 assert.equal(d.observedMs,30000);
 assert.equal(d.missingMs,390000);
 time.transition(s,'counting',at('2026-10-11T10:07:20Z'));
 const continued=time.durations(s,at('2026-10-11T10:07:30Z'));
 assert.equal(continued.observedMs,40000);
 assert.equal(continued.missingMs,410000);
});
pass('recover finished and paused sessions never silently resumes',()=>{
 for(const phase of ['done','paused','interrupted']){
   const s=base();time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
   time.transition(s,phase,at('2026-10-11T10:00:10Z'));
   const before=JSON.stringify(s);
   time.recover(s,at('2026-10-11T15:00:00Z'));
   assert.equal(s.state,phase);
   assert.equal(JSON.stringify(s),before);
 }
});
pass('5-minute windows mark observed, partial and missing separately',()=>{
 const s=base();
 time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
 time.transition(s,'interrupted',at('2026-10-11T10:02:00Z'));
 time.transition(s,'counting',at('2026-10-11T10:06:00Z'));
 time.transition(s,'done',at('2026-10-11T10:07:00Z'));
 const events=[
   {occurredAt:'2026-10-11T10:01:00.000Z',direction:'A_TO_B',kind:'auto',delta:1},
   {occurredAt:'2026-10-11T10:06:10.000Z',direction:'B_TO_A',kind:'auto',delta:1},
   {occurredAt:'2026-10-11T10:06:12.000Z',direction:'B_TO_A',kind:'correction',delta:-1},
   {occurredAt:'2026-10-11T10:06:15.000Z',direction:'B_TO_A',kind:'undo',delta:1}
 ];
 const rows=time.aggregation(s,events,5);
 assert.equal(rows.length,2);
 assert.equal(rows[0].coverageStatus,'partial');
 assert.equal(rows[0].autoA,1);
 assert.equal(rows[0].observedMs,120000);
 assert.equal(rows[0].missingMs,180000);
 assert.equal(rows[1].coverageStatus,'partial');
 assert.equal(rows[1].autoB,1);
 assert.equal(rows[1].manualB,0);
 assert.equal(rows[1].totalB,1);
 assert.equal(rows[1].observedMs,60000);
 assert.equal(rows[1].missingMs,60000);
});
pass('fully missing bucket is not misreported as observed zero',()=>{
 const s=base();
 time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
 time.transition(s,'interrupted',at('2026-10-11T10:00:30Z'));
 time.transition(s,'done',at('2026-10-11T10:18:00Z'));
 const rows=time.aggregation(s,[],5);
 assert(rows.some(r=>r.coverageStatus==='missing'&&r.observedMs===0&&r.missingMs>0));
 assert.equal(rows[1].coverageStatus,'missing');
});
pass('15-minute and 60-minute summaries have expected direction totals',()=>{
 const s=base();
 time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
 time.transition(s,'done',at('2026-10-11T10:22:00Z'));
 const e=[{occurredAt:'2026-10-11T10:03:00Z',direction:'A_TO_B',kind:'auto',delta:1},
 {occurredAt:'2026-10-11T10:16:00Z',direction:'A_TO_B',kind:'correction',delta:1}];
 assert.equal(time.aggregation(s,e,15).length,2);
 assert.equal(time.aggregation(s,e,60).reduce((n,r)=>n+r.totalA,0),2);
});
pass('post-finish manual correction stays in last bucket',()=>{
  const s=base();
  time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
  time.transition(s,'done',at('2026-10-11T10:07:00Z'));
  const e=[
    {occurredAt:'2026-10-11T10:06:58Z',direction:'A_TO_B',kind:'auto',delta:1},
    {occurredAt:'2026-10-11T10:08:00Z',direction:'A_TO_B',kind:'correction',delta:-1},
    {occurredAt:'2026-10-11T10:08:04Z',direction:'A_TO_B',kind:'undo',delta:+1}
  ];
  const buckets=time.aggregation(s,e,5);
  assert.equal(buckets.length,2);
  assert.equal(buckets.at(-1).manualA,0);
  assert.equal(buckets.reduce((n,r)=>n+r.totalA,0),1);
});
pass('boundary finish does not generate a zero-duration bucket',()=>{
  const s=base();
  time.transition(s,'counting',at('2026-10-11T10:00:00Z'));
  time.transition(s,'done',at('2026-10-11T10:05:00Z'));
  assert.equal(time.aggregation(s,[],5).length,1);
});
pass('session never stores face, camera frame or persistent person ID',()=>{
 const s=base();const serialized=JSON.stringify(s);
 assert(!serialized.includes('imageData')&&!serialized.includes('faceVector'));
 assert.equal(s.schemaVersion,1);assert.equal(s.sourceType,'camera');
 assert(s.runtimeInfo.wasmFlavor==='simd');
});
pass('video positions group sparse signed counts, never infer media coverage',()=>{
 const f=(id,kind,direction,delta,sourceTimeMs,undoOf='')=>({id,kind,direction,delta,sourceTimeMs,undoOf});
 const events=[f('a','auto','A_TO_B',1,0),f('b','correction','A_TO_B',-1,300000),
   f('c','correction','B_TO_A',1,600000),f('d','undo','B_TO_A',-1,1500000,'c'),
   f('e','auto','B_TO_A',1,1500000),f('f','auto','A_TO_B',1,1500001),
   f('g','correction','A_TO_B',1,null),f('h','undo','A_TO_B',-1,600000,'g')];
 const snapshot=JSON.stringify(events);
 for(const minutes of [5,15,60]){
   const rows=time.mediaAggregation(events,minutes,1500000);
   assert.equal(rows.reduce((s,r)=>s+r.totalA,0),1);
   assert.equal(rows.reduce((s,r)=>s+r.totalB,0),1);
   assert(rows.every(r=>!('coverageStatus' in r)&&!('observedMs' in r)));
   const unknown=rows.at(-1);assert.equal(unknown.startMs,null);
   assert.equal(unknown.endMs,null);assert.equal(unknown.autoA,1);assert.equal(unknown.manualA,0);
 }
 const rows=time.mediaAggregation(events,5,1500000);
 assert.equal(rows.map(r=>r.startMs).join(','),'0,300000,600000,1200000,');
 assert.equal(rows[1].totalA,-1,'Do not clamp bucket net corrections');
 assert.equal(rows[2].totalB,0,'Undo belongs to original correction');
 assert.equal(rows[3].endMs,1500000,'EOF is included in the final (not next) bucket');
 assert.equal(JSON.stringify(events),snapshot,'The original exportable ledger is never mutated');
});
pass('video position distinguishes unknown, empty, unknown duration and exact partial tail',()=>{
 assert.equal(time.mediaAggregation([],5,600000).length,0);
 const ev=(pos)=>({id:'u',kind:'auto',direction:'B_TO_A',delta:1,sourceTimeMs:pos});
 const unknown=time.mediaAggregation([ev(null),ev(undefined),ev(-1),ev(Infinity),ev('0'),ev(NaN)],5,600000);
 assert.equal(unknown.length,1);assert.equal(unknown[0].startMs,null);assert.equal(unknown[0].totalB,6);
 const [noDuration]=time.mediaAggregation([ev(680000)],5,undefined);
 assert.equal(noDuration.startMs,600000);assert.equal(noDuration.endMs,900000);
 const [tail]=time.mediaAggregation([ev(680012)],5,680012);
 assert.equal(tail.startMs,600000);assert.equal(tail.endMs,680012);
 assert.throws(()=>time.mediaAggregation([],1,12000),/Invalid interval/);
});
console.log('[sessions] '+passes+' scenario tests passed');
