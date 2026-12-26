// Drive the shipped scheduler with a controllable audio clock. No browser timer jitter.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const src = fs.readFileSync(require.resolve('../studio.js'), 'utf8');
function rig() {
  const tr = {pat:{len:16, moves:{1:[0.2]}, notes:[]}, eng:{ready:true}};
  const timers = new Map(), ctx = {currentTime:0}, touching = {};
  const writes = [];
  const env = {tr, tracks:[tr], ctx, touching, bpm:120, swing:0, cur:()=>tr,
    audible:()=>true, mac:()=>0.8, setMac:(_,i,v)=>writes.push([i,v]),
    lane:(t,i)=>t.pat.moves[i], paintPad(){}, save(){}, view:'play',
    clearInterval(){}, clearTimeout:h=>timers.delete(h), paintTransport(){}, drawGrid(){},
    setTimeout(fn,ms){timers.set(fn,ms); return fn;}};
  vm.runInNewContext(src.slice(src.indexOf('  var seq = {'),src.indexOf('  function recordOn(')),env);
  Object.assign(env.seq,{playing:true,nextT:0.08});
  env.pump();
  return {env,writes,fire(){ctx.currentTime=0.08; for(const [fn,ms] of [...timers]) if(ms<=81) fn();}};
}
test('a touch after scheduling takes priority at the beat',()=>{
  const {env,writes,fire}=rig();
  env.touching[1]=true;
  env.seq.rec=true;
  fire();
  assert.deepEqual(writes,[]);
  assert.equal(env.tr.pat.moves[1][0],0.8);
});
test('a step edited during lookahead plays its new value',()=>{
  const {env,writes,fire}=rig();
  env.tr.pat.moves[1][0]=0.6;
  fire();
  assert.deepEqual(writes,[[1,0.6]]);
});
test('clearing a lane or stopping cancels queued moves',()=>{
  for(const action of [e=>{e.tr.pat.moves={};},e=>e.stop()]){
    const {env,writes,fire}=rig();
    action(env); fire(); assert.deepEqual(writes,[]);
  }
});
