// ═══════════════════════════════════════════════════════
// Tempo marks and rehearsal marks
// ═══════════════════════════════════════════════════════
// Both belong to the whole score, not to a staff or a note, and are printed once, above the
// top staff. tempoMarks holds {bar, beat, kind, word, bpm, show}:
//   tempo  a word, a ♩ = number (when `show`), or both. Always at the start of its bar. The
//          one in bar 0 has no bpm of its own: that is the song's tempo (#bpm-inp).
//   ramp   rit., accel. and the rest, from the beat it is written on to the next mark
//   back   'a tempo' (the last tempo mark) or 'Tempo I' (the song's)
// rehearsalMarks maps a bar to its text, '' meaning the next letter in turn.

// What each word means in beats a minute: where it starts, and the range it covers.
const TEMPO_WORDS={
  Grave:[40,20,46],Largo:[50,40,60],Lento:[56,45,66],Adagio:[66,55,76],Andante:[80,72,108],Moderato:[104,86,120],
  Allegretto:[112,98,128],Allegro:[132,112,168],Vivace:[160,138,184],Presto:[180,166,200],Prestissimo:[208,196,320],
};
const TEMPO_BACK=['a tempo','Tempo I'];
const MARK_RANK={tempo:0,back:1,ramp:2};
const clampBpm=v=>Math.max(20,Math.min(320,Math.round(v)||80));
const songBpm=()=>parseInt(document.getElementById('bpm-inp').value)||80;
const sortedMarks=()=>tempoMarks.slice().sort((a,b)=>a.bar-b.bar||a.beat-b.beat||MARK_RANK[a.kind]-MARK_RANK[b.kind]);
const tempoMarkAt=bar=>tempoMarks.find(m=>m.bar===bar&&m.kind==='tempo'&&m.beat<1e-3);
const sameBeat=(a,b)=>Math.abs(a-b)<1e-3;

// A saved or opened file may hold anything.
function cleanMarks(list){
  return (Array.isArray(list)?list:[]).filter(m=>m&&MARK_RANK[m.kind]!=null&&m.bar>=0&&m.beat>=0
      &&(m.kind!=='ramp'||TEMPO_RAMP[m.word])&&(m.kind!=='back'||TEMPO_BACK.includes(m.word)))
    .map(m=>({bar:Math.floor(m.bar),beat:+m.beat,kind:m.kind,word:m.word?String(m.word).slice(0,40):null,
      ...(m.kind==='tempo'?{bpm:m.bar>0?clampBpm(m.bpm):null,show:m.show!==false}:{})}));
}
function cleanRehearsal(map){
  const out={};
  Object.entries(map||{}).forEach(([bar,t])=>{ if(+bar>=0) out[Math.floor(+bar)]=String(t??'').slice(0,24); });
  return out;
}
// Tempo words used to hang on a note, as a proportion of the song's tempo. Moves them to the
// score where they were written, at the speed they used to play. Runs on `parts` once loaded.
const OLD_TEMPO={Grave:.55,Largo:.62,Adagio:.72,Andante:.88,Moderato:1,Allegretto:1.12,Allegro:1.3,Vivace:1.45,Presto:1.65,Prestissimo:1.85};
function liftNoteTempos(){
  const inp=document.getElementById('bpm-inp'), base=songBpm();
  parts.forEach(p=>{
    if(!p.notes.some(n=>n.tempo)) return;
    toMeasures(p.notes).forEach((items,bar)=>{
      let beat=0;
      items.forEach(n=>{
        const w=n.tempo, kind=OLD_TEMPO[w]?'tempo':TEMPO_RAMP[w]?'ramp':TEMPO_BACK.includes(w)?'back':null;
        if(kind&&!n.tieFrom&&!tempoMarks.some(m=>m.bar===bar&&sameBeat(m.beat,beat)&&m.kind===kind)){
          const bpm=clampBpm(base*(OLD_TEMPO[w]||1)), first=!bar&&!beat;
          tempoMarks.push({bar,beat,kind,word:w,...(kind==='tempo'?{bpm:first?null:bpm,show:false}:{})});
          if(kind==='tempo'&&first) inp.value=bpm;
        }
        beat+=noteBeats(n,bar);
      });
    });
    p.notes.forEach(n=>{ n.tempo=null; });
  });
}

// ── Playing them ────────────────────────────────────────
// Tempo across the piece, as {beat, bpm} points in the order the bars are played. A point
// with linearFrom is reached gradually from that beat. Jumping back at a repeat goes back to
// the tempo that bar had.
function buildTempoMap(playOrder,allM,baseBpm){
  const byBar=new Map(), evs=[];
  sortedMarks().forEach(m=>byBar.set(m.bar,(byBar.get(m.bar)||[]).concat(m)));
  let beat=0, prev=-1;
  playOrder.forEach(bar=>{
    const len=measureBeatsOf(allM,bar);
    evs.push({beat,bar,jump:bar!==prev+1});
    (byBar.get(bar)||[]).forEach(m=>evs.push({beat:beat+Math.min(m.beat,len),m}));
    beat+=len; prev=bar;
  });
  evs.push({beat,jump:true,end:true});
  const entry=new Map(), out=[{beat:0,bpm:baseBpm}];
  let main=baseBpm, cur=baseBpm;
  evs.forEach((e,i)=>{
    if(!e.m){
      if(e.end) return;
      const was=entry.get(e.bar);
      if(!was) entry.set(e.bar,{main,cur});
      else if(e.jump){ ({main,cur}=was); out.push({beat:e.beat,bpm:cur}); }
      return;
    }
    const m=e.m;
    if(m.kind!=='ramp'){
      if(m.kind==='tempo') main=cur=m.bar||m.beat?m.bpm:baseBpm;
      else { if(m.word==='Tempo I') main=baseBpm; cur=main; }
      out.push({beat:e.beat,bpm:cur});
      return;
    }
    // Up to the next mark, or the end. With nothing for a good while, two bars and hold.
    const next=evs.slice(i+1).find(x=>(x.m||x.jump)&&x.beat>e.beat+1e-6);
    if(!next) return;
    const gap=next.beat-e.beat, [factor]=TEMPO_RAMP[m.word], far=gap>16;
    let to=cur*factor;
    if(!far&&next.m?.kind==='tempo'&&(factor>1?next.m.bpm>cur:next.m.bpm<cur)) to=next.m.bpm;
    out.push({beat:e.beat,bpm:cur});
    cur=Math.max(10,to);
    out.push({beat:e.beat+(far?8:gap),bpm:cur,linearFrom:e.beat});
  });
  return out;
}

// ── Drawing them ────────────────────────────────────────
const MARK_FONT='"Times New Roman",Times,serif';
let _markCanvas=null;
function markWidth(text,size,weight,style,family=MARK_FONT){
  _markCanvas=_markCanvas||document.createElement('canvas').getContext('2d');
  _markCanvas.font=`${style} ${weight} ${size}px ${family}`;
  return _markCanvas.measureText(text).width;
}
function rehearsalLabels(){
  const out={}; let n=0;
  Object.keys(rehearsalMarks).map(Number).sort((a,b)=>a-b).forEach(bar=>{
    // A to Z, then AA to ZZ, as printed parts do.
    out[bar]=rehearsalMarks[bar]||String.fromCharCode(65+n%26).repeat(Math.floor(n++/26)+1);
  });
  return out;
}
// What stands above a bar, left to right. Bar 0 always shows the song's tempo unless it was
// turned off, the way a printed piece opens.
function marksInBar(bar){
  const list=sortedMarks().filter(m=>m.bar===bar);
  if(bar===0&&!tempoMarkAt(0)) list.unshift({bar:0,beat:0,kind:'tempo',word:null,show:true});
  return list;
}
// How far a note reaches above the top staff line, with what is stacked on it.
function reachAbove(n,vn){
  if(n.repeatBars) return 0;
  let lines=0, up=1;
  try{ lines=Math.max(...vn.getKeyProps().map(k=>k.line))-4; up=vn.getStemDirection(); }catch(e){}
  const arts=(n.arts||[]).filter(a=>!(up>0&&['a.','a>','a-'].includes(a))).length;
  const above=n.rest?0:lines*10+(up>0&&!n.dur.startsWith('w')?35:5);
  return Math.max(0,above)+arts*12+(n.rud==='buzz'?18:n.rud==='press'?10:0)+(tupletNumOf(n.dur)?16:0);
}
// Call once a line of bars is drawn. bars: [{bar, stave, notes:[{x, beat, reach}]}], for the top
// staff. Returns how much room the marks need above the staff line, so the caller can redraw
// with more when very high notes push one up.
const MARK_GAP=34, MARK_H=18, STAVE_LINE=40;
function drawMarks(ctx,bars,VF){
  const labels=rehearsalLabels(), tops=bars.flatMap(b=>b.notes);
  let free=-Infinity, need=0;
  bars.forEach(({bar,stave,notes})=>{
    const line=stave.getYForLine(0);
    // Over the time signature where there is one, otherwise just inside the barline.
    const left=stave.getModifiers().some(m=>m.getCategory()==='TimeSignature')?stave.getNoteStartX()-30:stave.getX()+4;
    const xAt=beat=>{
      if(beat<1e-3) return left;
      const at=notes.filter(n=>n.beat<=beat+1e-3).pop();
      return at?at.x-2:left;
    };
    const items=marksInBar(bar).map(m=>{
      const word=m.word||'', ital=m.kind==='ramp'||m.word==='a tempo', num=m.kind==='tempo'&&m.show!==false;
      const bpm=bar||m.beat?m.bpm:songBpm(), size=ital?13:14;
      const ww=word?markWidth(word,size,'bold',ital?'italic':'normal')+(num?8:0):0;
      const tail='= '+bpm;
      return {beat:m.beat,bar,type:'tempo',w:ww+(num?13+markWidth(tail,13,'normal','normal'):0),skip:!word&&!num,draw(x,y){
        if(word){ ctx.setFont(MARK_FONT,size+'px','bold',ital?'italic':'normal'); ctx.fillText(word,x,y); }
        if(num){
          VF.Glyph.renderGlyph(ctx,x+ww,y-2.5,24,'noteheadBlack');
          ctx.fillRect(x+ww+6.9,y-17,1.1,14);
          ctx.setFont(MARK_FONT,'13px','normal','normal'); ctx.fillText(tail,x+ww+13,y);
        }
      }};
    }).filter(i=>!i.skip);
    if(labels[bar]!=null){
      const t=labels[bar], w=Math.max(MARK_H,markWidth(t,14,'bold','normal','Arial')+10);
      items.unshift({beat:0,bar,type:'rehearsal',w,draw(x,y){
        ctx.rect(x,y-14,w,MARK_H,{fill:'none',stroke:'#000','stroke-width':1.4});
        ctx.setFont('Arial','14px','bold','normal'); ctx.fillText(t,x+(w-markWidth(t,14,'bold','normal','Arial'))/2,y);
      }});
    }
    items.forEach(it=>{
      const x=Math.max(xAt(it.beat),free), end=x+it.w;
      const reach=Math.max(0,...tops.filter(n=>n.x+14>x&&n.x-4<end).map(n=>n.reach));
      const up=Math.max(MARK_GAP,reach+7), y=line-up;
      need=Math.max(need,up+MARK_H+3);
      ctx.save();
      const g=ctx.openGroup('score-mark');
      if(g?.setAttribute){ g.setAttribute('data-mark',it.type); g.setAttribute('data-bar',it.bar); g.setAttribute('data-beat',it.beat); }
      it.draw(x,y);
      ctx.rect(x-3,y-MARK_H,it.w+6,MARK_H+8,{fill:'transparent',stroke:'none'});
      ctx.closeGroup(); ctx.restore();
      free=end+9;
    });
  });
  return need;
}
// The top staff's notes in one bar, as drawMarks wants them.
function markNotes(noteData,vfNotes,bar){
  let beat=0;
  return noteData.map((n,i)=>{
    const at=beat; beat+=noteBeats(n,bar);
    try{ return {x:vfNotes[i].getAbsoluteX(),beat:at,reach:reachAbove(n,vfNotes[i])}; }catch(e){ return null; }
  }).filter(Boolean);
}

// ── Writing them ────────────────────────────────────────
// The bar and beat of the selected note, or of the cursor. Null with nothing selected.
function markSpot(){
  const t=selectedNote||selTargets()[0]||(caretGap&&{partIdx:caretGap.partIdx,noteIdx:caretGap.index});
  const notes=parts[t?.partIdx]?.notes;
  if(!notes?.length) return null;
  const idx=Math.min(t.noteIdx,notes.length-1), ms=toMeasures(notes);
  for(let bar=0;bar<ms.length;bar++){
    let beat=0;
    for(const it of ms[bar]){ if(it.srcIdx===idx) return {bar,beat}; beat+=noteBeats(it,bar); }
  }
  return null;
}
function marksChanged(){ render(); syncTempoUI(); }
function setSongBpm(v){ document.getElementById('bpm-inp').value=clampBpm(v); }
function dropTempoMark(m){ tempoMarks=tempoMarks.filter(x=>x!==m); }
function tempoMarkFor(bar){
  let m=tempoMarkAt(bar);
  if(!m){ m={bar,beat:0,kind:'tempo',word:null,bpm:bar?80:null,show:!bar}; tempoMarks.push(m); }
  // The start of the bar says one tempo: a new one replaces an "a tempo" there.
  tempoMarks=tempoMarks.filter(x=>!(x.bar===bar&&x.kind==='back'&&sameBeat(x.beat,0)));
  return m;
}
function setTempo(word){
  const at=markSpot(), bar=at?at.bar:0;
  const kind=TEMPO_RAMP[word]?'ramp':TEMPO_BACK.includes(word)?'back':'tempo';
  if(!word){
    tempoMarks=tempoMarks.filter(m=>m.bar!==bar);
    marksChanged(); return;
  }
  if(kind!=='tempo'){
    if(!at){ toast('Select the note where “'+word+'” starts.','warn'); return; }
    const here=m=>m.bar===bar&&sameBeat(m.beat,at.beat), had=tempoMarks.some(m=>here(m)&&m.word===word);
    if(kind==='back'&&!had&&!bar&&sameBeat(at.beat,0)){ toast('“'+word+'” goes back to an earlier tempo, so it can’t open the piece.','warn'); return; }
    tempoMarks=tempoMarks.filter(m=>!(here(m)&&(m.kind===kind||(kind==='back'&&m.kind==='tempo'))));
    if(!had) tempoMarks.push({bar,beat:at.beat,kind,word});
    marksChanged(); return;
  }
  const m=tempoMarkFor(bar);
  if(m.word===word){
    m.word=null;
    if(bar&&!m.show) dropTempoMark(m);
  } else {
    m.word=word;
    // A number that suits the word stays, one that contradicts it ("Presto ♩ = 80") moves.
    const r=TEMPO_WORDS[word], now=bar?m.bpm:songBpm();
    if(r&&(now<r[1]||now>r[2]||(bar&&!m.show))){ if(bar) m.bpm=r[0]; else setSongBpm(r[0]); }
  }
  marksChanged();
}
function setTempoNumber(v){
  v=parseInt(v); if(!v){ syncTempoUI(); return; }
  const bar=markSpot()?.bar||0, m=tempoMarkFor(bar);
  if(bar) m.bpm=clampBpm(v); else setSongBpm(v);
  m.show=true; marksChanged();
}
function stepTempoNumber(d){ setTempoNumber((parseInt(document.getElementById('tempo-num').value)||80)+d); }
function toggleTempoNumber(){
  const bar=markSpot()?.bar||0, was=tempoMarkAt(bar), now=tempoInForce(bar), m=tempoMarkFor(bar);
  if(!was&&bar){ m.bpm=now; m.show=true; } else m.show=!m.show;
  if(bar&&!m.show&&!m.word) dropTempoMark(m);
  marksChanged();
}
// "Swing", "Allegro ma non troppo": any words, at whatever number is set.
async function askTempoWords(){
  const bar=markSpot()?.bar||0, now=tempoInForce(bar);
  const t=await sheetAsk('Tempo words','Printed above the top staff at bar '+(bar+1)+'.',tempoMarkAt(bar)?.word||'','Allegro ma non troppo');
  if(!t) return;
  const had=!!tempoMarkAt(bar), m=tempoMarkFor(bar);
  if(bar&&!had) m.bpm=TEMPO_WORDS[knownTempo(t)]?.[0]||now;
  m.word=t.slice(0,40); marksChanged();
}
function knownTempo(text){ const w=String(text).trim().toLowerCase(); return Object.keys(TEMPO_WORDS).find(k=>w.startsWith(k.toLowerCase())); }
// The tempo a bar begins at, going by the marks as written.
function tempoInForce(bar){
  let main=songBpm();
  sortedMarks().forEach(m=>{ if(m.bar>bar||!(m.bar||m.beat)) return; if(m.kind==='tempo') main=m.bpm; else if(m.word==='Tempo I') main=songBpm(); });
  return main;
}
function syncTempoUI(){
  const num=document.getElementById('tempo-num'); if(!num) return;
  const at=markSpot(), bar=at?at.bar:0, m=tempoMarkAt(bar), here=marksInBar(bar);
  document.getElementById('tempo-where').textContent='bar '+(bar+1)+(at?'':', the opening tempo');
  if(document.activeElement!==num) num.value=tempoInForce(bar);
  document.getElementById('tempo-show').classList.toggle('on',bar?!!m?.show:m?.show!==false);
  document.querySelectorAll('.tempo-btn').forEach(b=>{
    const w=b.dataset.w;
    b.classList.toggle('on',!!w&&here.some(x=>x.word===w&&(x.kind==='tempo'||(at&&sameBeat(x.beat,at.beat)))));
  });
  const chips=(host,rows,empty)=>{
    host.innerHTML='';
    if(!rows.length) host.appendChild(el('span','hint',empty));
    rows.forEach(([text,drop])=>{ const c=el('button','chip',text+' ✕'); c.style.fontSize='10px'; c.onclick=()=>{ drop(); marksChanged(); }; host.appendChild(c); });
  };
  chips(document.getElementById('tempo-list'),sortedMarks().filter(x=>x.bar||x.beat||x.word).map(x=>[
    'bar '+(x.bar+1)+': '+[x.word,x.kind==='tempo'&&x.show&&x.bar?'♩ = '+x.bpm:''].filter(Boolean).join(' '),()=>dropTempoMark(x)]),
    'No changes yet. The whole song plays at ♩ = '+songBpm()+'.');
  const labels=rehearsalLabels(), btn=document.getElementById('reh-btn'), on=at&&labels[at.bar]!=null;
  btn.textContent=on?'Remove '+labels[at.bar]+' from bar '+(at.bar+1):'Add rehearsal mark'+(at?' at bar '+(at.bar+1):'');
  btn.classList.toggle('on',!!on);
  chips(document.getElementById('reh-list'),Object.keys(labels).map(Number).sort((a,b)=>a-b).map(b=>['bar '+(b+1)+': '+labels[b],()=>{ delete rehearsalMarks[b]; }]),'None yet.');
}

function toggleRehearsal(){
  const at=markSpot();
  if(!at){ toast('Select a note first. The mark goes at the start of its bar.','warn'); return; }
  if(rehearsalMarks[at.bar]!=null) delete rehearsalMarks[at.bar]; else rehearsalMarks[at.bar]='';
  marksChanged();
}
async function nameRehearsal(){
  const at=markSpot();
  if(!at){ toast('Select a note first. The mark goes at the start of its bar.','warn'); return; }
  const t=await sheetAsk('Rehearsal mark','A letter, a number or a name such as Chorus. Lettered marks keep counting around it.',rehearsalMarks[at.bar]||'','Chorus');
  if(!t) return;
  rehearsalMarks[at.bar]=t.slice(0,24); marksChanged();
}
// Tapping a mark on the staff goes to its bar and opens its controls.
function openMark(g){
  const bar=+g.dataset.bar, beat=+g.dataset.beat, order=[apIdx,...parts.keys()];
  for(const pi of order){
    let at=0;
    const it=(toMeasures(parts[pi].notes)[bar]||[]).find(n=>{ const hit=at>beat-1e-3; at+=noteBeats(n,bar); return hit; });
    if(it){ apIdx=pi; selectedNote={partIdx:pi,noteIdx:it.srcIdx}; caretGap=null; render(); updateSelectionUI(); break; }
  }
  if(g.dataset.mark==='tempo') openMarks('tempo');
  else { switchTab('score'); document.getElementById('reh-btn').scrollIntoView({block:'nearest'}); }
}

// ── MusicXML and MIDI ───────────────────────────────────
// The directions to write in the top part where the music reaches `from` and before `to`.
function marksXML(bar,from,to){
  const out=[], within=m=>m.beat>=from&&m.beat<to, label=rehearsalLabels()[bar];
  const dir=(types,bpm)=>out.push('<direction placement="above">'+types.map(t=>'<direction-type>'+t+'</direction-type>').join('')+(bpm?'<sound tempo="'+bpm+'"/>':'')+'</direction>');
  if(!from&&label!=null) dir(['<rehearsal>'+esc(label)+'</rehearsal>']);
  marksInBar(bar).filter(within).forEach(m=>{
    const types=[];
    if(m.word) types.push('<words '+(m.kind==='tempo'||m.word==='Tempo I'?'font-weight="bold"':'font-style="italic"')+'>'+esc(m.word)+'</words>');
    const bpm=m.kind==='ramp'?0:m.kind==='back'?(m.word==='Tempo I'?songBpm():tempoInForce(bar)):(bar||m.beat?m.bpm:songBpm());
    if(m.kind==='tempo'&&m.show!==false) types.push('<metronome><beat-unit>quarter</beat-unit><per-minute>'+bpm+'</per-minute></metronome>');
    // A direction has to show something; an unprinted opening tempo is only a sound.
    if(types.length) dir(types,bpm); else out.push('<sound tempo="'+bpm+'"/>');
  });
  return out.join('');
}
const XML_BEATS={whole:4,half:2,quarter:1,eighth:.5,'16th':.25};
// One <direction> (or a bare <sound>) as {word, kind, bpm, show, rehearsal}, or null.
function readDirection(elm){
  const reh=elm.querySelector('rehearsal')?.textContent.trim();
  const sound=elm.tagName==='sound'?elm:elm.querySelector('sound[tempo]');
  const met=elm.querySelector('metronome'), per=parseFloat(met?.querySelector('per-minute')?.textContent.replace(/[^\d.]/g,''));
  let unit=XML_BEATS[met?.querySelector('beat-unit')?.textContent.trim()]||1;
  if(met?.querySelector('beat-unit-dot')) unit*=1.5;
  const heard=parseFloat(sound?.getAttribute('tempo')), bpm=heard||per*unit||null;
  const text=[...elm.querySelectorAll('words')].map(w=>w.textContent).join(' ').replace(/\s+/g,' ').trim(), low=text.toLowerCase();
  const ramp=Object.keys(TEMPO_RAMP).sort((a,b)=>b.length-a.length).find(r=>low.startsWith(r.replace('.','')));
  const back=/^tempo (i|1|primo)\b/.test(low)?'Tempo I':/^a tempo\b/.test(low)?'a tempo':null, known=knownTempo(text);
  if(ramp) return {kind:'ramp',word:ramp,rehearsal:reh};
  if(back) return {kind:'back',word:back,rehearsal:reh};
  if(bpm||known) return {kind:'tempo',word:text||null,bpm:bpm||TEMPO_WORDS[known][0],show:!!met,rehearsal:reh};
  return reh?{rehearsal:reh}:null;
}
// Marks found at absolute beats, as the bars and beats of a song in this metre.
function placeMarks(found,sig){
  const len=(TIME_SIGS.find(t=>t.sig===sig)||TIME_SIGS[0]).beats, marks=[], rehearsal={};
  let bpm=null;
  found.sort((a,b)=>a.at-b.at).forEach(f=>{
    let bar=Math.floor(f.at/len+1e-3), beat=Math.max(0,Math.round((f.at-bar*len)*1000)/1000);
    if(f.rehearsal) rehearsal[bar]=f.rehearsal;
    if(!f.kind) return;
    const open=!bar&&!beat;
    if(f.kind==='tempo'&&open) bpm=clampBpm(f.bpm);
    const had=marks.findIndex(m=>m.bar===bar&&m.beat===beat&&m.kind===f.kind);
    if(had>=0) marks.splice(had,1);
    marks.push({bar,beat,kind:f.kind,word:f.word,bpm:open?null:f.bpm,show:f.show});
  });
  // A, B, C in order letter themselves, so adding one later moves the rest along.
  const keys=Object.keys(rehearsal).map(Number).sort((a,b)=>a-b);
  if(keys.every((k,i)=>rehearsal[k]===String.fromCharCode(65+i%26).repeat(Math.floor(i/26)+1))) keys.forEach(k=>{ rehearsal[k]=''; });
  return {bpm,tempoMarks:cleanMarks(marks),rehearsalMarks:rehearsal};
}
// A MIDI file's tempo events as marks: one to a bar at most, and only where the speed really
// changes. A sequencer draws a rit. as dozens of tiny steps.
function midiTempoMarks(tempos,ppq,sig){
  const len=(TIME_SIGS.find(t=>t.sig===sig)||TIME_SIGS[0]).beats, byBar=new Map();
  tempos.slice().sort((a,b)=>a.tick-b.tick).forEach(t=>byBar.set(Math.round(t.tick/ppq/len),clampBpm(60000000/t.mpq)));
  const out=[]; let last=byBar.get(0)??80;
  byBar.forEach((bpm,bar)=>{ if(bar&&Math.abs(bpm-last)>=2){ out.push({bar,beat:0,kind:'tempo',word:null,bpm,show:true}); last=bpm; } });
  return out;
}
