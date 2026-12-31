'use strict';
const $=id=>document.getElementById(id);
const {clamp,rates,voices,modes}=Step;
const colors=['#ff826d','#ffc263','#69e3ce','#75baff','#b298ff','#ed8ac1'];
const heads=['#69e3ce','#ffac67','#bb9aff','#f981a6'];
const directions=['Forward','Reverse','Forward ↔','Reverse ↔'],arrows=['→','←','⇄','⇆'];
const edit={draw:'Draw',vel:'Velocity',time:'Offset',gate:'Length',r:'Repeat',p:'Pitch',pr:'Chance',tuplet:'Tuplet'};
const pitch=n=>['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][n%12]+(Math.floor(n/12)-1);
const signed=v=>v>0?'+'+v:String(v);
const storage='modSequencer.v1';
let p=Step.project(true),tab=0,focus=0,mode='draw',chosen=null,gesture,historyBack=[],historyNext=[];
let flash,warning='',lastBeat='',meterCache=[];
const player=createPlayer(say);
try{const old=localStorage.getItem(storage)||localStorage.getItem('modSeek.v1')||localStorage.getItem('modStep.v1');if(old)p=Step.validate(JSON.parse(old))}catch{warning='Could not open local save'}
const roll=()=>p.rolls[tab-1];
const lanes=()=>tab?roll().heads:p.drums;
const lane=()=>lanes()[focus];
const label=i=>tab?'ABCD'[i]:voices[i];
const tint=i=>(tab?heads:colors)[i];
const length=()=>tab?roll().length:Math.max(...p.drums.map(l=>l.length));
function say(t){$('msg').textContent=t;clearTimeout(flash);flash=setTimeout(()=>{$('msg').textContent=warning||'Space to play · ⌘Z to undo'},4800)}
function remember(){
  const s=JSON.stringify(p);
  if(historyBack.at(-1)!==s)historyBack.push(s);
  if(historyBack.length>80)historyBack.shift();historyNext=[];buttons();
}
function buttons(){$('undo').disabled=!historyBack.length;$('redo').disabled=!historyNext.length}
function save(){try{localStorage.setItem(storage,JSON.stringify(p))}catch{warning='Local save unavailable. Use Project → Save file.';say(warning)}}
function load(next){
  player.stop();p=next;tab=focus=0;chosen=gesture=null;save();paint();
}
function travel(from,to){
  if(!from.length)return;
  to.push(JSON.stringify(p));const prev=JSON.parse(from.pop());
  const t=tab,f=focus;load(prev);if(t<=p.rolls.length){tab=t;focus=f;paint()}
}
$('undo').onclick=()=>travel(historyBack,historyNext);$('redo').onclick=()=>travel(historyNext,historyBack);
const btn=(name,fn,title='',cls='')=>{
  const b=document.createElement('button');b.textContent=name;b.onclick=fn;b.className=cls;
  if(title){b.title=title;b.setAttribute('aria-label',title)}return b;
};
function select(values,value,fn,name){
  const el=document.createElement('select');el.setAttribute('aria-label',name);el.title=name;
  for(const [v,t] of Object.entries(values))el.add(new Option(t,v));
  el.value=value;el.onchange=()=>fn(el.value);return el;
}
const options=arr=>Object.fromEntries(arr.map(v=>[v,v]));
function number(v,min,max,fn,name,type='number'){
  const el=document.createElement('input');Object.assign(el,{type,min,max,value:v});el.setAttribute('aria-label',name);
  el.onchange=()=>{const x=clamp(Math.round(+el.value),min,max);el.value=x;fn(x)};return el;
}
function field(name,control){const el=document.createElement('label');el.append(name,control);return el}
function box(cls,txt=''){const el=document.createElement('div');el.className=cls;el.textContent=txt;return el}
function setTab(i){tab=i;focus=0;chosen=null;$('board').scrollLeft=0;paint()}
function change(l,k,v){
  if(l[k]===v)return;
  if(k==='length'&&l.notes?.some(c=>c.tuplet&&c.s<v&&c.s+c.tuplet.span>v)){
    say('That length cuts a tuplet. Shorten the group first.');paint();return;
  }
  remember();l[k]=v;
  if(k==='solo'&&v)l.on=true;
  if(k==='on'&&!v)l.solo=false;
  if(k==='key')l.notes.forEach(c=>c.n=v);
  if(k==='length'||k==='base')chosen=null;
  save();paint();
}
function tabs(){
  const el=$('tabs');el.replaceChildren();
  ['Drums',...p.rolls.map((_,i)=>'Piano roll '+(i+1))].forEach((t,i)=>el.append(btn(t,()=>setTab(i),'',i===tab?'active':'')));
  if(p.rolls.length<4){const plus=btn('+',null,'Add piano roll');plus.id='add';plus.onclick=()=>{remember();p.rolls.push(Step.roll());save();setTab(p.rolls.length)};el.append(plus)}
  if(window.openSinth){
    const b=btn('modSinth ↗︎',window.openSinth);b.id='instrument';el.append(b);
  }
}
function scrollRange(){
  const board=$('board'),slider=$('slide');
  slider.max=Math.max(0,board.scrollWidth-board.clientWidth);
  slider.hidden=+slider.max<2;slider.value=board.scrollLeft;
}
$('slide').oninput=e=>$('board').scrollLeft=+e.target.value;
$('board').onscroll=scrollRange;
window.addEventListener('resize',scrollRange);
function tools(){
  $('modes').replaceChildren(...Object.keys(edit).map(k=>btn(edit[k],()=>{mode=k;tools();grid();inspect()},'',k===mode?'active':'')));
  for(const b of $('modes').children)b.setAttribute('aria-pressed',b.classList.contains('active'));
  const el=$('tools');el.replaceChildren();
  if(Step.tracks(p).some(t=>t.l.solo))el.append(btn('Clear solos',()=>{
    remember();Step.tracks(p).forEach(t=>t.l.solo=false);save();paint();
  },'Clear solos','clearSolo'));
  if(tab){
    const r=roll();
    el.append(btn('−8va',()=>change(r,'base',Math.max(0,r.base-12)),'Octave down'),
      btn('+8va',()=>change(r,'base',Math.min(115,r.base+12)),'Octave up'),
      field('Steps',number(r.length,1,64,v=>change(r,'length',v),'Roll length')));
  }
  el.append(btn(tab?'Clear roll':'Clear lane',()=>{
    remember();(tab?roll():lane()).notes=[];chosen=null;save();paint();say('Cleared. Undo restores the notes.');
  }));
}
function power(l,i){
  const b=btn('',()=>change(l,'on',!l.on),(l.on?'Mute ':'Enable ')+label(i),'power'+(l.on?' on':''));
  b.setAttribute('aria-pressed',l.on);return b;
}
function solo(l,i){
  const b=btn('S',()=>change(l,'solo',!l.solo),'Solo '+label(i),'solo');
  b.setAttribute('aria-pressed',l.solo);return b;
}
function swing(l,i){return number(l.swing,0,100,v=>change(l,'swing',v),label(i)+' swing percent')}
function rate(l,i){return select(options(Object.keys(rates)),l.rate,v=>change(l,'rate',v),label(i)+' rate')}
function choose(i){focus=i;if(!tab)chosen=null;grid();detail();inspect()}
function laneTitle(l,i){
  const e=box('lane sticky'+(i===focus?' chosen':''));
  e.style.setProperty('--c',tint(i));
  const dir=select(arrows,l.dir,v=>change(l,'dir',+v),label(i)+' direction');
  dir.title=directions[l.dir];dir.className='direction';
  const steps=number(l.length,1,64,v=>change(l,'length',v),label(i)+' steps');
  e.append(power(l,i),solo(l,i),btn(label(i),()=>choose(i),'Edit '+label(i),'label'),
    steps,rate(l,i),dir,swing(l,i));
  return e;
}
let pads=[],bars=[],past=[];
function grid(){
  const x=$('board').scrollLeft,y=$('board').scrollTop;
  const el=box('matrix'+(tab?' piano':'')),len=length();
  pads=[];bars=[];past=[];lastBeat='';el.style.setProperty('--len',len);
  const cap=box('sticky cap',tab?'Note':'');
  if(!tab)for(const name of ['Lane','Steps','Rate','Dir','Swing %'])cap.append(box('col',name));
  el.append(cap);
  const soloed=Step.tracks(p).some(t=>t.l.solo);
  for(let s=0;s<len;s++){
    const e=box('tick'+(s%4===0?' beat':''),s+1);el.append(e);
    if(tab){const h=box('headbar');bars.push(h);
      for(let i=0;i<4;i++)h.append(document.createElement('i'));e.append(h)}
  }
  for(let i=0;i<(tab?13:6);i++){
    const l=tab?roll():p.drums[i],n=tab?l.base+12-i:l.key,dark=[1,3,6,8,10].includes(n%12);
    if(tab)el.append(btn(pitch(n),()=>player.preview(-1,n),'Preview '+pitch(n),'sticky key'+(dark?' dark':'')));
    else el.append(laneTitle(l,i));
    pads[i]=[];
    for(let s=0;s<len;s++){
      const head=Step.owner(l.notes,n,s);
      const c=head||l.notes.find(c=>c.s===s&&c.n===n);
      const b=btn('',null,'','pad');pads[i].push(b);b.style.setProperty('--c',tint(tab?focus:i));
      if(s>=l.length){b.classList.add('rest');b.disabled=true;el.append(b);continue}
      b.classList.toggle('group',Math.floor(s/4)%2===0);
      b.classList.toggle('dark',!!tab&&dark);b.classList.toggle('off',!tab&&(!l.on||soloed&&!l.solo));
      b.info={l,i,s,n,c};drawPad(b);
      b.onpointerdown=e=>press(e,b);b.onpointermove=e=>move(e,b);
      b.onpointerup=b.onpointercancel=b.onlostpointercapture=e=>lift(e,b);
      b.onclick=e=>{if(!e.detail){press(null,b);lift(null,b)}};
      el.append(b);
    }
  }
  $('board').replaceChildren(el);$('board').scrollLeft=x;$('board').scrollTop=y;scrollRange();
}
function format(c,full=false){
  const k=mode==='draw'||mode==='tuplet'?'vel':mode,v=c[k];
  if(k==='time'){
    const ms=Math.round(v/100*rates[lane().rate]*60000/p.bpm*10)/10;
    return signed(v)+'%'+(full?' · '+signed(ms)+' ms':'');
  }
  if(k==='p')return signed(v)+(full?' st':'');
  if(k==='r')return '×'+v;
  return v+(['pr','gate'].includes(k)?'%':'');
}
function drawPad(b){
  const {i,n,s,c}=b.info, name=(tab?pitch(n):label(i))+' · Step '+(s+1);
  b.classList.toggle('hit',!!c);b.classList.toggle('selected',!!c&&chosen===c);
  b.setAttribute('aria-label',name+(c?' · '+(mode==='draw'?'Velocity':edit[mode])+' '+format(c):' · empty'));
  b.replaceChildren();
  if(!c)return;
  const k=mode==='draw'||mode==='tuplet'?'vel':mode,[a,z]=modes[k];
  const bipolar=k==='p'||k==='time';
  const frac=bipolar?c[k]/z:(k==='r'?c[k]/z:(c[k]-a)/(z-a));
  b.classList.toggle('bipolar',bipolar);
  b.style.setProperty('--fill',Math.abs(frac)*(bipolar?50:100)+'%');
  b.style.setProperty('--zero',bipolar?(frac<0?50+frac*50:50)+'%':'0%');
  if(c.tuplet){
    const g=c.tuplet,part=s-c.s;
    b.classList.add('groupNote');b.classList.toggle('tail',part>0);
    b.setAttribute('aria-label',name+' · '+g.hits.length+' hits over '+g.span+' steps');
    const text=document.createElement('b');
    if(mode==='tuplet'||mode==='draw')text.textContent=part?'':g.hits.length+':'+g.span;
    else text.textContent=part?'':format(c);
    b.append(text);
    g.hits.forEach((h,j)=>{
      const x=j*g.span/g.hits.length;
      if(Math.floor(x)!==part)return;
      const marker=box('strike'+(h.on?'':' silent'));marker.style.left=(3+92*(x-part))+'%';b.append(marker);
    });
    return;
  }
  const v=document.createElement('b');v.textContent=(mode==='draw'||mode==='tuplet')?(c.r>1?'×'+c.r:c.pr<100?c.pr+'%':''):format(c);b.append(v);
  const stripes=document.createElement('em');for(let j=0;j<c.r;j++)stripes.append(document.createElement('i'));b.append(stripes);
}
function press(e,b){
  if(gesture||(e&&e.button!==0))return;
  if(e){e.preventDefault();b.setPointerCapture(e.pointerId)}
  const m=b.info;
  if(!tab)focus=m.i;
  const add=!m.c;
  if(add){
    remember();m.c=Step.cell(m.s,m.n);m.l.notes.push(m.c);
    if(!player.playing&&lane().out==='local')player.preview(tab?-1:m.i,m.n+lane().shift);
  }
  if(chosen!==m.c)$('board').querySelector('.selected')?.classList.remove('selected');
  chosen=m.c;
  const k=mode==='draw'||mode==='tuplet'?'vel':mode;
  gesture={b,add,k,start:chosen[k],y:e?.clientY,id:e?.pointerId,moved:false};
  drawPad(b);inspect();
}
function move(e,b){
  const g=gesture;if(!g||g.b!==b||e.pointerId!==g.id)return;
  if(mode==='tuplet')return;
  const delta=g.y-e.clientY;if(!g.moved&&Math.abs(delta)<4)return;
  if(!g.add&&!g.moved)remember();g.moved=true;
  const [lo,hi]=modes[g.k],px={p:4,r:12,gate:.4,time:1.5,vel:1,pr:1}[g.k];
  chosen[g.k]=clamp(g.start+Math.round(delta/px),lo,hi);
  drawPad(b);inspect();
}
function lift(e,b){
  const g=gesture;if(!g||g.b!==b||e?.pointerId!==g.id)return;
  if(e&&e.type!=='pointerup'){
    if(g.add||g.moved){
      if(g.add)b.info.l.notes.splice(b.info.l.notes.indexOf(chosen),1);
      else chosen[g.k]=g.start;
    }
    chosen=null;
  }
  else if(!g.add&&!g.moved&&mode==='draw'&&(!e||e.type==='pointerup')){
    if(chosen.tuplet) {mode='tuplet';tools()}
    else {remember();const l=b.info.l;l.notes.splice(l.notes.indexOf(chosen),1);chosen=null;}
  }
  gesture=null;save();grid();detail();inspect();
}
let hitIndex=0,editCell=null;
const choices=[[3,2],[3,4],[3,8],[5,4],[5,8],[6,4],[7,4],[7,8],[9,8],[2,3],[4,3],[4,5],[5,6]];
function tupleEditor(c){
  const root=$('tuple');root.replaceChildren();root.hidden=mode!=='tuplet';
  if(root.hidden||!c)return;
  if(c!==editCell){hitIndex=0;editCell=c}
  const track=tab?roll():lane(),g=c.tuplet;
  const picks=box('ratios'),custom=box('custom'),msg=box('tupleMsg');
  msg.setAttribute('role','status');
  const count=number(g?.hits.length||3,2,9,()=>{},'Tuplet hits');
  const span=number(g?.span||2,1,64,()=>{},'Tuplet steps');
  function apply(n,width){
    if(!Number.isInteger(n)||!Number.isInteger(width)||n<2||n>9||width<1||width>64){
      msg.textContent='Use 2–9 hits over 1–64 steps.';return;
    }
    if(c.s+width>track.length){msg.textContent='Only '+(track.length-c.s)+' steps remain. Start earlier or extend the pattern.';return}
    if(Step.clash(track.notes,c,width)){msg.textContent='This overlaps another tuplet on this row. Choose a shorter span.';return}
    if(g?.hits.length===n&&g.span===width)return;
    remember();c.tuplet=Step.group(n,width,g);hitIndex=Math.min(hitIndex,n-1);save();grid();inspect();
  }
  for(const [n,w] of choices){
    const b=btn(n+':'+w,()=>apply(n,w),n+' hits over '+w+' steps');
    b.setAttribute('aria-pressed',g?.span===w&&g.hits.length===n);picks.append(b);
  }
  custom.append(field('Hits',count),field('Steps',span),btn('Apply',()=>apply(+count.value,+span.value)));
  if(g)custom.append(btn('Remove tuplet',()=>{remember();delete c.tuplet;hitIndex=0;save();grid();inspect()}));
  root.append(picks,custom,msg);
  if(!g){msg.textContent='Choose a ratio. 3:2 spaces three hits evenly across two steps.';return}
  const switches=box('members'),hit=g.hits[hitIndex],ctrl=box('hitCtrl');
  const repaint=()=>{save();grid();inspect()};
  function set(key,value){
    if(hit[key]===value)return;
    remember();hit[key]=value;repaint();
  }
  const covered=track.notes.filter(n=>n.n===c.n&&n.s>c.s&&n.s<c.s+g.span).length;
  const spacing=60000/p.bpm*rates[lane().rate]*g.span/g.hits.length;
  msg.textContent=g.hits.length+' hits over '+g.span+' steps · '+Math.round(spacing*10)/10+' ms apart before swing'+
    (covered?' · '+covered+' underlying note'+(covered===1?'':'s')+' will return on removal.':'');
  g.hits.forEach((h,j)=>{
    const slot=box('member');
    const chooseHit=btn(String(j+1),()=>{
      hitIndex=j;tupleEditor(c);
      if(!player.playing&&h.on&&lane().out==='local')player.preview(tab?-1:focus,c.n+c.p+h.p+lane().shift);
    },'Edit hit '+(j+1),'memberNote');
    chooseHit.setAttribute('aria-pressed',j===hitIndex);
    const info=document.createElement('small');
    const key=c.n+c.p+h.p+lane().shift;
    info.textContent=h.on?(tab?(key>=0&&key<=127?pitch(key):'Out'):signed(h.p)+' st'):'Rest';
    chooseHit.append(info);
    const toggle=btn(h.on?'On':'Rest',()=>{hitIndex=j;remember();h.on=!h.on;repaint()},(h.on?'Rest hit ':'Sound hit ')+(j+1),'switchHit');
    toggle.setAttribute('aria-pressed',h.on);
    slot.append(chooseHit,toggle);switches.append(slot);
  });
  ctrl.append(box('hitTitle','Hit '+(hitIndex+1)),
    field('Pitch ±',number(hit.p,-24,24,x=>set('p',x),'Hit pitch')),
    field('Velocity',number(hit.vel??c.vel,1,127,x=>set('vel',x),'Hit velocity')),
    field('Repeat',number(hit.r??c.r,1,9,x=>set('r',x),'Hit repeat')),
    field('Chance %',number(hit.pr,0,100,x=>set('pr',x),'Hit chance')),
    btn('Reset hit',()=>{remember();g.hits[hitIndex]=Step.group(2,1).hits[0];repaint()}));
  root.append(switches,ctrl);
}

function inspect(){
  const el=$('inspect');el.replaceChildren();el.style.setProperty('--c',tint(focus));
  const k=mode==='draw'||mode==='tuplet'?'vel':mode;
  $('tuple').style.setProperty('--c',tint(focus));
  tupleEditor(chosen);
  if(mode==='tuplet'){
    el.textContent=chosen?(tab?pitch(chosen.n):label(focus))+' · Step '+(chosen.s+1)+'  /  Tuplet':
      'Tap a note or an empty step, then choose how many hits fit across the steps.';
    return;
  }
  if(!chosen){
    el.textContent=mode==='draw'?'Tap a step to add or remove it. Drag up or down for velocity.':'Drag a note up or down to edit '+edit[k].toLowerCase()+'. Tap for the slider.';
    if(k==='time')el.textContent+=' Negative is early. Positive is late.';
    return;
  }
  const c=chosen,[a,z,def]=modes[k],title=document.createElement('strong'),out=document.createElement('output');
  title.textContent=(tab?pitch(c.n):label(focus))+'  /  '+(c.s+1);
  const range=number(c[k],a,z,()=>{},edit[k],'range');
  let dirty=false;
  range.oninput=()=>{if(!dirty)remember();dirty=true;c[k]=+range.value;out.textContent=format(c,true);grid();save()};
  range.onchange=()=>dirty=false;out.textContent=format(c,true);
  el.append(title,edit[k],range,out,btn('Reset',()=>change(c,k,def)));
}
function detail(){
  const el=$('detail');el.replaceChildren();meterCache=[];
  function controls(l,i,wrap){
    const set=k=>v=>change(l,k,v);
    if(tab)wrap.append(field('Rate',rate(l,i)),
      field('Direction',select(directions,l.dir,v=>set('dir')(+v),label(i)+' direction')),
      field('Swing %',swing(l,i)));
    else wrap.append(field('Note',number(l.key,0,127,set('key'),'MIDI note')));
    wrap.append(field('Transpose',number(l.shift,-24,24,set('shift'),'Transpose '+label(i))),
      field('Output',select({local:tab?'Pluck':'Kit',sinth:'modSinth',midi:'MIDI'},l.out,set('out'),'Output '+label(i))),
      field('Ch',number(l.ch,1,16,set('ch'),'Channel '+label(i))),
      field('Level',number(l.level,0,100,set('level'),'Level '+label(i),'range')));
  }
  if(tab){
    lanes().forEach((l,i)=>{
      const row=box('row'+(i===focus?' chosen':'')),wrap=box('controls');
      row.style.setProperty('--c',tint(i));controls(l,i,wrap);
      const m=box('meter','·');meterCache.push(m);
      row.append(power(l,i),solo(l,i),btn(label(i),()=>choose(i),'Select playhead '+label(i),'label'),wrap,m);el.append(row);
    });
  }else{
    const wrap=box('settings'),h=document.createElement('h2');wrap.style.setProperty('--c',tint(focus));
    h.textContent=label(focus);wrap.append(h);controls(lane(),focus,wrap);el.append(wrap);
  }
  lastBeat='';linkStatus();
}
function paint(){$('bpm').value=p.bpm;tabs();tools();grid();inspect();detail();buttons()}
function transport(){
  if(player.playing)player.stop();
  else player.play(p).catch(()=>{player.stop();say('Audio could not start. Tap Play to retry.')});
}
$('go').onclick=transport;$('reset').onclick=()=>{if(player.playing)player.play(p);else player.stop()};
$('bpm').onchange=e=>{change(p,'bpm',clamp(Math.round(+e.target.value),40,240));e.target.value=p.bpm};
function linkStatus(){
  const out=Step.tracks(p).filter(t=>t.l.on).map(t=>t.l.out);
  const s=out.includes('sinth'),m=out.includes('midi');
  $('links').textContent=[s||player.connected?'modMux '+(player.connected?'connected':'· enable in modSinth'):'',
    m||player.midiPort?'MIDI '+(player.midiPort?.name||'· select a port in Routing'):''].filter(Boolean).join('   /   ');
}
function frame(){
  const run=player.playing,b=Math.max(0,player.beat());
  const cursor=lanes().map(l=>!run||!l.on?-1:Step.cursor(l,b,tab?roll().length:l.length));
  const id=run+':'+Math.floor(b*4)+'/'+cursor.join();
  if(lastBeat!==id){
    lastBeat=id;$('go').textContent=run?'■':'▶';$('go').classList.toggle('playing',run);
    $('go').setAttribute('aria-label',run?'Stop':'Play');
    $('position').textContent=String(1+Math.floor(b/4)).padStart(2,'0')+'.'+(1+Math.floor(b)%4)+'.'+(1+Math.floor(b*4)%4);
    if(tab){
      cursor.forEach((s,i)=>{
        if(past[i]===s)return;
        if(bars[past[i]])bars[past[i]].children[i].style.background='';
        if(bars[s])bars[s].children[i].style.background=heads[i];
        meterCache[i].textContent=s<0?'·':s+1;
      });
    }else pads.forEach((row,i)=>{
      if(past[i]===cursor[i])return;
      row[past[i]]?.classList.remove('now');row[cursor[i]]?.classList.add('now');
    });
    past=cursor;
  }
  requestAnimationFrame(frame);
}
const dialog=$('dialog'),content=$('content');
$('close').onclick=()=>dialog.close();
function show(html){content.innerHTML=html;dialog.showModal()}
function download(data,name,type){
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function openProject(data){
  const own=['modStep1','modSeek1','modSequencer1'].includes(data?.format);
  const next=Step.validate(own?data:Step.fromRiff(data));
  remember();load(next);dialog.close();
  say(own?'Project opened':'Imported up to six kit rows plus any bass and melody. Sounds and effects stay in modRiff.');
}
$('project').onclick=()=>{
  show(`<h2>Project</h2><p>Edits save on this device. Save a file to move a project between devices.</p>
  <div class="line"><button id="save">Save file</button><button id="open">Open file</button>
  <button id="new">New</button><button id="exercise">Drum exercise</button></div>
  <h3>Export MIDI</h3><p>Each active lane and playhead gets its own track. Chance is rendered for this pass.</p>
  <div class="line"><select id="bars" aria-label="Export length"><option value="1">1 bar</option><option value="4" selected>4 bars</option><option value="8">8 bars</option><option value="16">16 bars</option></select><button id="bounce">Export .mid</button></div>
  <h3>Import from modRiff</h3><p>Read the last local groove from the same site or open a grid JSON file. Imports the first six main kit rows by position and any bass and melody grids, up to 64 steps. Reads drum tuplets and split notes. Custom kits, ornaments, swing and effects stay in modRiff.</p>
  <button id="riff">Load local groove</button><p id="err" role="status"></p>`);
  $('save').onclick=()=>download(JSON.stringify(p),'modSequencer.json','application/json');
  $('open').onclick=()=>$('file').click();
  $('bounce').onclick=()=>download(Step.midi(p,4*+$('bars').value,player.seed),'modSequencer.mid','audio/midi');
  $('new').onclick=()=>openProject(Step.project());$('exercise').onclick=()=>openProject(Step.project(true));
  $('riff').onclick=()=>{
    try{
      const data=JSON.parse(localStorage.getItem('modo-seq-autosave'));
      if(!data)throw Error('No local groove. Use the same browser and site as modRiff, or open a file.');
      openProject(data);
    }catch(e){$('err').textContent=e.message}
  };
};
$('file').onchange=async e=>{
  const file=e.target.files[0];if(!file)return;e.target.value='';
  try{if(file.size>8e6)throw Error('Project is too large');openProject(JSON.parse(await file.text()))}
  catch(err){if($('err'))$('err').textContent='Could not open project. '+err.message}
};
$('routes').onclick=()=>{
  show(`<h2>Routing</h2><p>Set Output on a drum lane or playhead. All patterns run together. Turn off the lanes you don't want.</p>
    <h3>modMux · modSinth</h3><p id="muxStatus"></p>
    <div class="line" id="synth"></div>
    <h3>External MIDI</h3><p>Choose a port, then set the lane to MIDI and choose its channel. On Mac, enable the IAC Driver in Audio MIDI Setup and listen to that bus in Live. Use a dedicated bus.</p>
    <div class="line"><button id="connect">Connect MIDI</button><select id="ports" aria-label="MIDI output"><option value="">No port</option></select></div>
    <p id="midiStatus"></p><div class="line"><button id="internal">All internal</button><button id="external">All MIDI</button><button id="panic">Stop notes</button></div>`);
  if(window.openSinth){
    $('synth').append(btn('Open modSinth',()=>{dialog.close();window.openSinth()}));
  }else if(location.protocol!=='file:'){
    const a=document.createElement('a');a.href='../modsinth/';a.target='_blank';a.rel='noopener';a.textContent='Open modSinth';$('synth').append(a);
  }
  muxStatus();
  function ports(list,id){
    if(!$('ports'))return;
    $('ports').replaceChildren(new Option('No port',''),...list.map(o=>new Option(o.name,o.id)));
    $('ports').value=id||'';$('midiStatus').textContent=list.length?'Select a port. Changing ports stops playback.':'No MIDI outputs found.';
    linkStatus();
  }
  const connect=async()=>{try{await player.midi(ports)}catch(e){if($('midiStatus'))$('midiStatus').textContent=e.message}};
  if(player.midiPort)connect();
  $('connect').onclick=connect;
  $('ports').onchange=e=>{player.select(e.target.value);linkStatus()};
  function route(out){player.stop();remember();Step.tracks(p).forEach(({l})=>l.out=out);save();detail();dialog.close()}
  $('internal').onclick=()=>route('local');$('external').onclick=()=>route('midi');$('panic').onclick=()=>player.stop();
};
function muxStatus(){
  if($('muxStatus'))$('muxStatus').textContent=!window.openSinth && location.protocol==='file:'?'Direct tab routing needs both apps served from the same site. This portable copy can use external MIDI.':
    player.connected?'Connected. Notes play on the focused synth.':'Open modSinth and tap modMux to receive notes on the focused synth.';
}
document.addEventListener('keydown',e=>{
  if(dialog.open||gesture||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
  if(e.code==='Space'){e.preventDefault();if(!e.repeat)transport()}
  if((e.metaKey||e.ctrlKey)&&e.code==='KeyZ'){e.preventDefault();$(e.shiftKey?'redo':'undo').click()}
});
setInterval(()=>{linkStatus();muxStatus()},800);
paint();say(warning||'Space to play · ⌘Z to undo');frame();
