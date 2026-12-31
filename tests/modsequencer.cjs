const {Step:S}=require('../modsequencer/engine.js');
const assert=require('node:assert/strict');
for(const [dir,want] of ['01230123','32103210','01232101','32101232'].entries()){
  assert.equal(Array.from({length:8},(_,n)=>S.index(n,4,dir)).join(''),want);
  assert.equal(S.index(125,1,dir),0);
}
const p=S.project(),r=p.rolls[0];
r.length=4;
r.notes=[S.cell(0,60),S.cell(1,62),S.cell(2,64),S.cell(3,65)];
r.heads.forEach(l=>l.on=true);
const all=S.events(p,0,4);
assert.deepEqual(r.heads.map((_,i)=>all.filter(h=>h.i===i+6).length),[16,8,12,4]);
assert.deepEqual(all.slice(0,4).map(h=>h.key),[60,77,48,72]);
const d=S.project(),l=d.drums[0];
l.notes=[S.cell(1,36,{r:4,vel:84,p:-3,time:-25}),S.cell(2,36,{pr:0}),S.cell(3,36,{time:34})];
l.level=100;
assert.deepEqual(S.events(d,0,1).map(h=>h.at),[.1875,.25,.3125,.375,.835]);
assert.deepEqual(S.events(d,0,.25).map(h=>[h.key,h.v]),[[33,84]]);
const example=S.project(true);
for(const rate of Object.keys(S.rates)){
  l.rate=rate;l.notes[0].pr=51;l.notes[2].r=8;
  const cuts=[0,.111,.71,1.65,1.701,2,3.5,4,8];
  const slices=cuts.slice(1).flatMap((t,i)=>S.events(d,cuts[i],t,127));
  assert.deepEqual(slices,S.events(d,0,8,127));
}
const riff=S.validate(S.fromRiff({rhythm:{steps:12,pitches:{0:1},grid:{0:[{v:1,r:3,vel:88,p:2,pr:54}]}},melody:{steps:16,grid:[{v:1,note:3,oct:4,len:2}]}}));
assert.equal(riff.drums[0].length,12);assert.equal(riff.drums[0].notes[0].r,3);
assert.equal(riff.rolls[0].notes[0].n,63);
assert.throws(()=>S.validate({...example,bpm:0}));
const midi=S.midi(p,16,24);
assert.equal(Buffer.from(midi.slice(0,4)).toString(),'MThd');
assert.equal(midi[11],5);
console.log('Directions, rates, polyphony, microtiming, ratchets, probability windows, import, validation and MIDI header passed');
const q=S.project(), kick=q.drums[0];
kick.swing=50;
kick.notes=[S.cell(0,36,{r:2}),S.cell(1,36,{r:2})];
q.drums[1].notes=[S.cell(0,38)];
kick.solo=true;
assert.deepEqual(S.events(q,0,.5).map(e=>e.at),[0,.15625,.3125,.40625]);
assert.equal(S.cursor(kick,.30,16),0);
assert.equal(S.cursor(kick,.3125,16),1);
assert.deepEqual(S.events(q,0,.3).concat(S.events(q,.3,.5)),S.events(q,0,.5));
const old=S.project(true);
old.format='modStep1';
S.tracks(old).forEach(({l})=>{delete l.swing;delete l.solo});
assert.deepEqual(S.validate(old),S.project(true));
console.log('Swing, cursor, solo and legacy import passed');
const tu=S.project(),track=tu.drums[0];
track.level=100;
const note=S.cell(0,36,{tuplet:S.group(3,2)});track.notes=[note,S.cell(1,36)];
for(const [count,span] of [[3,2],[3,4],[5,4],[5,8],[6,4],[7,4],[7,8],[9,8],[2,3],[4,3],[4,5],[5,6],[9,16]]){
  note.tuplet=S.group(count,span);
  const expected=S.events(tu,0,4);
  assert.equal(expected.length,count);
  expected.forEach((e,j)=>assert(Math.abs(e.at-j*span/4/count)<1e-9));
  const batch=Array.from({length:128},(_,k)=>S.events(tu,k/32,(k+1)/32)).flat();
  assert.deepEqual(batch,expected);
}
note.tuplet=S.group(3,2);
note.tuplet.hits[1].on=false;
note.tuplet.hits[2].p=7;
note.tuplet.hits[2].vel=70;
assert.deepEqual(S.events(tu,0,4).map(h=>[h.key,h.v]),[[36,100],[43,70]]);
track.dir=1;
assert.deepEqual(S.events(tu,0,4).map(h=>h.key),[43,36]);
track.dir=0;
assert.deepEqual(S.validate(JSON.parse(JSON.stringify(tu))),tu);
delete note.tuplet;
assert.equal(S.events(tu,0,4)[1].at,.25);
const legacySeek=S.project();legacySeek.format='modSeek1';assert.deepEqual(S.validate(legacySeek),S.project());
const imported=S.fromRiff({rhythm:{grid:{0:[{v:1,r:3,rs:2,hits:[{v:1},{v:0},{v:1,p:5}]}]}},bass:{grid:[{v:1,note:0,oct:3,r:5,len:4,sub:[0,2,null,4,7]}]}});
assert.deepEqual(S.events(S.validate(imported),0,4).filter(h=>h.d===0).map(h=>h.key),[36,41]);
assert.deepEqual(S.events(imported,0,4).filter(h=>h.d<0).map(h=>h.key),[48,50,52,55]);
console.log('Tuplet timing, coverage, reverse order, member edits, modRiff and modSeek imports passed');
// mõdRïff's lean: later hits of a tuplet and later repeats at 75%, unless a hit has its own velocity.
const le=S.project(),ld=le.drums[0];ld.level=100;
ld.notes=[S.split(S.cell(0,36,{p:3,pr:90,r:2}),3,2),S.cell(4,36,{r:3})];
const [h0,h1]=ld.notes[0].tuplet.hits;
assert.deepEqual([h0.r,h1.r,h0.p,h1.p,h1.pr,ld.notes[0].p,ld.notes[0].pr],[2,1,3,3,90,0,100]);
ld.notes[0].tuplet.hits.forEach(h=>h.pr=100);
assert.deepEqual(S.events(le,0,4).map(h=>h.v),[100,75,75,75,100,75,75]);
S.split(ld.notes[0],5,4);assert.equal(ld.notes[0].tuplet.hits[4].p,3);
S.join(ld.notes[0]);assert.deepEqual([ld.notes[0].p,ld.notes[0].r,ld.notes[0].tuplet],[3,2,undefined]);
// The hit that lights is the hit that sounds.
for(const dir of [0,1]){
  ld.dir=dir;ld.length=8;ld.notes=[S.cell(2,36,{tuplet:S.group(5,4)})];
  S.events(le,0,2).forEach((e,k)=>{
    const {s,f}=S.place(ld,e.at+.01,8),j=Math.floor((s-2+f)*5/4);
    assert.equal(j,dir?4-k:k);
  });
}
console.log('Split, join, lean and lit hit passed');
