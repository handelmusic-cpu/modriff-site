// Beat-domain engine. Live playback and MIDI bounce use the same half-open windows.
(function (root) {
  'use strict';
  const clamp = (x, min, max) => Math.max(min, Math.min(max, x));
  const rates = {'1/2':2,'1/4':1,'1/4T':2/3,'1/8':.5,'1/8T':1/3,'1/16':.25,'1/16T':1/6,'1/32':.125,'1/64':.0625};
  const voices = ['Kick','Snare','Closed hat','Open hat','Perc','Conga'];
  const roots = [36,38,42,46,56,64];
  const modes = {vel:[1,127,100],r:[1,9,1],p:[-24,24,0],time:[-49,49,0],pr:[0,100,100],gate:[5,400,78]};
  // mõdRïff's rule for a run: the first hit is the played one, the rest lean back to 75%.
  const TAIL = .75;
  const cell = (s,n,v={}) => ({s,n,vel:100,r:1,p:0,time:0,pr:100,gate:78,...v});
  const lane = (i,spec={}) => ({dir:0,rate:'1/16',length:16,shift:0,ch:i+1,out:'local',on:true,level:85,swing:0,solo:false,...spec});
  const roll = (base=60,length=16,notes=[]) => ({
    base, length, notes, heads:[0,1,2,3].map(i=>lane(i,{dir:i,length,rate:['1/16','1/8','1/8T','1/4'][i],shift:[0,12,-12,7][i],on:i===0}))
  });
  function project(demo=false) {
    const drums = voices.map((_,i)=>lane(i,{key:roots[i],ch:10,notes:[]}));
    // Rhythm exercise with two different clocks.
    if (demo) {
      drums[0].rate='1/8'; drums[0].length=8;
      [[0,3,4,6],[4,12,15],[0,2,3,4,6,8,10,11,12,14,15],[7,13],[2,10,14],[5,11]]
        .forEach((steps,i)=>steps.forEach(s=>drums[i].notes.push(cell(s,roots[i],{
          vel:[116,106,s%4===0?90:56,68,61,83][i],r:i===2&&s===15?3:1,
          pr:i===1&&s===15?35:i===4?70:100,time:i===1?6:0
        }))));
    }
    return {format:'modSequencer1',bpm:110,drums,rolls:[roll()]};
  }
  function index(n,len,dir) {
    if (len===1) return 0;
    const period=2*(len-1);
    const x=dir<2?n%len:len-1-Math.abs(n%period-(len-1));
    return dir%2 ? len-1-x : x;
  }
  function tracks(p) {
    const list=p.drums.map((l,i)=>({l,i,notes:l.notes,d:i,size:l.length}));
    for(const r of p.rolls) r.heads.forEach(l=>list.push({l,i:list.length,notes:r.notes,d:-1,size:r.length}));
    return list;
  }
  // A single probability decision for the whole ratchet, even across audio buffers.
  function draw(seed,i,n,key) {
    let x=seed ^ Math.imul(i+1,0x9e3779b1) ^ Math.imul(n+1,0x45d9f3b) ^ Math.imul(key+1,0x27d4eb2d);
    x=Math.imul(x^(x>>>16),0x7feb352d); x=Math.imul(x^(x>>>15),0x846ca68b);
    return ((x^(x>>>16))>>>0)/4294967296;
  }
  // Swing follows playback order in every direction. Each two-step pair
  // keeps its total duration. The cursor and repeats follow the same clock.
  function cursor(l,beat,size) {
    const t=beat/rates[l.rate],pair=2*Math.floor(t/2);
    return index(pair+(t-pair>=1+l.swing/200?1:0),size,l.dir);
  }
  // The same, with how far through the step it is, for lighting one hit of a tuplet.
  function place(l,beat,size) {
    const t=beat/rates[l.rate],pair=2*Math.floor(t/2),x=t-pair,b=1+l.swing/200,odd=x>=b;
    const n=pair+odd,s=index(n,size,l.dir),f=odd?(x-b)/(2-b):x/b;
    const back=l.dir<2?l.dir===1:size>1&&index(n+1,size,l.dir)<s;
    return {s,f:back?1-f:f};
  }
  function group(count,span,prior) {
    return {span,hits:Array.from({length:count},(_,j)=>prior?.hits[j]||
      {on:true,p:prior?.hits[0].p||0,vel:null,pr:prior?.hits[0].pr??100,r:null})};
  }
  // How hard hit j of a tuplet is: its own velocity, or the note's with mõdRïff's lean.
  const hitVel = (c,j) => c.tuplet.hits[j].vel??(j?Math.max(1,Math.round(c.vel*TAIL)):c.vel);
  // Pitch, chance and repeat belong to a tuplet's hits. Moves what the note itself still says onto them.
  function fold(c){
    if(!c.tuplet)return c;
    for(const h of c.tuplet.hits){
      h.p=clamp(h.p+c.p,-24,24);h.pr=Math.round(h.pr*c.pr/100);
      if(h.r===null&&c.r>1)h.r=c.r;
    }
    c.p=0;c.pr=100;c.r=1;return c;
  }
  // A note becomes a tuplet: hit 1 keeps its repeat, the others are single.
  function split(c,count,span){
    if(c.tuplet){c.tuplet=group(count,span,c.tuplet);return c}
    c.tuplet=group(count,span);
    if(c.r>1){c.tuplet.hits.forEach((h,j)=>h.r=j?1:c.r);c.r=1}
    return fold(c);
  }
  // Back to a plain note, which keeps what hit 1 had.
  function join(c){
    const h=c.tuplet.hits[0];
    Object.assign(c,{vel:h.vel??c.vel,p:h.p,pr:h.pr,r:h.r??1});delete c.tuplet;return c;
  }
  function owner(notes,key,s){
    return notes.find(c=>c.n===key&&c.tuplet&&s>=c.s&&s<c.s+c.tuplet.span);
  }
  function clash(notes,c,span){
    return notes.some(b=>b!==c && b.n===c.n && b.tuplet &&
      b.s<c.s+span && c.s<b.s+b.tuplet.span);
  }
  function events(p,from,to,seed=0) {
    const hits=[],all=tracks(p),solo=all.some(t=>t.l.solo);
    for (const {l,i,notes,d,size} of all) {
      if ((solo && !l.solo) || !l.on || !l.level || !notes.length) continue;
      const dt=rates[l.rate],clock=n=>n+Math.abs(n%2)*l.swing/200;
      // Compile one head per covered row and step. Covered notes stay in the
      // project and reappear on removal. Other pitches remain polyphonic.
      const byStep=Array.from({length:size},()=>[]),occupied=new Set();
      for(const c of notes)if(c.tuplet&&c.s<size){
        for(let j=c.s;j<Math.min(size,c.s+c.tuplet.span);j++){
          occupied.add(128*j+c.n);byStep[j].push(c);
        }
      }
      for(const c of notes)if(!c.tuplet&&c.s<size&&!occupied.has(128*c.s+c.n))byStep[c.s].push(c);
      for(let n=Math.max(0,Math.floor(from/dt)-2);n<=Math.floor(to/dt)+1;n++) {
        const s=index(n,size,l.dir);
        const back=l.dir<2?l.dir===1:size>1&&index(n+1,size,l.dir)<s;
        for(const c of byStep[s]) {
          const g=c.tuplet,span=g?.span||1,count=g?.hits.length||1;
          // Own attacks by their unswung subdivision. A reverse traversal
          // enters at the right edge and reads the member notes backwards.
          const column=back?c.s+span-1-s:s-c.s,origin=n-column;
          if(draw(seed,i,origin,c.n)*100>=c.pr)continue;
          const start=clock(origin),width=clock(origin+span)-start;
          const base=Math.max(0,start+c.time/100);
          for(let j=0;j<count;j++){
            const member=back?count-1-j:j,h=g?.hits[member];
            if(h&&(!h.on||draw(seed^((member+1)*7349),i,origin,c.n)*100>=h.pr))continue;
            const key=c.n+l.shift+c.p+(h?.p||0),r=h?.r??c.r;
            if(key<0||key>127)continue;
            const interval=width/count/r;
            const gate=dt*interval*(count*r===1?c.gate:Math.min(95,c.gate))/100;
            for(let k=0;k<r;k++){
              if(Math.floor(span*(j*r+k)/(count*r))!==column)continue;
              const off=(j+k/r)/count;
              const at=dt*((origin>=0?base:start+c.time/100)+off*width);
              const vel=(g?hitVel(c,member):c.vel)*(k?TAIL:1);
              if(at>=from&&at<to)hits.push({at,gate,key,d,i,l,noteLength:c.gate,
                v:clamp(Math.round(vel*l.level/100),1,127)});
            }
          }
        }
      }
    }
    return hits.sort((a,b)=>a.at-b.at);
  }
  function fromRiff(data) {
    const p=project(), r=data.rhythm||data.savedRhythm||data.sqState||(data.grid&&data);
    const pitched=[data.bass||data.savedBass||data.blState,data.melody||data.savedMelody||data.mlState];
    if(!r?.grid && !pitched.some(x=>x?.grid)) throw Error('No modRiff grid found');
    const num=(x,a,b,f)=>Number.isFinite(x)?clamp(Math.round(x),a,b):f;
    function read(c,s,n,pitched=false) {
      const note=cell(s,n,{vel:num(c.vel,1,127,100),r:num(c.r,1,9,1),p:num(c.p,-24,24,0),time:num(c.dt*100,-49,49,0),
        pr:num(c.pr||100,1,100,100),gate:num(c.len*95,5,400,78)});
      const span=num(pitched?c.len:c.rs,1,64-s,1);
      if(note.r>1&&(span>1||Array.isArray(c.hits)||Array.isArray(c.sub))){
        note.tuplet=group(note.r,span);note.r=1;note.gate=78;
        note.tuplet.hits.forEach((h,j)=>{
          if(pitched&&Array.isArray(c.sub)){
            h.on=c.sub[j]!==null;h.p=num(c.sub[j],-24,24,0);
          }else if(!pitched&&c.hits?.[j]){
            const a=c.hits[j];h.on=a.v>0;h.p=num(a.p,-24,24,0);
            h.vel=num(a.vel,1,127,null);h.pr=num(a.pr||100,1,100,100);h.r=num(a.r,1,9,null);
          }
        });
        if(!pitched&&Array.isArray(c.hits)){note.p=0;note.pr=100}
      }
      return note;
    }
    p.bpm=num(data.bpm,40,240,110);
    p.drums.forEach((l,i)=>{
      l.length=num(r?.steps,1,64,16); l.shift=num(r?.pitches?.[i],-24,24,0);
      for(let s=0;s<l.length;s++) {
        const c=r?.grid?.[i]?.[s];
        if(c?.v>0) l.notes.push(read(c,s,l.key));
      }
    });
    p.rolls=[];
    for(const b of pitched) if(b?.grid) {
      const length=num(b.steps,1,64,16), notes=[];
      for(let s=0;s<length;s++){
        const c=b.grid[s];
        if(c?.v>0) notes.push(read(c,s,num(c.note+12*(c.oct+1),0,127,60),true));
      }
      if(notes.length) p.rolls.push(roll(clamp(notes[0].n-4,0,115),length,notes));
    }
    if(!p.rolls.length)p.rolls.push(roll());
    return p;
  }
  function validate(p) {
    const int=(x,a,b)=>Number.isInteger(x)&&x>=a&&x<=b;
    const check=ok=>{if(!ok)throw Error('Invalid modSequencer project')};
    const legacy=p.format==='modStep1';
    if(legacy||p.format==='modSeek1')p.format='modSequencer1';
    check(p.format==='modSequencer1' && int(p.bpm,40,240) && Array.isArray(p.drums) && p.drums.length===6 &&
      Array.isArray(p.rolls) && int(p.rolls.length,1,4));
    for(const r of p.rolls) check(int(r.base,0,115)&&int(r.length,1,64)&&Array.isArray(r.heads)&&r.heads.length===4);
    for(const {l,notes,d} of tracks(p)) {
      if(legacy){l.solo=false;l.swing=0}
      check(typeof l.solo==='boolean' && int(l.swing,0,100));
      check(int(l.dir,0,3)&&typeof l.rate==='string'&&Object.hasOwn(rates,l.rate)&&int(l.length,1,64)&&int(l.shift,-24,24)&&int(l.ch,1,16)
        &&['local','sinth','midi'].includes(l.out)&&typeof l.on==='boolean'&&int(l.level,0,100));
      check(Array.isArray(notes)&&notes.length<=(d<0?8192:64));
      if(d>=0)check(int(l.key,0,127));
      const seen=new Set();
      for(const c of notes) {
        check(int(c.s,0,63)&&int(c.n,0,127)&&(d<0||l.key===c.n));
        if(c.tuplet!==undefined){
          const g=c.tuplet;
          check(g&&int(g.span,1,64-c.s)&&Array.isArray(g.hits)&&int(g.hits.length,2,9));
          check(!clash(notes,c,g.span));
          for(const h of g.hits)check(h&&typeof h.on==='boolean'&&int(h.p,-24,24)&&
            (h.vel===null||int(h.vel,1,127))&&int(h.pr,0,100)&&(h.r===null||int(h.r,1,9)));
        }
        fold(c);
        const id=c.s*128+c.n;
        check(!seen.has(id)); seen.add(id);
        for(const [k,[a,b]] of Object.entries(modes))check(int(c[k],a,b));
      }
    }
    return p;
  }
  function midi(p,beats,seed) {
    const ppq=960, end=beats*ppq, tempo=Math.round(60000000/p.bpm);
    const be=(x,n)=>Array.from({length:n},(_,i)=>(x>>>(8*(n-i-1)))&255);
    function vlq(x){const a=[x&127];while((x>>>=7))a.unshift(128|(x&127));return a}
    const chunk=(id,data)=>[...id.split('').map(c=>c.charCodeAt(0)),...be(data.length,4),...data];
    const chunks=[chunk('MTrk',[0,255,81,3,...be(tempo,3),...vlq(end),255,47,0])];
    const byTrack=new Map();
    for(const h of events(p,0,beats,seed)) {
      if(!byTrack.has(h.i))byTrack.set(h.i,[]);
      byTrack.get(h.i).push(h);
    }
    for(const [i,hits] of [...byTrack].sort((a,b)=>a[0]-b[0])) {
      const list=[],last=new Map();
      for(const h of hits) {
        const start=Math.min(end-1,Math.round(h.at*ppq)),ch=h.l.ch-1;
        const prior=last.get(h.key);
        if(prior && prior.t>start)prior.t=start;
        const off={t:Math.min(end,start+Math.max(1,Math.round(h.gate*ppq))),msg:[128+ch,h.key,0]};
        list.push({t:start,msg:[144+ch,h.key,h.v]},off); last.set(h.key,off);
      }
      list.sort((a,b)=>a.t-b.t);
      const title=voices[i]||('Roll '+(1+Math.floor((i-6)/4))+' / '+('ABCD'[(i-6)%4]));
      const data=[0,255,3,title.length,...title.split('').map(c=>c.charCodeAt(0))]; let t=0;
      for(const e of list){data.push(...vlq(e.t-t),...e.msg);t=e.t}
      data.push(...vlq(end-t),255,47,0); chunks.push(chunk('MTrk',data));
    }
    return new Uint8Array(chunk('MThd',[0,1,...be(chunks.length,2),...be(ppq,2)]).concat(...chunks));
  }
  root.Step={place,hitVel,fold,split,join,group,owner,clash,rates,voices,roots,modes,clamp,cell,lane,roll,project,tracks,index,cursor,events,validate,fromRiff,midi};
})(typeof window==='undefined'?module.exports:window);
