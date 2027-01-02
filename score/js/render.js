// ═══════════════════════════════════════════════════════════════════════
// mõdStäff — Grouping notes into measures, drawing the score, and zoom
// ═══════════════════════════════════════════════════════════════════════
// Part of a single shared script, split across files so a change to one
// concern is not a change inside a five-thousand-line file. These load as
// ordinary scripts, in the order index.html lists them, and share one global
// scope exactly as they did when they were one block — see js/README.md for
// why it is not ES modules.

// ═══════════════════════════════════════════════════════
// Measure grouping & dynamic width
// ═══════════════════════════════════════════════════════
// Every writable duration, longest first, in quarter-beats — used to express
// an arbitrary leftover span as real note values.
const SPLIT_DURS=[
  ['w',4],['hd',3],['h',2],['qd',1.5],['q',1],
  ['8d',.75],['8',.5],['16d',.375],['16',.25],['32',.125],
];
// Break a span of beats into the fewest notated durations that add up to it,
// longest first — 2.5 beats becomes a half tied to an eighth.
function beatsToDurs(beats){
  const out=[]; let left=beats;
  for(const [d,v] of SPLIT_DURS){
    while(left>=v-1e-6){ out.push(d); left-=v; }
    if(left<=1e-6) break;
  }
  return out.length?out:['32'];
}
function durWithFlags(base,src){
  const d=decomposeDur(src.dur);
  // base already encodes its own dot; carry the rest marker across.
  return base+(d.rest?'r':'');
}
// Groups a part's notes into measures.
//
// A note whose value runs past the end of the bar used to be dropped into the
// bar whole, so a half note starting on beat 3 of 3/4 produced a four-beat
// bar. Nothing rejected it — the VexFlow voice is in SOFT mode — so the bar
// simply held more music than the time signature allows, every later bar in
// that part slid out of step with the other staves, and notes ended up
// crowding and crossing the barlines.
//
// Such a note is now split at the barline into tied pieces, which is how the
// value has to be written anyway. The split is a *view* of the note stream,
// recomputed on every render: durations reflow as soon as anything earlier
// changes, so where the barlines fall can't be baked into the stored notes.
//
// Items carry srcIdx (the index of the note they came from) so selection,
// tapping, hairpins and playback all still speak in terms of real notes
// rather than pieces.
function toMeasures(notes){
  // Bar capacity is no longer one number: a pickup bar is short, and a metre
  // change resizes every bar after it. BMAX is therefore re-read for whichever
  // bar is currently being filled.
  const ms=[]; let cur=[], beats=0;
  let BMAX=beatsAt(0);
  const closeIfFull=()=>{ if(beats>=BMAX-.001){ ms.push(cur); cur=[]; beats=0; BMAX=beatsAt(ms.length); } };
  notes.forEach((n,srcIdx)=>{
    // Measure repeats and tuplet members are never split: a repeat glyph owns
    // a whole bar by definition, and cutting a tuplet apart would destroy the
    // ratio the group is drawn and played with.
    const atomic=n.repeatBars||tupletNumOf(n.dur);
    let left=noteBeats(n), first=true;
    if(atomic){
      cur.push({...n,srcIdx,tieFrom:false,tieTo:false,soundBeats:left});
      beats+=left; closeIfFull(); return;
    }
    while(left>1e-6){
      const space=BMAX-beats;
      if(space<=1e-6){ ms.push(cur); cur=[]; beats=0; BMAX=beatsAt(ms.length); continue; }
      if(left<=space+1e-6){
        if(first){
          // Untouched note — keep its own duration string so dots and rests
          // survive exactly as written.
          cur.push({...n,srcIdx,tieFrom:false,tieTo:false,soundBeats:left});
        }else{
          // Tail of a split. It has to be written as whatever is actually
          // left, not the note's original value — carrying the full duration
          // over was what made the following bar overfull in turn.
          const tail=beatsToDurs(left);
          tail.forEach((pd,k)=>{
            cur.push({...n,dur:durWithFlags(pd,n),srcIdx,tieFrom:true,tieTo:k<tail.length-1,soundBeats:noteBeats(n)});
          });
        }
        beats+=left; left=0;
      }else{
        // Fill what's left of this bar, then carry the remainder over.
        const pieces=beatsToDurs(space);
        pieces.forEach((pd,k)=>{
          cur.push({...n,dur:durWithFlags(pd,n),srcIdx,tieFrom:!first||k>0,tieTo:true,soundBeats:noteBeats(n)});
        });
        beats+=space; left-=space; first=false;
      }
      closeIfFull();
    }
  });
  if(cur.length)ms.push(cur);
  return ms;
}
// Which measure (0-based) a given note index in a part falls into.
function measureIndexOfNote(partIdx, noteIdx){
  // Derived from toMeasures rather than re-deriving the accumulation, so a
  // note that got split at a barline reports the bar it starts in and the two
  // can never disagree.
  const ms=toMeasures(parts[partIdx]?.notes||[]);
  for(let mi=0;mi<ms.length;mi++){
    if(ms[mi].some(it=>it.srcIdx===noteIdx)) return mi;
  }
  return Math.max(0,ms.length-1);
}
function toggleRepeatStart(){
  if(!selectedNote){ toast('Select a note first — the repeat marks that note’s bar.','warn'); return; }
  const mi=measureIndexOfNote(selectedNote.partIdx, selectedNote.noteIdx);
  const idx=repeatStartMeasures.indexOf(mi);
  if(idx>=0) repeatStartMeasures.splice(idx,1); else repeatStartMeasures.push(mi);
  render();
}
function toggleRepeatEnd(){
  if(!selectedNote){ toast('Select a note first — the repeat marks that note’s bar.','warn'); return; }
  const mi=measureIndexOfNote(selectedNote.partIdx, selectedNote.noteIdx);
  const idx=repeatEndMeasures.indexOf(mi);
  if(idx>=0) repeatEndMeasures.splice(idx,1); else repeatEndMeasures.push(mi);
  render();
}
// A measure-repeat ("simile") symbol replaces an entire measure's content —
// only valid to insert right at a fresh measure boundary. An n-bar repeat
// fills n whole measures (each looking n bars back), so a single "Repeat Last
// 2/4" tap reproduces the entire previous 2- or 4-bar phrase — you no longer
// have to stamp the symbol once per bar.
function addMeasureRepeat(n){
  const part=parts[apIdx];
  let beats=0, completedMeasures=0, BMAX=beatsAt(0);
  part.notes.forEach(nn=>{ beats+=noteBeats(nn,completedMeasures); if(beats>=BMAX-.001){ beats=0; completedMeasures++; BMAX=beatsAt(completedMeasures); } });
  if(beats>0.001){ toast('A measure repeat only goes at the start of a new bar.','warn'); return; }
  if(completedMeasures<n){ toast('Need at least '+n+' previous bar'+(n>1?'s':'')+' to repeat.','warn'); return; }
  for(let k=0;k<n;k++){
    part.notes.push({repeatBars:n, rest:false, keys:['b/4'], midiVals:[], dur:'w', vfAccs:[null], lyric:null, dyn:null, arts:[], tempo:null, rud:null, grace:[], sticking:null});
  }
  selectedNote=null;
  render(); scrollToNoteEnd(apIdx);
}

// Resolves the clef a part actually renders/plays in: an explicit per-part
// override wins, otherwise fall back to the instrument's idiomatic clef.
function partClefFor(p){
  const inst=IMAP[p.instId]||IMAP['piano'];
  return p.clef||(inst.clef==='percussion'?'percussion':(inst.clef||'treble'));
}

// ── Clefs part-way through ──────────────────────────────
// p.clef is the one a staff opens with; p.clefs holds the changes as {beat, clef}, counted
// in beats from the start like everything else that has to outlive an edit.
const CLEFS=[['treble','Treble'],['bass','Bass'],['alto','Alto'],['tenor','Tenor']];
// The middle of the staff, where a rest belongs.
const REST_KEY={treble:'b/4',bass:'d/3',alto:'c/4',tenor:'a/3',percussion:'b/4'};
const CLEF_PX=26;
// The clef in force for music starting at `beat`, including one that starts there.
function clefAt(p,beat){
  let c=partClefFor(p);
  (p.clefs||[]).forEach(x=>{ if(x.beat<=beat+1e-3) c=x.clef; });
  return c;
}
// For every bar: the clef it opens in, changes before its notes ({index in bar: clef}), and
// one that belongs at its end. A change on a barline is written before the line, so the
// player sees it coming.
function clefLayout(p,ms){
  const changes=p.clefs||[]; let k=0, beat=0, cur=partClefFor(p);
  const due=()=>{ const was=cur; while(k<changes.length&&changes[k].beat<=beat+1e-3) cur=changes[k++].clef; return cur!==was; };
  const bars=ms.map((m,mi)=>{
    const bar={open:cur,at:{},end:null};
    m.forEach((n,li)=>{ if(due()){ if(li) bar.at[li]=cur; else bar.open=cur; } beat+=noteBeats(n,mi); });
    if(due()) bar.end=cur;
    return bar;
  });
  return mi=>bars[mi]||{open:cur,at:{},end:null};
}
function clefPx(layouts,mi){ return Math.max(0,...layouts.map(l=>{ const b=l(mi); return CLEF_PX*(Object.keys(b.at).length+(b.end?1:0)); })); }
// A clef on a bit of staff, for its button.
function drawClefPicture(host,clef){
  const {Renderer,Stave}=Vex.Flow;
  try{
    const r=new Renderer(host,Renderer.Backends.SVG); r.resize(54,66);
    const st=new Stave(2,-26,50); st.setBegBarType(Vex.Flow.Barline.type.NONE); st.setEndBarType(Vex.Flow.Barline.type.NONE);
    st.addClef(clef).setContext(r.getContext()).draw();
  }catch(e){}
}

const BASE_MW=190, PX_PER_NOTE=46, FX=115, PG=90;
// Room above the top staff. It grows when notes high above the staff push a tempo or
// rehearsal mark up (see drawMarks), so everything that reads it must read it live.
let TP=22;
// Where every system starts. It was 10, but VexFlow draws a piano brace
// ~14px left of its stave, so the brace was cut off at the edge of the page.
const SYS_X=18;
// Notes need horizontal room roughly proportional to their duration — counting
// every note as the same 1 unit (regardless of whether it's a whole note or a
// 32nd) squashed long-note measures and over-spread short-note ones, which is
// most of what read as "wonky spacing."
const DUR_WIDTH_UNITS={w:3.5,h:2.2,q:1.4,'8':1,'16':.75,'32':.6};
// Duration-proportional spacing alone underestimates a bar packed with short
// notes: sixteenths get 0.75 units (~35px) each, but a notehead plus its
// accidental, dot and the gap to the next note simply cannot be drawn in that.
// VexFlow then formatted past the stave and the last notes of dense bars were
// laid down on top of, or beyond, the barline. These are the floors below
// which a note cannot be squeezed, whatever its value.
const MIN_NOTE_PX=46, ACC_PX=18, DOT_PX=10;
// The floors above describe the room the *notes* need; the stave also gives up
// EDGE_PAD before its barline (see the Formatter call in drawVoice), so the
// measure has to be that much wider or the last note lands on the barline.
const EDGE_PAD=30;
function calcMW(allM, mi, clefs){
  let maxW=0;
  for(const pm of allM){
    const md=pm[mi]||[]; let units=0, floor=0;
    md.forEach(n=>{
      const base=decomposeDur(n.dur).base;
      units+=DUR_WIDTH_UNITS[base]??1;
      floor+=MIN_NOTE_PX;
      if(n.dur.includes('d')){ units+=0.35; floor+=DOT_PX; }
      const accs=(n.vfAccs||[]).filter(a=>a&&a!=='n').length;
      units+=accs*0.5; floor+=accs*ACC_PX;
    });
    maxW=Math.max(maxW, units*PX_PER_NOTE, floor);
  }
  // A bar that opens with a new key or metre has to fit those glyphs before
  // its first note, or the change crowds the music it introduces.
  let extra=clefPx(clefs||[],mi);
  if(sigChangeAt(mi)) extra+=28;
  if(keyChangeAt(mi)) extra+=14+11*Math.max(Math.abs(partFifths(parts[0],mi)),Math.abs(partFifths(parts[0],mi-1)));
  // A short bar gets a proportionally smaller floor, so a one-beat pickup is
  // drawn as the short bar it is rather than a full-width bar holding one note.
  const cap=beatsAt(mi), full=timeSigAt(mi).beats;
  const floorW=BASE_MW*Math.max(0.35,Math.min(1,cap/(full||4)));
  return Math.max(floorW, Math.round(maxW)+EDGE_PAD+extra);
}

// ═══════════════════════════════════════════════════════
// Rendering
// ═══════════════════════════════════════════════════════
// How much off-screen music to keep drawn either side of the viewport, in
// screenfuls. Enough that ordinary scrolling and note entry stay ahead of the
// window, without paying to draw the whole piece.
const RENDER_MARGIN=1.5;
// The measure the user is working in. It is drawn no matter where the score is
// scrolled, so the code that runs straight after a render — scrollToNoteEnd(),
// renderCaret(), the tap hit-test — always finds the note it just placed.
function focusMeasureIndex(){
  try{
    if(selectedNote) return measureIndexOfNote(selectedNote.partIdx,selectedNote.noteIdx);
    if(caretGap) return measureIndexOfNote(caretGap.partIdx,Math.max(0,caretGap.index-1));
    const n=parts[apIdx]?.notes.length||0;
    return n?measureIndexOfNote(apIdx,n-1):0;
  }catch(e){ return 0; }
}
// Which measures are worth painting, given the scroll position. Measure x
// positions come from the full layout, so the SVG keeps its true width and
// scrolling geometry is identical whether or not a measure was drawn.
let _drawAll=false;
function measureWindow(measureXs,mws,numM){
  if(_drawAll) return {first:0,last:numM-1,fFirst:0,fLast:numM-1};
  const wrap=document.getElementById('score-wrap');
  const cw=wrap?.clientWidth||900, sl=wrap?.scrollLeft||0;
  const lo=sl-cw*RENDER_MARGIN, hi=sl+cw*(1+RENDER_MARGIN);
  let first=numM, last=-1;
  for(let mi=0;mi<numM;mi++){
    const x0=measureXs[mi], x1=x0+mws[mi];
    if(x1>=lo && x0<=hi){ if(mi<first)first=mi; if(mi>last)last=mi; }
  }
  if(last<0){ first=0; last=Math.min(numM-1,0); }
  // The cursor's measure is kept drawn as a separate small band, not by
  // stretching the visible range to reach it — with the cursor at bar 90 and
  // the view at bar 1, merging the two would mean drawing the whole piece.
  const fm=focusMeasureIndex();
  const fFirst=Math.max(0,Math.min(numM-1,fm-1)), fLast=Math.max(0,Math.min(numM-1,fm+1));
  return {first,last,fFirst,fLast};
}
function inWindow(win,mi){
  return (mi>=win.first&&mi<=win.last)||(mi>=win.fFirst&&mi<=win.fLast);
}
let _lastWindow='';
const windowKey=w=>w.first+':'+w.last+':'+w.fFirst+':'+w.fLast;
// Paint only. render() is for "the music changed"; this is for "the view
// moved", and must not touch undo history or autosave.
function redraw(){ drawScore(); renderCaret(); }
// A score shorter than the screen used to stop at its natural width: one empty
// bar was 320px of a 1280px page, which read as a broken layout rather than a
// blank sheet. Short scores now stretch their bars, in proportion, to end at
// the right edge (what an engraver does to a final system). A score already
// wider than the screen is left alone and scrolls as before.
let _justifiedFor=0;
function justifyToViewport(mws){
  const wrap=document.getElementById('score-wrap');
  if(!wrap) return;
  const cs=getComputedStyle(wrap);
  const inner=wrap.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight);
  _justifiedFor=wrap.clientWidth;
  const avail=Math.floor(inner/scoreZoom)-(SYS_X+FX+30);
  const sum=mws.reduce((a,b)=>a+b,0);
  if(!(avail>sum) || !sum) return;
  const k=avail/sum;
  for(let i=0;i<mws.length;i++) mws[i]=Math.floor(mws[i]*k);
}
// Bar widths depend on the viewport now, so redraw when the staff's box
// changes size (rotation, window resize, collapsing the control rail). Not
// through render(): nothing about the song changed.
if(window.ResizeObserver){
  let t=0;
  new ResizeObserver(()=>{
    clearTimeout(t);
    t=setTimeout(()=>{
      const wrap=document.getElementById('score-wrap');
      if(wrap && Math.abs(wrap.clientWidth-_justifiedFor)>2){ redraw(); renderClefGutter(); syncClefGutter(); }
    },120);
  }).observe(document.getElementById('score-wrap'));
}
function render(){
  TP=22;
  drawScore();
  renderCaret();
  renderClefGutter();
  updatePartPill();
  scheduleScoreOutline();
  maybeRecordHistory();
  scheduleAutosave();
}
// Redraws once with more room on top if a mark needs it. Room is given back by render(),
// not while scrolling, or the staff would jump about.
function drawScore(){
  const need=paintScore();
  if(need>TP+STAVE_LINE){ TP=Math.ceil(need-STAVE_LINE); paintScore(); }
}
function paintScore(){
  const VF=Vex.Flow;
  const{Renderer,Stave,StaveNote,Voice,Formatter,Accidental,StaveConnector,Beam,Annotation,Articulation,StaveHairpin,Barline}=VF;
  const div=document.getElementById('score-div');
  div.innerHTML='';
  notePositions=[]; beamMates.clear();

  const allM=parts.map(p=>toMeasures(p.notes));
  const numM=Math.max(...allM.map(m=>m.length),1);
  const numP=parts.length;
  const clefs=parts.map((p,pi)=>clefLayout(p,allM[pi]));

  const mws=Array.from({length:numM},(_,mi)=>calcMW(allM,mi,clefs));
  justifyToViewport(mws);
  const totalW=SYS_X+FX+mws.reduce((a,b)=>a+b,0)+30;
  const totalH=TP+numP*PG+30;

  // Per-measure duration (beats), used by playScore() to time the playback auto-scroll.
  measureBeats=Array.from({length:numM},(_,mi)=>{
    let mx=0;
    allM.forEach(pm=>{ const arr=pm[mi]||[]; const b=arr.reduce((s,n)=>s+noteBeats(n),0); if(b>mx)mx=b; });
    return mx||beatsAt(mi);
  });
  measureXs=[];

  const renderer=new Renderer(div,Renderer.Backends.SVG);
  // Scale the surface and the drawing context rather than CSS-transforming
  // the result, so the notation is re-rasterised at the new size and stays
  // crisp instead of being blown up.
  renderer.resize(Math.round(totalW*scoreZoom),Math.round(totalH*scoreZoom));
  const ctx=renderer.getContext();
  if(scoreZoom!==1) ctx.scale(scoreZoom,scoreZoom);

  const vfRefs=parts.map(()=>({})), markBars=[];
  const partOff=new Array(numP).fill(0);

  // Full layout first — every measure's x and width. This is pure arithmetic
  // and cheap; it's the drawing that costs, so the window below decides what
  // to paint while the geometry stays complete for scrolling and playback.
  {
    let lx=SYS_X;
    // Stored scaled: every consumer (the render window, scrollToMeasure)
    // compares these against scrollLeft, which is screen pixels.
    for(let mi=0;mi<numM;mi++){ measureXs.push(lx*scoreZoom); lx+=(mi===0?mws[mi]+FX:mws[mi]); }
  }
  measureWs=mws.map((w,i)=>(i===0?w+FX:w)*scoreZoom);
  const win=measureWindow(measureXs,measureWs,numM);
  _lastWindow=windowKey(win);

  let x=SYS_X;
  for(let mi=0;mi<numM;mi++){
    const first=mi===0;
    const mw=first?mws[mi]+FX:mws[mi];

    // Outside the window: skip the drawing entirely, but keep each part's
    // running note offset advancing, or every noteIdx after this measure
    // would be wrong.
    if(!inWindow(win,mi)){
      parts.forEach((p,pi)=>{ partOff[pi]+=(allM[pi][mi]||[]).length; });
      x+=mw;
      continue;
    }

    const staves=parts.map((p,pi)=>{
      const inst=IMAP[p.instId]||IMAP['piano'];
      const cl=clefs[pi](mi);
      const sy=TP+pi*PG;
      const st=new Stave(x,sy,mw);
      if(inst.staffLines===1)st.setConfigForLines([{visible:false},{visible:false},{visible:true},{visible:false},{visible:false}]);
      // The opening bar carries clef, key and metre; later bars carry only
      // what actually changes there.
      if(first){ st.addClef(cl.open).addKeySignature(partVfSig(p,mi)).addTimeSignature(timeSigAt(mi).sig); }
      else{
        if(keyChangeAt(mi)) st.addKeySignature(partVfSig(p,mi),partVfSig(p,mi-1));
        if(sigChangeAt(mi)) st.addTimeSignature(timeSigAt(mi).sig);
      }
      if(cl.end) st.addEndClef(cl.end,'small');
      if(repeatStartMeasures.includes(mi))st.setBegBarType(Barline.type.REPEAT_BEGIN);
      if(repeatEndMeasures.includes(mi))st.setEndBarType(Barline.type.REPEAT_END);
      st.setContext(ctx).draw();
      return st;
    });

    if(numP>=2){
      if(first){
        const i0=IMAP[parts[0].instId],i1=IMAP[parts[1].instId];
        if(i0&&i1&&i0.cat==='Keyboard'&&i1.cat==='Keyboard'&&parts[0].clef!==parts[1].clef){
          try{new StaveConnector(staves[0],staves[1]).setType('brace').setContext(ctx).draw();}catch(e){}
        }
        new StaveConnector(staves[0],staves[numP-1]).setType('singleLeft').setContext(ctx).draw();
      }
      new StaveConnector(staves[0],staves[numP-1]).setType('singleRight').setContext(ctx).draw();
    }

    staves.forEach((st,pi)=>{
      const noteData=allM[pi][mi]||[];
      const vfNotes=drawVoice(ctx,st,noteData,mw,VF,pi,partOff[pi],clefs[pi](mi),parts[pi],timeSigAt(mi),mi);
      noteRefs(vfRefs[pi],noteData,vfNotes,st);
      if(!pi) markBars.push({bar:mi,stave:st,notes:markNotes(noteData,vfNotes,mi)});
      partOff[pi]+=noteData.length;
    });
    x+=mw;
  }

  parts.forEach((part,pi)=>{
    (part.hairpins||[]).forEach(hp=>{
      const s=vfRefs[pi][hp.start],e=vfRefs[pi][hp.end];
      if(!s||!e)return;
      try{
        const h=new StaveHairpin({first_note:s.vfNote,last_note:e.vfNote,first_indices:[0],last_indices:[0]},
          hp.type==='cresc'?StaveHairpin.type.CRESC:StaveHairpin.type.DECRESC);
        h.setContext(ctx).setStave(s.stave).draw();
      }catch(err){console.warn('Hairpin:',err.message);}
    });
  });

  // After the whole loop, because a tie or slur can have its ends in different bars.
  parts.forEach((part,pi)=>drawTiesAndSlurs(ctx,part,vfRefs[pi]));

  const markRoom=drawMarks(ctx,markBars,VF);

  // A label may run as far as the first notehead of bar 1 on its own staff
  // or the one above (whose low notes and down-stems share the gap it sits
  // in). With no notes there it gets the room a long name needs. Positions
  // are still unscaled here.
  {
    const lx=SYS_X+5, firstX=parts.map(()=>Infinity), end0=measureXs.length>1?measureXs[1]/scoreZoom:Infinity;
    notePositions.forEach(q=>{ if(q.x<end0 && q.x<firstX[q.partIdx]) firstX[q.partIdx]=q.x; });
    drawPartLabels(div.querySelector('svg'),Math.round(lx*scoreZoom),
      pi=>Math.max(40,Math.min(150,Math.min(firstX[pi],pi?firstX[pi-1]:Infinity)-8-lx)));
  }

  // VexFlow reports note metrics in unscaled user units. Everything that
  // consumes notePositions — the tap hit-test, the caret, scrollToNoteEnd —
  // works in screen pixels, so convert once here.
  if(scoreZoom!==1) notePositions.forEach(q=>{ q.x*=scoreZoom; q.y*=scoreZoom; q.h*=scoreZoom; });

  renderCaret();
  renderClefGutter();
  updatePartPill();
  maybeRecordHistory();
  scheduleAutosave();
  return markRoom;
}

// Draws the frozen clef+key overlay: one stave per part at the same vertical
// geometry as the real score, so the glyphs line up exactly with the staff
// lines scrolling behind them. Deliberately omits the time signature — that
// applies at the start of the piece, and repeating it beside bar 30 would
// assert a meter change that isn't there.

// Which instrument each staff is. On a multi-part score you would otherwise
// have to scroll back to the top, or count staves, to know which line you are
// writing into — so the name sits under every staff, and the one you are
// actually editing is picked out in the accent colour.
const SVGNS='http://www.w3.org/2000/svg';
function partLabelText(p){
  const inst=IMAP[p.instId];
  const nm=(inst&&inst.label)||p.name||'Part';
  return (p.name&&p.name!==nm)?(p.name+' · '+nm):nm;
}
function drawPartLabels(svg,xPx,capFor){
  if(!svg)return 0;
  let widest=0;
  parts.forEach((p,pi)=>{
    const t=document.createElementNS(SVGNS,'text');
    t.setAttribute('x',xPx);
    // Above this staff's top line, just inside the system's left barline (the
    // caller passes SYS_X+5 so the line joining the staves misses it). It used to
    // sit in the gap *below* the staff, at x=4, which put it straight across
    // the treble clef's tail (that glyph hangs ~17px under the bottom line)
    // and through the brace. Above, the only neighbour is the treble clef's
    // top curl, which starts ~4px below this baseline's descenders.
    t.setAttribute('y',Math.round((TP+pi*PG+22)*scoreZoom));
    t.setAttribute('font-size',Math.round(9*scoreZoom));
    t.setAttribute('font-family','-apple-system,BlinkMacSystemFont,Helvetica,Arial,sans-serif');
    t.setAttribute('font-weight',pi===apIdx?'700':'400');
    t.setAttribute('fill',pi===apIdx?'#c62b45':'#000');
    t.setAttribute('opacity',pi===apIdx?'0.9':'0.5');
    t.setAttribute('pointer-events','none');
    t.textContent=partLabelText(p);
    svg.appendChild(t);
    // Keep clear of the first notehead — a long name like
    // "Marching Bass · Marching Bass" would otherwise run under the music.
    try{
      // Bar 0's first notehead sits ~75px in even in C major (the tightest
      // key signature), so stay well short of it — stems from the staff above
      // reach down into this band.
      const cap=(capFor?capFor(pi):58)*scoreZoom;
      let txt=t.textContent;
      while(t.getComputedTextLength()>cap && txt.length>4){
        txt=txt.slice(0,-2); t.textContent=txt+'…';
      }
      widest=Math.max(widest,t.getComputedTextLength());
    }catch(e){}
  });
  return widest;
}
// ── Ties and slurs ──────────────────────────────────────
// What was drawn for each note of a part: refs[noteIdx] = {pieces, vfNote, stave}. A note
// split at a barline is several pieces; vfNote is its last one.
function noteRefs(refs,noteData,vfNotes,stave){
  noteData.forEach((it,li)=>{
    if(!vfNotes[li]) return;
    const r=refs[it.srcIdx]||(refs[it.srcIdx]={pieces:[]});
    r.pieces.push({vfNote:vfNotes[li],tieFrom:it.tieFrom,tieTo:it.tieTo}); r.vfNote=vfNotes[li]; r.stave=stave;
  });
}
// The heads of notes[i] that are tied into the next note: [[its index, the next one's], …].
function tiedHeads(notes,i){
  const a=notes[i], b=notes[i+1];
  if(!a?.tie||!isPitched(a)||!isPitched(b)) return [];
  return a.midiVals.map((m,k)=>[k,b.midiVals.indexOf(m)]).filter(x=>x[1]>=0);
}
// An end that is not drawn (the next system on paper, off screen here) leaves half a tie.
// In a chord the upper ones curve up and the lower ones down.
function drawTie(ctx,a,b,heads){
  if(!heads.length||(!a&&!b)) return;
  const up=Math.floor(heads.length/2), sets=heads.length>1?[[heads.slice(-up),-1],[heads.slice(0,-up),1]]:[[heads,0]];
  sets.forEach(([hs,way])=>{
    try{
      const t=new Vex.Flow.StaveTie({first_note:a,last_note:b,first_indices:hs.map(h=>h[0]),last_indices:hs.map(h=>h[1])});
      if(way) t.setDirection(way);
      t.setContext(ctx).draw();
    }catch(e){}
  });
}
function drawTiesAndSlurs(ctx,part,refs){
  const notes=part.notes;
  Object.keys(refs).map(Number).forEach(i=>{
    const r=refs[i], n=notes[i]; if(!n||!isPitched(n)) return;
    const all=n.midiVals.map((_,k)=>[k,k]), P=r.pieces;
    if(P[0].tieFrom) drawTie(ctx,null,P[0].vfNote,all);
    P.forEach((p,k)=>{ if(p.tieTo) drawTie(ctx,p.vfNote,P[k+1]?.vfNote||null,all); });
    if(!P[P.length-1].tieTo) drawTie(ctx,r.vfNote,refs[i+1]?.pieces[0].vfNote||null,tiedHeads(notes,i));
    if(i&&!refs[i-1]) drawTie(ctx,null,P[0].vfNote,tiedHeads(notes,i-1));
  });
  (part.slurs||[]).forEach(s=>{ if(isPitched(notes[s.start])&&isPitched(notes[s.end])) drawSlur(ctx,notes,refs,s); });
}
// Drawn here rather than by VexFlow's Curve, which knows only its two ends and runs
// straight through a high note between them. On the notehead side, unless the stems go both
// ways, when it is above; lifted until it clears everything under it.
function drawSlur(ctx,notes,refs,{start,end}){
  const seen=[];
  for(let i=start;i<=end;i++) (refs[i]?.pieces||[]).forEach(p=>{ if(!notes[i].rest) seen.push({i,vn:p.vfNote}); });
  if(!seen.length) return;
  const up=seen.some(q=>q.vn.getStemDirection()<0), s=up?-1:1;
  try{
    const pt=q=>{
      const ys=q.vn.getYs(), head=up?Math.min(...ys):Math.max(...ys);
      const stemThere=q.vn.hasStem()&&(q.vn.getStemDirection()>0)===up;
      const y=stemThere?q.vn.getStemExtents().topY:head;
      const marks=q.vn.getModifiers().filter(m=>m.getCategory()==='Articulation'&&(m.getPosition()===3)===up).length;
      return {x:q.vn.getAbsoluteX()+6,y:y+s*(6+marks*9)};
    };
    const pts=seen.map(pt), a={...pts[0]}, b={...pts[pts.length-1]};
    if(!refs[start]) a.x-=24;                        // it began on the line before
    if(!refs[end]) b.x+=24;                          // and this one goes on
    const w=Math.max(1,b.x-a.x); let h=Math.min(22,7+w*.06);
    pts.slice(1,-1).forEach(q=>{
      const t=Math.max(.08,Math.min(.92,(q.x-a.x)/w)), base=a.y+(b.y-a.y)*t;
      h=Math.max(h,Math.min(64,((q.y-base)*s+2)/(3*t*(1-t))));
    });
    const c1=[a.x+w*.25,a.y+(b.y-a.y)*.25+s*h], c2=[a.x+w*.75,a.y+(b.y-a.y)*.75+s*h];
    ctx.openGroup('slur');
    ctx.beginPath(); ctx.moveTo(a.x,a.y);
    ctx.bezierCurveTo(c1[0],c1[1],c2[0],c2[1],b.x,b.y);
    ctx.bezierCurveTo(c2[0],c2[1]+s*2.6,c1[0],c1[1]+s*2.6,a.x,a.y);
    ctx.closePath(); ctx.fill(); ctx.closeGroup();
  }catch(e){ console.warn('Slur:',e.message); }
}
let _gutterW=0, _gutterKey='';
// The bar at the left edge of the view, whose clef and key the frozen copy shows.
function gutterBar(){
  const sl=(document.getElementById('score-wrap')?.scrollLeft||0)+_gutterW;
  let mi=0; while(mi+1<measureXs.length&&measureXs[mi+1]<=sl) mi++;
  return mi;
}
const gutterSig=(p,mi)=>clefLayout(p,toMeasures(p.notes))(mi).open+partVfSig(p,mi);
function renderClefGutter(){
  const host=document.getElementById('clef-gutter');
  if(!host)return;
  host.innerHTML='';
  if(!parts.length){ host.style.display='none'; return; }
  const VF=Vex.Flow, {Renderer,Stave,StaveConnector}=VF;
  const numP=parts.length, mi=gutterBar(), sigs=parts.map(p=>gutterSig(p,mi));
  _gutterKey=sigs.join();
  const PROBE=260;  // generous stave width; the host clips to what's used
  // Text can only be measured while it is laid out. The overlay is usually
  // display:none when this runs, so the label measured 0 and the gutter was
  // sized for the clef alone, cutting the staff names off mid-word.
  host.style.visibility='hidden'; host.style.display='block';
  try{
    const renderer=new Renderer(host,Renderer.Backends.SVG);
    // Matches the staff's own zoom, or the frozen clef would drift out of
    // alignment with the staff lines scrolling behind it.
    renderer.resize(Math.round(PROBE*scoreZoom),Math.round((TP+numP*PG+30)*scoreZoom));
    const ctx=renderer.getContext();
    if(scoreZoom!==1) ctx.scale(scoreZoom,scoreZoom);
    let endX=0;
    const staves=parts.map((p,pi)=>{
      const inst=IMAP[p.instId]||IMAP['piano'];
      const st=new Stave(SYS_X,TP+pi*PG,PROBE);
      if(inst.staffLines===1)st.setConfigForLines([{visible:false},{visible:false},{visible:true},{visible:false},{visible:false}]);
      const sig=partVfSig(p,mi); st.addClef(sigs[pi].slice(0,-sig.length)).addKeySignature(sig);
      st.setContext(ctx).draw();
      endX=Math.max(endX,st.getNoteStartX());
      return st;
    });
    if(numP>=2) new StaveConnector(staves[0],staves[numP-1]).setType('singleLeft').setContext(ctx).draw();
    const labelW=drawPartLabels(host.querySelector('svg'),Math.round((SYS_X+5)*scoreZoom));
    // Wide enough for the clef and key, or the longest instrument name.
    _gutterW=Math.round(Math.max(Math.min(PROBE,endX+4)*scoreZoom, labelW+(SYS_X+11)*scoreZoom));
    host.style.width=_gutterW+'px';
    host.style.height=Math.round((TP+numP*PG+30)*scoreZoom)+'px';
  }catch(e){ host.innerHTML=''; _gutterW=0; }
  host.style.visibility='';
  if(!_gutterW) host.style.display='none';
  syncClefGutter();
}
// Pins the overlay to the left edge of the scroll viewport. Absolute children
// of the scroller scroll with the content, so left must track scrollLeft;
// top stays 0 so it scrolls vertically with the staves it belongs to.
function syncClefGutter(){
  const wrap=document.getElementById('score-wrap');
  const host=document.getElementById('clef-gutter');
  if(!wrap||!host||!_gutterW)return;
  const sl=wrap.scrollLeft;
  // Below this the real clef is still on screen and the overlay would just
  // be a smudged double image of it.
  if(sl<=6){ host.style.display='none'; return; }
  host.style.display='block';
  host.style.left=sl+'px';
}
// Scrolling moves the render window, so the staff has to be repainted as new
// measures come into range — but only when the window actually changes, and
// never through render() (that would spam undo history and autosave with
// entries for merely looking at the score).
let _scrollRaf=0;
function onScoreScroll(){
  syncClefGutter();
  if(_scrollRaf)return;
  _scrollRaf=requestAnimationFrame(()=>{
    _scrollRaf=0;
    if(!measureXs.length||!measureWs.length)return;
    const w=measureWindow(measureXs,measureWs,measureXs.length);
    if(windowKey(w)!==_lastWindow) redraw();
    const mi=gutterBar();
    if((Object.keys(keyChanges).length||parts.some(p=>p.clefs?.length))&&parts.map(p=>gutterSig(p,mi)).join()!==_gutterKey) renderClefGutter();
  });
}
document.getElementById('score-wrap').addEventListener('scroll',onScoreScroll,{passive:true});

// ═══════════════════════════════════════════════════════
// Pinch to zoom the staff
// ═══════════════════════════════════════════════════════
// Spread two fingers to make the music bigger, pinch them together to make it
// smaller. Only the staff scales — the controls stay the size they were, which
// is the whole reason this exists rather than leaning on the browser's page
// zoom. #score-wrap declares touch-action:pan-x pan-y so the browser hands us
// the two-finger gesture instead of zooming the page out from under us.
let _pinch=null, _zoomRaf=0;
function clampZoom(z){ return Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,z)); }
function touchDist(t){
  const dx=t[0].clientX-t[1].clientX, dy=t[0].clientY-t[1].clientY;
  return Math.hypot(dx,dy)||1;
}
function touchMid(t){
  return {x:(t[0].clientX+t[1].clientX)/2, y:(t[0].clientY+t[1].clientY)/2};
}
// Zoom about a fixed point on screen: whatever bar was under the midpoint of
// your fingers stays under it, so the music grows around what you're looking
// at instead of sliding away toward bar 1.
function setScoreZoom(z,anchor){
  const wrap=document.getElementById('score-wrap');
  const prev=scoreZoom;
  const next=clampZoom(z);
  if(Math.abs(next-prev)<0.001) return;
  let ax=0, ay=0, sx=0, sy=0;
  if(wrap&&anchor){
    const r=wrap.getBoundingClientRect();
    ax=anchor.x-r.left; ay=anchor.y-r.top;
    sx=(wrap.scrollLeft+ax)/prev; sy=(wrap.scrollTop+ay)/prev;   // score-space point under the fingers
  }
  scoreZoom=next;
  redraw();
  renderClefGutter();
  if(wrap&&anchor){
    wrap.scrollLeft=Math.max(0,sx*next-ax);
    wrap.scrollTop=Math.max(0,sy*next-ay);
  }
  syncClefGutter();
  showZoomBadge();
  // Someone who needs 150% to read the staff should not have to set it again
  // every session — and they are the least likely to enjoy doing so.
  safeStore.set('mn_zoom',String(scoreZoom));
}
function resetScoreZoom(){ setScoreZoom(1,null); }
// Deliberately coarse: pinching to half size means bringing your fingers all
// the way together, so the buttons get there in two taps instead.
const ZOOM_STEPS=[0.5,0.75,1,1.5,2,3];
function stepZoom(dir){
  const eps=0.01;
  let next;
  if(dir>0) next=ZOOM_STEPS.find(z=>z>scoreZoom+eps) ?? ZOOM_STEPS[ZOOM_STEPS.length-1];
  else{ const below=ZOOM_STEPS.filter(z=>z<scoreZoom-eps); next=below.length?below[below.length-1]:ZOOM_STEPS[0]; }
  // Zoom about the middle of the visible staff so the bar you are reading stays put.
  const wrap=document.getElementById('score-wrap');
  const r=wrap?wrap.getBoundingClientRect():null;
  setScoreZoom(next, r?{x:r.left+r.width/2,y:r.top+r.height/2}:null);
}

let _zoomBadgeTimer=0;
function showZoomBadge(){
  const el=document.getElementById('zoom-badge'); if(!el)return;
  const wrap=document.getElementById('score-wrap');
  el.textContent=Math.round(scoreZoom*100)+'%';
  el.style.display='block';
  // Anchored to the score pane's top-right corner, which sits in a different
  // place in portrait than in the landscape two-column grid.
  if(wrap){
    const r=wrap.getBoundingClientRect();
    el.style.left=Math.round(r.right-el.offsetWidth-10)+'px';
    el.style.top=Math.round(r.top+8)+'px';
  }
  clearTimeout(_zoomBadgeTimer);
  _zoomBadgeTimer=setTimeout(()=>{ el.style.display='none'; },1100);
}

(function initPinch(){
  const wrap=document.getElementById('score-wrap');
  if(!wrap)return;
  wrap.addEventListener('touchstart',e=>{
    if(e.touches.length===2){
      // Claim the gesture here. touch-action:pan-x pan-y stops the browser
      // page-zooming, but it still treats two fingers as a pan and will
      // swallow the rest of the moves unless the sequence is cancelled at
      // its start — which is what leaves a pinch applying only its first
      // increment and then dying.
      e.preventDefault();
      _pinch={d:touchDist(e.touches), z:scoreZoom, target:0, mid:touchMid(e.touches)};
      selectedNoteSuppressed=true;   // a two-finger gesture is not a note tap
    }
  },{passive:false});
  wrap.addEventListener('touchmove',e=>{
    if(!_pinch||e.touches.length!==2)return;
    e.preventDefault();
    // Keep only the newest target and let the frame apply that. Capturing the
    // value in the scheduled callback instead would pin the zoom to whichever
    // move happened to win the race and silently drop the rest of the gesture,
    // so a big spread would land far short of where the fingers went.
    _pinch.target=_pinch.z*(touchDist(e.touches)/_pinch.d);
    _pinch.mid=touchMid(e.touches);
    if(_zoomRaf)return;
    _zoomRaf=requestAnimationFrame(()=>{
      _zoomRaf=0;
      if(_pinch) setScoreZoom(_pinch.target,_pinch.mid);
    });
  },{passive:false});
  const end=e=>{
    if(_pinch&&(!e.touches||e.touches.length<2)){
      // Settle on where the fingers actually finished — a pending frame that
      // fires after this would otherwise be discarded mid-gesture.
      const t=_pinch.target, m=_pinch.mid;
      _pinch=null;
      if(t) setScoreZoom(t,m);
      // Let the tap handler run again only after the fingers are fully off,
      // or lifting one finger from a pinch would drop a cursor.
      setTimeout(()=>{ selectedNoteSuppressed=false; },80);
    }
  };
  // Bound on document, not just the staff: a finger that drifts off the score
  // before lifting ends the gesture somewhere else entirely, and if we miss
  // that the tap handler would stay suppressed and the score would go dead to
  // touch until reload.
  wrap.addEventListener('touchend',end);
  wrap.addEventListener('touchcancel',end);
  document.addEventListener('touchend',end,true);
  document.addEventListener('touchcancel',end,true);
  // Last-resort release. Nothing should reach this, but "the score stopped
  // responding to taps" is too costly a failure to leave to event bookkeeping.
  setInterval(()=>{
    if(selectedNoteSuppressed&&!_pinch) selectedNoteSuppressed=false;
  },1500);
  // Trackpad and mouse: ctrl/⌘ + wheel is the usual convention for zoom.
  wrap.addEventListener('wheel',e=>{
    if(!(e.ctrlKey||e.metaKey))return;
    e.preventDefault();
    setScoreZoom(scoreZoom*(e.deltaY<0?1.1:1/1.1),{x:e.clientX,y:e.clientY});
  },{passive:false});
})();

// Keep the note just written visible — scroll the staff view only if it's
// currently out of frame, so composing never requires manually scrolling right.
function scrollToNoteEnd(partIdx){
  const wrap=document.getElementById('score-wrap');
  const cands=notePositions.filter(p=>p.partIdx===partIdx);
  if(!cands.length)return;
  const last=cands[cands.length-1];
  const margin=90;
  if(last.x+margin>wrap.scrollLeft+wrap.clientWidth || last.x<wrap.scrollLeft){
    wrap.scrollTo({left:Math.max(0,last.x+margin-wrap.clientWidth),top:wrap.scrollTop,behavior:SCROLL_BEHAVIOR});
  }
}

// Follows the currently-playing measure during playback (see the schedule
// calls in playScore()) — always scrolls, unlike scrollToNoteEnd's "only if
// offscreen" check, since during playback the view should actively track.
function scrollToMeasure(mi){
  const wrap=document.getElementById('score-wrap');
  const tx=measureXs[mi];
  if(tx==null)return;
  wrap.scrollTo({left:Math.max(0,tx-30),top:wrap.scrollTop,behavior:SCROLL_BEHAVIOR});
}

// ── Playhead ────────────────────────────────────────────
// Playback scrolled the staff and marked nothing, so in a dense bar there was
// no way to tell where you were. This sweeps a line across the bar being
// played, driven by rAF against the transport clock rather than by scheduling
// an event per note.
let _phRaf=0, _phPlan=null;
function ensurePlayhead(){
  const div=document.getElementById('score-div');
  if(!div) return null;
  let ph=document.getElementById('score-playhead');
  if(!ph){ ph=document.createElement('div'); ph.id='score-playhead'; div.appendChild(ph); }
  return ph;
}
// plan: [{mi, startSec, endSec}] in playback order.
function startPlayhead(plan,offsetSec){
  _phPlan={plan,offset:offsetSec||0};
  const ph=ensurePlayhead(); if(!ph)return;
  ph.style.display='block';
  const step=()=>{
    if(!playing||!_phPlan){ stopPlayhead(); return; }
    const now=Tone.getTransport().seconds+_phPlan.offset;
    const seg=_phPlan.plan.find(s=>now>=s.startSec&&now<s.endSec);
    if(seg){
      const x0=measureXs[seg.mi], w=measureWs[seg.mi]||0;
      if(x0!=null){
        const frac=Math.max(0,Math.min(1,(now-seg.startSec)/Math.max(.001,seg.endSec-seg.startSec)));
        ph.style.transform='translateX('+(x0+w*frac)+'px)';
        // Same staff band the caret uses: VexFlow starts the 5 lines ~34px
        // below the stave's y, and each part sits PG below the one above.
        ph.style.top=((TP+34)*scoreZoom)+'px';
        ph.style.height=(((parts.length-1)*PG+52)*scoreZoom)+'px';
      }
    }
    _phRaf=requestAnimationFrame(step);
  };
  cancelAnimationFrame(_phRaf);
  _phRaf=requestAnimationFrame(step);
}
function stopPlayhead(){
  cancelAnimationFrame(_phRaf); _phRaf=0; _phPlan=null;
  const ph=document.getElementById('score-playhead');
  if(ph) ph.style.display='none';
}

// 'part:note' -> every note under the same beam, for flipping them together.
const beamMates=new Map();
// clefs: one bar of clefLayout().
function drawVoice(ctx,stave,noteData,mw,VF,partIdx,partOffset,clefs,part,ts,mi){
  const hl=rangeHighlight();
  const{StaveNote,Voice,Formatter,Accidental,Beam,Annotation,Articulation,Dot,Tremolo,Ornament,GraceNote,GraceNoteGroup,RepeatNote,Tuplet,ClefNote}=VF;
  if(!noteData.length)return[];
  // Drum music is written stems up, whatever the height (VexFlow would turn a high cymbal's
  // stem down).
  const inst=part&&IMAP[part.instId], kitPart=!!inst?.drumset, stemsUp=!!inst&&(kitPart||inst.unpitched||inst.pitchedDrum);
  const midClefs={};
  let vfNotes, clef=clefs.open;
  try{
    vfNotes=noteData.map((n,li)=>{
      const globalIdx=(n.srcIdx!=null)?n.srcIdx:partOffset+li;
      // A measure-repeat marker replaces the whole measure with one glyph —
      // give it a 'w' duration so it fills the voice like a full measure would.
      if(clefs.at[li]){ clef=clefs.at[li]; midClefs[li]=new ClefNote(clef,'small'); }
      if(n.repeatBars) return new RepeatNote(n.repeatBars,{duration:'w'});
      const isSelected=selectedNote&&selectedNote.partIdx===partIdx&&selectedNote.noteIdx===globalIdx;
      const inRange=!!(hl&&hl.keys.has(partIdx+':'+globalIdx));
      // clef must be passed explicitly — VexFlow's StaveNote silently defaults
      // to treble-clef line positions otherwise, mispositioning every note on
      // a non-treble stave even though the stave itself draws the right clef.
      // 't<N>' (our tuplet marker) isn't a VexFlow duration token, so strip it here.
      // Written pitch for a transposing part; the stored spelling otherwise.
      const disp=part?displayKeys(n,part,mi):{keys:n.keys,vfAccs:n.vfAccs};
      // On a drum set staff, cymbals and hi-hats are written with x noteheads (DRUM_X_POS).
      let keys=n.rest?[REST_KEY[clef]||'b/4']:disp.keys;
      if(kitPart && !n.rest) keys=keys.map((k,i)=>DRUM_X_POS.has((n.midiVals||[])[i])?k+'/x2':k);
      const sn=new StaveNote({keys,duration:stripTuplet(n.dur),clef,...(n.rest||stemsUp?{stem_direction:1}:{auto_stem:true})});
      const one=isSelected&&selectedNote.pitchIdx!=null&&!n.rest&&keys.length>1;
      if(one){
        // One note of a chord picked out: only its head lights up.
        try{sn.setKeyStyle(selectedNote.pitchIdx,{fillStyle:'#2980b9',strokeStyle:'#2980b9'});}catch(e){}
      } else if(isSelected) sn.setStyle({fillStyle:'#2980b9',strokeStyle:'#2980b9'});
      else if(inRange) sn.setStyle({fillStyle:hl.color,strokeStyle:hl.color});
      const accs=disp.vfAccs||[];
      accs.forEach((acc,i)=>{if(acc)try{sn.addModifier(new Accidental(acc),i);}catch(e){};});
      if(n.dur.includes('d'))try{Dot.buildAndAttach([sn],{all:true});}catch(e){}
      if(n.lyric)try{const a=new Annotation(n.lyric);a.setVerticalJustification(Annotation.VerticalJustify.BOTTOM);a.setFont({family:'Arial',size:9});sn.addModifier(a,0);}catch(e){}
      if(n.sticking)try{const a=new Annotation(n.sticking);a.setVerticalJustification(Annotation.VerticalJustify.BOTTOM);a.setFont({family:'Arial',size:9,weight:'bold'});sn.addModifier(a,0);}catch(e){}
      if(n.dyn)try{const a=new Annotation(n.dyn);a.setVerticalJustification(Annotation.VerticalJustify.BOTTOM);a.setFont({family:'serif',size:10,style:'italic bold'});sn.addModifier(a,0);}catch(e){}
      (n.arts||[]).forEach(a=>{
        if(a==='tr')try{const ann=new Annotation('tr');ann.setFont({family:'serif',size:10,style:'italic'});sn.addModifier(ann,0);}catch(e){}
        else try{sn.addModifier(new Articulation(a),0);}catch(e){}
      });
      if(n.rud){
        try{
          if(n.rud==='trem1')sn.addModifier(new Tremolo(1),0);
          else if(n.rud==='trem2')sn.addModifier(new Tremolo(2),0);
          else if(n.rud==='trem3')sn.addModifier(new Tremolo(3),0);
          else if(n.rud==='buzz'){const ann=new Annotation('Z');ann.setFont({family:'serif',size:15,style:'bold'});ann.setVerticalJustification(Annotation.VerticalJustify.TOP);sn.addModifier(ann,0);}
          else if(n.rud==='press')sn.addModifier(new Ornament('mordent_inverted'),0);
        }catch(e){}
      }
      if(n.grace&&n.grace.length){
        try{
          const gSemis=part?writtenSemis(part):0;
          const gScale=part?partScale(part,mi):null;
          const gFlat=part?partFifths(part,mi)<0:false;
          const gns=n.grace.map(g=>{
            let gKeys=g.keys, gAcc=g.vfAcc;
            if(gSemis&&g.midi!=null){
              const sp=spellInScale(g.midi+gSemis,gScale,gFlat);
              gKeys=[sp.name+'/'+sp.oct]; gAcc=sp.vfAcc;
            }
            const gn=new GraceNote({keys:gKeys,duration:g.dur,slash:true,clef});
            if(gAcc)try{gn.addModifier(new Accidental(gAcc),0);}catch(e){}
            return gn;
          });
          const grp=new GraceNoteGroup(gns,false);
          if(gns.length>1)grp.beamNotes();
          sn.addModifier(grp,0);
        }catch(e){}
      }
      return sn;
    });
  }catch(e){console.warn('Note create:',e.message);return[];}

  // Tuplets: consecutive runs of exactly N equal notes sharing the same tuplet size
  // (set via the N-tuplet toggle/stepper) become one bracketed group; a run of mixed
  // lengths (a quarter and an eighth in a triplet) closes where its time comes out even. Must
  // happen before addTickables() below — Tuplet() rewrites each note's tick
  // duration to the N:notesOccupied ratio, which the Voice/Formatter then
  // relies on for layout.
  const tuplets=[];
  try{
    let ti=0;
    while(ti<noteData.length){
      const num=noteData[ti].repeatBars?0:tupletNumOf(noteData[ti].dur);
      if(num){
        let tj=ti;
        const member=k=>k<noteData.length && !noteData[k].repeatBars && tupletNumOf(noteData[k].dur)===num;
        const len=k=>durBeats(noteData[k].dur);
        while(member(tj) && (tj-ti)<num) tj++;
        let whole=tj-ti===num;
        for(let k=ti+1;whole&&k<tj;k++) if(Math.abs(len(k)-len(ti))>1e-6) whole=false;
        if(!whole){
          let sum=0, k=ti;
          while(member(k)){ sum+=len(k++); if(Math.abs(sum*4-Math.round(sum*4))<1e-4){ tj=k; whole=true; break; } }
        }
        // VexFlow 4's Tuplet options are snake_case (num_notes/notes_occupied);
        // camelCase is silently ignored and falls back to a default 2:notes_occupied
        // ratio, so this must match exactly.
        if(whole) tuplets.push(new Tuplet(vfNotes.slice(ti,tj),{num_notes:num,notes_occupied:tupletOccupied(num)}));
        ti=tj;
      } else ti++;
    }
  }catch(e){console.warn('Tuplet:',e.message);}

  try{
    const vts=ts||currentTimeSig;
    const voice=new Voice({numBeats:vts.vfB,beatValue:vts.vfV}).setMode(2);
    voice.addTickables(vfNotes.flatMap((v,li)=>midClefs[li]?[midClefs[li],v]:[v]));
    // Beams first: they settle which way the stems go, which the marks and the spacing need.
    // It gets the whole bar, not just the short notes, or it counts the beats wrong and
    // beams two eighths across the quarter between them.
    let beams=noteData.some(n=>n.repeatBars)?[]:Beam.generateBeams(vfNotes,{groups:Beam.getDefaultBeamGroups(vts.sig),...(stemsUp?{stem_direction:1}:{})});
    const beamed=new Set();
    beams=beams.map(b=>{
      const own=b.getNotes(), lis=own.map(v=>vfNotes.indexOf(v)), ids=[...new Set(lis.map(li=>noteData[li].srcIdx))];
      lis.forEach(li=>beamed.add(li)); ids.forEach(i=>beamMates.set(partIdx+':'+i,ids));
      if(!lis.some(li=>noteData[li].flip)) return b;
      const way=-own[0].getStemDirection();
      own.forEach(v=>v.setStemDirection(way));
      return new Beam(own);
    });
    noteData.forEach((n,li)=>{ if(n.flip&&!n.rest&&!beamed.has(li)) vfNotes[li].setStemDirection(-vfNotes[li].getStemDirection()); });
    // Staccato, accent and tenuto sit at the notehead; the rest stay above the staff.
    vfNotes.forEach((v,li)=>{ if(!noteData[li].rest&&!noteData[li].repeatBars) v.getModifiers().forEach(m=>{
      if(m.getCategory()==='Articulation'&&['a.','a>','a-'].includes(m.type)) m.setPosition(v.getStemDirection()>0?4:3); }); });
    // Width actually available to notes: the stave's own width less whatever
    // the clef/key/time signatures and any begin-repeat consumed on the left,
    // less a little breathing room before the barline.
    const leftUsed=Math.max(0,stave.getNoteStartX()-stave.getX());
    new Formatter().joinVoices([voice]).format([voice],Math.max(60,mw-leftUsed-26-(clefs.end?CLEF_PX:0)));
    voice.draw(ctx,stave);
    beams.forEach(b=>b.setContext(ctx).draw());
    tuplets.forEach(t=>{ try{ t.setContext(ctx).draw(); }catch(e){} });
    vfNotes.forEach((vn,li)=>{
      try{
        const nx=vn.getAbsoluteX();
        const bb=vn.getBoundingBox?.();
        notePositions.push({partIdx,noteIdx:(noteData[li]&&noteData[li].srcIdx!=null)?noteData[li].srcIdx:partOffset+li,x:nx,y:bb?bb.y:0,h:bb?bb.h:80});
      }catch(ex){}
    });
  }catch(e){console.warn('Voice draw:',e.message);}
  return vfNotes;
}
