const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const events=[],status=[],device={id:'virtual',name:'Test',state:'connected',
  send(bytes,at){events.push([[...bytes],at])},clear(){events.push('clear')}};
const access={outputs:new Map([[device.id,device]])};
const ctx={window:{},navigator:{requestMIDIAccess:async()=>access},performance};
vm.runInNewContext(fs.readFileSync(__dirname+'/../suite/mod-mux.js','utf8'),ctx);
(async()=>{
 const out=ctx.window.ModMux.midiOutput(s=>status.push(s));
 await out.connect(()=>{});out.select(device.id);
 out.note(60,90,1,0,300);out.note(60,110,10,5,100);
 out.note(60,80,1,40,400);out.note(60,114,16,60,40);
 out.note(130,90,16,60,200);out.note(60,80,17,70,30);
 out.release(500);
 assert.deepEqual(events,[[[144,60,90],0],[[153,60,110],5],[[128,60,0],40],
   [[144,60,80],40],[[159,60,114],60],[[128,60,0],440],[[137,60,0],105],[[143,60,0],100]]);
 out.panic();assert.deepEqual(events.slice(-4),['clear',[[128,60,0],undefined],[[137,60,0],undefined],[[143,60,0],undefined]]);
 out.note(41,99,10,600,50);access.outputs.delete(device.id);access.onstatechange();
 assert.equal(out.port,null);assert.equal(status.length,1);
 assert.deepEqual(events.at(-1),[[137,41,0],undefined]);
 access.outputs.set(device.id,device);access.onstatechange();assert.equal(out.port,device);
 // Chrome has no clear(): a note-on still queued at Stop gets its own note-off, and Play waits for it.
 const {clear,...chrome}=device;access.outputs.set(device.id,chrome);out.select(device.id);events.length=0;
 const soon=performance.now()+120;out.note(50,90,3,soon,500);out.panic();
 assert.deepEqual(events,[[[146,50,90],soon],[[130,50,0],undefined],[[130,50,0],soon]]);
 assert.equal(out.quiet,soon);
 // A note-off already sent cannot end a note that a tempo change moved in front of it.
 events.length=0;out.note(51,90,3,1000,100);out.release(1150);out.note(51,80,3,1090,50);
 assert.deepEqual(events,[[[146,51,90],1000],[[130,51,0],1100],[[146,51,80],1100]]);
 events.length=0;out.panic(true);assert(events.some(([d])=>d[0]===191&&d[1]===123));
 access.outputs.set(device.id,device);
 // Dates come from the smallest gap: a currentTime that moves in 10 ms jumps still gives steady ones.
 let real=0;const perf=ctx.performance;ctx.performance={now:()=>real,timeOrigin:0};
 const audio={get currentTime(){return Math.floor(real/10)*10/1000}},ck=ctx.window.ModMux.clock(audio);
 for(real=0;real<60;real+=3.7)ck.sample();
 const dated=[];for(;real<900;real+=17.3){ck.sample();dated.push(ck.toPerf(1))}
 assert(Math.max(...dated)-Math.min(...dated)<1);assert(Math.abs(ck.toAudio(ck.toPerf(1))-1)<1e-9);
 ctx.performance=perf;
 // The same 5:4 group must sound on both routes with an internal rest.
 const {Step:S}=require('../modsequencer/engine.js');
 const p=S.project(),g=S.group(5,4),lane=p.drums[0];
 lane.ch=10;g.hits[1].on=false;g.hits[2].p=7;
 lane.notes=[S.cell(0,36,{tuplet:g})];
 const heard=[],a={},b={};a.postMessage=data=>b.onmessage?.({data});b.postMessage=data=>a.onmessage?.({data});
 ctx.setInterval=setInterval;ctx.clearInterval=clearInterval;
 ctx.window.modSequencerPort=a;const sender=ctx.window.ModMux.open();
 ctx.window.modSequencerPort=b;const receiver=ctx.window.ModMux.open({target:'sinth',play:m=>heard.push(m)});
 try{
   assert(sender.active('sinth'));out.select(device.id);events.length=0;
   for(const h of S.events(p,0,1)){
     sender.note('sinth',h.key,h.v/127,h.l.ch,h.at*500,h.gate*500);
     out.note(h.key,h.v,h.l.ch,h.at*500,h.gate*500);
   }
   out.release(1000);
   const attacks=events.filter(([d])=>d[0]===153);
   assert.deepEqual(attacks.map(([d,t])=>[d[1],t]),[[36,0],[43,200],[36,300],[36,400]]);
   assert.deepEqual(heard.map(m=>[143+m.channel,m.key,Math.round(m.velocity*127)]),attacks.map(x=>x[0]));
   assert.equal(events.filter(([d])=>d[0]===137).length,4);
 }finally{receiver.close();sender.close()}
 console.log('5:4 with a rest and a transposition passed on modMux and Web MIDI');
 console.log('Channel 1/10/16, same-key retrigger, gates, panic with and without clear(), unplug, reconnect, tempo change and steady dates passed');
})().catch(err=>{console.error(err);process.exitCode=1});
