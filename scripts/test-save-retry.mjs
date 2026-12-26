// Run the exact application's retry queue with controllable transaction failures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync('src/index.template.html','utf8');
const between=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end));
const records=new Map(),snapshots=new Map(),messages=[];
let failWrites=0,failDelete=false,reads=0;
const nodes=new Map();
function find(selector){
 if(!nodes.has(selector))nodes.set(selector,{value:'Example',dataset:{},before(element){
  element.nextElementSibling=this;
  element.parentElement=selector==='#savedHint'?find('#savedSessions'):find('#appMain');
 }});
 return nodes.get(selector);
}
const ctx={
 sessionStore:{
  async write(session,events){
   if(failWrites>0){failWrites--;throw Error('Temporary transaction failure');}
   for(const event of events){assert.equal(event.sessionId,session.sessionId);records.set(event.eventId,event);}
   snapshots.set(session.sessionId,session);
  },
  async deleteSession(id){
   if(failDelete)throw Error('Delete aborted');
   snapshots.delete(id);for(const [key,event] of records)if(event.sessionId===id)records.delete(key);
  },
  async list(){reads++;return [...snapshots.values()];}
 },
 state:{startTime:1,phase:'done',historyMismatch:false},
 timeline:{checkpoint(){},transition(){}},
 line:[],countName:()=>ctx.label,label:'Entrance',
 $:find,tr:key=>key,renderSavedSessions(){},console:{warn(){}},
 AppConfirm:{ask:async ({message})=>{messages.push(message);return ctx.approve;}},
 pauseCount(){ctx.state.phase='paused';},
 approve:true
};
const api=vm.runInNewContext('(()=>{'+between('// LEDGER:BEGIN','// LEDGER:END')+
 '\nconst ledger=createCountingLedger(countName);'+
 between('let currentSession=null','function transitionSession(')+
 between('async function refreshSavedSessions(','function renderSavedSessions(')+
 between('async function prepareToSwitch(','async function loadSavedSession(')+
 between('function exportCsv(','function exportSummary(')+
 `return {
  start(id){currentSession={sessionId:id,sourceType:'camera'};ledger.reset();state.startTime=1;},
  append(kind,direction='A_TO_B',delta=1){const row=kind==='auto'?ledger.auto(direction,10):kind==='undo'?ledger.undo(10):ledger.correct(direction,delta,10);return queueSnapshot(row);},
  queueSnapshot,retryPendingWrites,exportCsv,prepareToSwitch,deleteSessionRecord,refreshSavedSessions,
  pending:()=>pendingWrites.size,summary:()=>ledger.summary(),
  abandon(){retireSession(currentSession);state.storageFailure=null;currentSession=null;},
  list:()=>savedSessions
 };})()`,ctx);
api.start('a');failWrites=2;
const first=api.append('auto');ctx.label='Hall';
const next=api.append('correction','A_TO_B',-1);await Promise.all([first,next]);
assert(ctx.state.storageFailure);assert.equal(records.size,0);assert.equal(api.pending(),1);
assert.equal(find('#storageNotice').nextElementSibling,find('#appMain > .workspace'));
assert.equal(find('#storageNotice').dataset.kind,'error');
ctx.label='North';await api.append('undo');
assert.equal(api.pending(),0);assert.equal(ctx.state.storageFailure,null);
assert.equal(find('#storageNotice').hidden,true);assert.equal(find('#savedHint').hidden,false);
assert.equal(snapshots.get('a').counts.a,1);
assert.deepEqual(Array.from(records.values(),e=>[e.ordinal,e.directionLabel,e.delta]),[[1,'Entrance',1],[2,'Hall',-1],[3,'North',1]]);
assert.deepEqual(Array.from(api.exportCsv(true).slice(1),r=>r[3]),['Entrance','Hall','North']);
// Queued retry succeeds while a session is stopped, even if its last failure
// was a summary-only metadata update instead of an event.
failWrites=1;await api.queueSnapshot();assert(ctx.state.storageFailure);assert.equal(api.pending(),1);
await api.retryPendingWrites(Date.now());assert.equal(api.pending(),0);assert.equal(ctx.state.storageFailure,null);
// Persistent failure + Cancel at switch keeps active event/history/CSV intact.
failWrites=99;await api.append('correction','B_TO_A',1);ctx.approve=false;
assert.equal(await api.prepareToSwitch(),false);assert.equal(api.summary().b,1);assert.equal(api.pending(),1);
assert.equal(messages.at(-1),'switchUnsafe');
// A failed destructive delete preserves all pending records for the next retry.
failDelete=true;await assert.rejects(api.deleteSessionRecord('a'),/Delete aborted/);
assert.equal(api.pending(),1);assert.equal(api.summary().b,1);
failWrites=0;await api.retryPendingWrites(Date.now()+10000);assert.equal(snapshots.get('a').counts.b,1);
assert.equal(records.size,4);
// A successful delete retires the object before queued trailing writes run.
failDelete=false;
const deletion=api.deleteSessionRecord('a'),late=api.queueSnapshot();
await Promise.all([deletion,late]);assert(!snapshots.has('a'));assert.equal(records.size,0);assert.equal(api.pending(),0);
// Explicitly approved discard of an unsaved session is never retried into a new one.
api.start('discard');failWrites=10;await api.append('auto');ctx.approve=true;
assert.equal(await api.prepareToSwitch(),true);assert.equal(api.pending(),1);
api.abandon();api.start('next');failWrites=0;await api.append('auto','B_TO_A');
assert.equal(snapshots.get('next').counts.b,1);assert(!snapshots.has('discard'));
assert.equal(records.size,1);assert.equal(api.pending(),0);
// A slow prior list request cannot clobber the latest list.
const pendingReads=[];
ctx.sessionStore.list=()=>new Promise(resolve=>pendingReads.push(resolve));
const old=api.refreshSavedSessions(),recent=api.refreshSavedSessions();
pendingReads[1]([{sessionId:'new'}]);await recent;
pendingReads[0]([{sessionId:'old'}]);await old;assert.equal(api.list()[0].sessionId,'new');
// Database open failures clear the cache for the next attempt.
let opens=0;const db={};
const store=vm.runInNewContext('(()=>{'+between('// STORE:BEGIN','// STORE:END')+';return createSessionStore();})()',{
 indexedDB:{open(){const request={result:db};if(++opens===1)queueMicrotask(()=>request.onerror());else queueMicrotask(()=>request.onsuccess());return request;}}
});
await assert.rejects(store.open(),/open failed/);assert.equal(await store.open(),db);assert.equal(opens,2);
console.log('[storage retry] PASS atomic retries, historical labels, cancellation/discard, failed delete, queue isolation and database reopen');
