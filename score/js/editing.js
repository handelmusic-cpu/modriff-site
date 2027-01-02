// ═══════════════════════════════════════════════════════════════════════
// mõdStäff — Note entry, undo/redo, and editing the selected note
// ═══════════════════════════════════════════════════════════════════════
// Part of a single shared script, split across files so a change to one
// concern is not a change inside a five-thousand-line file. These load as
// ordinary scripts, in the order index.html lists them, and share one global
// scope exactly as they did when they were one block — see js/README.md for
// why it is not ES modules.

// ═══════════════════════════════════════════════════════
// Note entry
// ═══════════════════════════════════════════════════════
function buildDur(rest=false){return composeDur(selDur,dotted,tupletMode?tupletN:0,rest);}
function grabPending(){
  return{
    lyric:document.getElementById('lyric-inp').value.trim()||null,
    dyn:pendingDyn,arts:pendingArts.slice(),tempo:null,rud:pendingRud,sticking:pendingSticking,
    grace:pendingGraceNotes.map(g=>({keys:[g.name+'/'+g.oct],dur:g.dur,vfAcc:g.vfAcc??g.acc}))
  };
}

// Inserts a note into the active part at the cursor: after the selected note,
// at a gap caret, or appended at the end. Advances the cursor — after an
// insert relative to a selection/gap it selects the new note so consecutive
// taps build forward; a plain append stays in append mode (cursor at the end).
function insertNoteAtCursor(noteObj){
  // Re-enter a pitch or MIDI chord on a rest without inserting any time. Right after
  // one is filled, the next pitch goes on into the rest that follows it, so a deleted
  // passage can be played back in note by note.
  const mine=parts[apIdx].notes, pitched=!noteObj.rest && !noteObj.repeatBars;
  if(pitched && selectedNote?.partIdx===apIdx && selectedNote.filled && mine[selectedNote.noteIdx+1]?.rest)
    selectedNote={partIdx:apIdx,noteIdx:selectedNote.noteIdx+1};
  const slot=selectedNote?.partIdx===apIdx && mine[selectedNote.noteIdx];
  if(slot?.rest && pitched){
    noteObj.dur=slot.dur.replace(/r$/,'');
    noteObj.tempo??=slot.tempo;
    noteObj.dyn??=slot.dyn;
    mine[selectedNote.noteIdx]=noteObj;
    // Filling the last event is back to plain writing: the next pitch appends, and a
    // length tapped now is for that next note rather than this one.
    selectedNote=selectedNote.noteIdx<mine.length-1 ? {partIdx:apIdx,noteIdx:selectedNote.noteIdx,filled:true} : null;
    updateSelectionUI();
    return;
  }
  collapseRangeToCursor();
  const notes=parts[apIdx].notes;
  let pos, fromCursor;
  if(selectedNote && selectedNote.partIdx===apIdx){ pos=Math.min(selectedNote.noteIdx+1,notes.length); fromCursor=true; }
  else if(caretGap && caretGap.partIdx===apIdx){ pos=Math.min(caretGap.index,notes.length); fromCursor=true; }
  else { pos=notes.length; fromCursor=false; }
  const shift=pos<notes.length?{from:partTimeline(apIdx)[pos].start,by:noteBeats(noteObj,0)}:null;
  spliceNotes(parts[apIdx],pos,0,[noteObj]);
  if(shift) shiftClefs(parts[apIdx],shift.from,shift.from,shift.by);
  if(pos===notes.length-1){
    // At the end of the staff there is nothing to insert before: plain writing.
    selectedNote=null; caretGap=null;
    if(fromCursor) updateSelectionUI();
  }
  else if(fromCursor && noteObj.rest){
    // The next pitch should follow an intentionally inserted rest. Only
    // selecting a rest or deleting a note makes it a replacement target.
    selectedNote=null; caretGap={partIdx:apIdx,index:pos+1};
    updateSelectionUI();
  }
  else if(fromCursor){ selectedNote={partIdx:apIdx,noteIdx:pos}; caretGap=null; }
  else { selectedNote=null; caretGap=null; }
  // Tuplet mode groups exactly N notes — auto-exit once N are entered so it
  // doesn't linger and silently tuplet-ize everything after, the same trap
  // chord build mode used to leave people stuck in.
  if(tupletMode && noteObj.dur && tupletNumOf(noteObj.dur)){
    tupletCount++;
    if(tupletCount>=tupletN){ tupletMode=false; tupletCount=0; refreshDurRow(); }
  }
}
// Keep the note just entered/edited in view: scroll to the selected note if
// one is set (mid-phrase insert), otherwise to the end (append mode).
function scrollAfterEntry(){
  const idx=selectedNote?.partIdx===apIdx ? selectedNote.noteIdx
    : caretGap?.partIdx===apIdx ? caretGap.index-1 : -1;
  if(idx>=0){
    const pos=notePositions.find(p=>p.partIdx===apIdx && p.noteIdx===idx);
    const wrap=document.getElementById('score-wrap');
    if(pos && (pos.x>wrap.scrollLeft+wrap.clientWidth-40 || pos.x<wrap.scrollLeft+40)){
      wrap.scrollTo({left:Math.max(0,pos.x-wrap.clientWidth/2),top:wrap.scrollTop,behavior:SCROLL_BEHAVIOR});
      return;
    }
    if(pos) return;
  }
  scrollToNoteEnd(apIdx);
}

// Single-line percussion (Snare, Bass Drum) has no real pitch to choose —
// every hit renders at the same fixed spot on the one visible line,
// regardless of entry path (grid button, MIDI keyboard, etc).
const SINGLE_LINE_KEY={name:'B',acc:null,oct:4};
// (name, acc, oct) arrive as the pitch the user is *reading* — which on a
// transposing part in written view is a tone or a sixth away from the pitch
// that sounds. Everything stored below is concert.
function enterPitch(name, acc, oct, vfAcc){
  const activeInst=IMAP[parts[apIdx]?.instId]||IMAP.piano;
  if(activeInst.staffLines===1){ ({name,acc,oct}=SINGLE_LINE_KEY); vfAcc=null; }
  const semis=writtenSemis(parts[apIdx]);
  const midi=noteToMidi(name,acc,oct)-semis;
  if(semis){ const sp=spellConcert(midi,editMeasureIndex()); name=sp.name; oct=sp.oct; acc=sp.acc; vfAcc=sp.vfAcc; }
  auditionPreview([midi], parts[apIdx]?.instId);
  if(chordBuildMode){
    pendingChordNotes.push({name,acc,oct,midi,vfAcc});
    updatePendingDisplay();
    return;
  }
  if(graceMode){
    pendingGraceNotes.push({name,acc,oct,midi,vfAcc,dur:graceDur});
    updateGracePendingDisplay();
    return;
  }
  const {lyric,dyn,arts,tempo,rud,grace,sticking}=grabPending();
  insertNoteAtCursor({keys:[name+'/'+oct],dur:buildDur(),vfAccs:[vfAcc],midiVals:[midi],rest:false,lyric,dyn,arts,tempo,rud,grace,sticking});
  pendingGraceNotes=[];updateGracePendingDisplay();
  render();scrollAfterEntry();
}

// Anchor for octave placement: the last real note entered in this part, or
// (if the part is still empty) the instrument's idiomatic default register.
function getEntryAnchorMidi(part){
  const at=selectedNote?.partIdx===apIdx ? selectedNote.noteIdx+1
    : caretGap?.partIdx===apIdx ? caretGap.index : part.notes.length;
  const pitched=n=>n&&!n.rest&&n.midiVals?.length;
  for(let i=at-1;i>=0;i--) if(pitched(part.notes[i]))return part.notes[i].midiVals.at(-1);
  for(let i=at;i<part.notes.length;i++) if(pitched(part.notes[i]))return part.notes[i].midiVals.at(-1);
  const inst=IMAP[part.instId]||IMAP.piano;
  return noteToMidi('C',null,inst.defaultOct??4);
}
// Picks whichever octave (anchor's octave, or one above/below) puts (name,acc)
// closest in pitch to the anchor — e.g. anchor=B4, next letter C -> C5, not C4.
function nearestOctaveMidi(name,acc,anchorMidi){
  const anchorOct=Math.floor(anchorMidi/12)-1;
  let bestOct=anchorOct,bestDist=Infinity;
  for(let o=anchorOct-1;o<=anchorOct+1;o++){
    const d=Math.abs(noteToMidi(name,acc,o)-anchorMidi);
    if(d<bestDist){bestDist=d;bestOct=o;}
  }
  return bestOct;
}
function relabelNoteButtons(){
  // The letters follow the active part's *written* key, so on a B♭ trumpet in
  // written view the button marked D is the D that appears on the staff.
  const scale=partScale(parts[apIdx],editMeasureIndex());
  const glyph={'#':'♯','b':'♭','##':'𝄪','bb':'𝄫'};
  // NOTE: the hidden single-line "Hit" button also carries class `np`, so this
  // selection includes an 8th element with no scale degree. Guarding on
  // kd.scale[i] is essential — without it the destructure below threw at boot
  // and aborted the whole boot sequence before initProjects()/render() ran,
  // which is what silently broke autosave persistence AND made imported music
  // never display on screen. Do not remove this guard.
  document.querySelectorAll('#note-grid .np').forEach((b,i)=>{
    const sc=scale[i]; if(!sc)return;
    const [name,acc]=sc;
    b.textContent=name+(glyph[acc]||'');
  });
}
function handleScaleBtn(deg){
  const part=parts[apIdx];
  const scale=partScale(part,editMeasureIndex());
  const sc=scale[deg]; if(!sc)return;
  const [letter, scaleAcc]=sc;
  let acc, vfAcc;
  if(selAcc==='key'){ acc=scaleAcc; vfAcc=null; }        // key sig draws it
  else if(selAcc==='n'){ acc=null; vfAcc='n'; }            // force natural
  else { acc=selAcc; vfAcc=selAcc; }                       // #, b, ##, bb
  // The anchor is a sounding pitch; the octave search happens in the register
  // the player is reading, so it must be shifted to match.
  const anchor=getEntryAnchorMidi(part)+writtenSemis(part);
  const oct=nearestOctaveMidi(letter,acc,anchor)+selOct;
  enterPitch(letter, acc, oct, vfAcc);
}
// Computer-keyboard letter entry (Sibelius-style): pressing A–G enters that
// pitch letter, taking the key signature's accidental for it (every letter maps
// to exactly one degree of a 7-note diatonic scale). Routes through the same
// path as the on-screen letter buttons so accidental overrides & octave anchor
// all apply identically.
function enterLetterKey(letter){
  let deg=partScale(parts[apIdx],editMeasureIndex()).findIndex(s=>s[0]===letter);
  if(deg<0) deg=0;
  handleScaleBtn(deg);
}
// With no selection, erase the preceding event at the caret or the end.
function deleteLastNote(){
  const arr=parts[apIdx].notes;
  const end=caretGap?.partIdx===apIdx ? caretGap.index : arr.length;
  if(end<1||end>arr.length)return;
  selectedNote={partIdx:apIdx,noteIdx:end-1};
  caretGap=null;
  if(arr[end-1].rest && end<arr.length){ render(); updateSelectionUI(); scrollAfterEntry(); return; }
  removeSelected();
}
// Backspace held down keeps erasing leftwards: pressed again on the rest it just left, it
// steps to the event before and silences that. On a rest you picked yourself it is Delete.
function eraseBack(){
  const {partIdx,noteIdx,erased}=selectedNote||{};
  if(erased && noteIdx>0){
    selectedNote={partIdx,noteIdx:noteIdx-1};
    if(!parts[partIdx].notes[noteIdx-1].rest){ removeSelected(); return; }
    selectedNote.erased=true;
    render(); updateSelectionUI(); scrollAfterEntry();
    return;
  }
  removeSelected();
}
// Arrow-key navigation: move the selection to the previous/next note in the
// active part (starting from an end if nothing is selected yet).
function moveSelection(dir){
  const arr=parts[apIdx].notes;
  if(!arr.length) return;
  let idx=(selectedNote && selectedNote.partIdx===apIdx) ? selectedNote.noteIdx+dir
    : caretGap?.partIdx===apIdx ? caretGap.index-(dir<0?1:0) : (dir>0?0:arr.length-1);
  idx=Math.max(0,Math.min(arr.length-1,idx));
  selectedNote={partIdx:apIdx,noteIdx:idx}; caretGap=null;
  render(); updateSelectionUI(); scrollAfterEntry();
}

function addRest(){
  const p=parts[apIdx];
  const clef=p.clef||(IMAP[p.instId]?.clef)||'treble';
  const rk=clef==='bass'?'d/3':'b/4';
  insertNoteAtCursor({keys:[rk],dur:buildDur(true),vfAccs:[null],midiVals:[],rest:true,lyric:null,dyn:null,arts:[],tempo:null,rud:null,grace:[],sticking:null});
  render();scrollAfterEntry();
}

// ═══════════════════════════════════════════════════════
// Undo / redo — snapshot-based history
// ═══════════════════════════════════════════════════════
// Rather than instrument every mutating action, we record the serialized
// document state after each change (render() already runs once per action and
// calls maybeRecordHistory below). Consecutive identical states are skipped, so
// selection-only changes — which aren't serialized — never create an entry.
//
// A flat cap of 100 entries is the wrong unit: at ~200 KB per snapshot for a
// long piece that is 20 MB of strings held on a phone. The cap is on total
// bytes instead, so a short song keeps a deep history and a long one keeps a
// shallower one, which is the trade anyone would make.
const HISTORY_MAX=100;
const HISTORY_MAX_BYTES=4*1024*1024;
let history=[], histIndex=-1, historyLocked=false, historyBytes=0;
// serializeProject() deep-clones and then the caller stringifies the clone,
// so recording one history entry walked the whole score three times. History
// only ever needs the text, and the text can be produced from the live objects
// in one pass.
function currentStateStr(){ return JSON.stringify(projectShape()); }
// Start a fresh timeline for a newly loaded/created/imported song.
function resetHistory(){
  const s=currentStateStr();
  history=[s]; histIndex=0; historyBytes=s.length;
  updateUndoRedoButtons();
}
function maybeRecordHistory(){
  if(historyLocked) return;
  const s=currentStateStr();
  if(history[histIndex]===s) return;          // nothing actually changed
  for(let i=histIndex+1;i<history.length;i++) historyBytes-=history[i].length;
  history=history.slice(0,histIndex+1);        // drop any redo tail
  history.push(s); historyBytes+=s.length;
  while(history.length>1 && (history.length>HISTORY_MAX+1 || historyBytes>HISTORY_MAX_BYTES)){
    historyBytes-=history[0].length;
    history.shift();
  }
  histIndex=history.length-1;
  updateUndoRedoButtons();
}
// Apply a stored snapshot without recording it as a new change.
function applyHistoryState(s){
  historyLocked=true;
  try{ applyProject(JSON.parse(s)); }
  finally{ historyLocked=false; }
  updateUndoRedoButtons();
}
function undo(){
  if(histIndex<=0) return;
  histIndex--; applyHistoryState(history[histIndex]);
}
function redo(){
  if(histIndex>=history.length-1) return;
  histIndex++; applyHistoryState(history[histIndex]);
}
function updateUndoRedoButtons(){
  const u=document.getElementById('undo-btn'), r=document.getElementById('redo-btn');
  if(u) u.disabled = histIndex<=0;
  if(r) r.disabled = histIndex>=history.length-1;
}
async function clearAll(){
  if(!parts.some(p=>p.notes.length))return;
  if(!await sheetConfirm('Clear this song?','Every note in every part is removed. Undo will still bring it back.','Clear all',true))return;
  parts.forEach(p=>{p.notes=[];p.hairpins=[];p.slurs=[];p.clefs=[];});
  selectedNote=null; caretGap=null;
  render();
}

// ═══════════════════════════════════════════════════════
// Note selection & editing
// ═══════════════════════════════════════════════════════
// Everything for editing the selected note lives in the one bar above the
// staff. It used to be duplicated into a panel in the side rail as well,
// which meant two places to look and two to keep in sync.
// Whatever becomes highlighted is heard, however it got there: a tap, the arrow keys, a
// passage growing, one note picked out of a chord. Every path ends in updateSelectionUI.
let _heardSel='';
function hearSelection(){
  const s=selectedNote||(rangeSel&&!rangeSel.all&&!caretGap?rangeSel.head:null);
  const key=s?[s.partIdx,s.noteIdx,s.pitchIdx??''].join(':'):'';
  if(key===_heardSel) return;
  _heardSel=key;
  const n=s&&parts[s.partIdx]?.notes[s.noteIdx];
  if(!n||n.rest||!(n.midiVals||[]).length||_justHeard||playing||historyLocked) return;
  auditionPreview(s.pitchIdx!=null&&n.midiVals[s.pitchIdx]!=null?[n.midiVals[s.pitchIdx]]:n.midiVals, parts[s.partIdx].instId, s.partIdx);
}
function updateSelectionUI(){
  const qe=document.getElementById('quick-edit-bar');
  // A single note or a caret replaces a passage; clearing it here (not just
  // ignoring it) means it cannot wake up again after the note is deleted.
  if(selectedNote||caretGap) rangeSel=null;
  hearSelection();
  const heads=document.getElementById('qe-heads'); if(heads) heads.innerHTML='';
  const r=getRange();
  qe.classList.toggle('range',!!r);
  syncIntervalRows(!!(selectedNote||r));
  if(r){
    qe.style.display='flex';
    const staves=r.members.length;
    document.getElementById('qe-label').textContent=r.count+(r.count===1?' note':' notes')+(staves>1?' · '+staves+' staves':'');
    document.querySelectorAll('.qe-pitch-btn').forEach(b=>b.style.display='');
    refreshDurRow(); syncEditorsToSelection(); announceSelection();
    return;
  }
  if(!selectedNote){qe.style.display='none';refreshDurRow();syncEditorsToSelection();announceSelection();return;}
  const n=parts[selectedNote.partIdx]?.notes[selectedNote.noteIdx];
  if(!n){qe.style.display='none';refreshDurRow();syncEditorsToSelection();announceSelection();return;}
  // A chord shows its notes as chips, highest first as on the staff, so one can
  // be picked out: the pitch buttons then move that note alone.
  const nk=n.rest?0:(n.midiVals||[]).length;
  if(selectedNote.pitchIdx!=null && (nk<2 || selectedNote.pitchIdx>=nk)) delete selectedNote.pitchIdx;
  let label;
  if(n.rest) label='Rest · tap pitch';
  else if(nk>1){
    label='Chord';
    const mk=(text,idx)=>{
      const b=document.createElement('button');
      b.className='chip'+((selectedNote.pitchIdx==null?idx==null:selectedNote.pitchIdx===idx)?' on2':'');
      b.textContent=text; b.title=idx==null?'Select the whole chord':'Select just this note';
      b.onclick=()=>{ if(idx==null) delete selectedNote.pitchIdx; else selectedNote.pitchIdx=idx; render(); updateSelectionUI(); };
      heads.appendChild(b);
    };
    mk('All',null);
    for(let i=nk-1;i>=0;i--) mk(pitchLabel(n,i),i);
  } else label=pitchLabel(n,0);
  qe.style.display='flex';
  document.getElementById('qe-label').textContent=label;
  document.querySelectorAll('.qe-pitch-btn').forEach(b=>b.style.display=n.rest?'none':'');
  refreshDurRow();
  syncEditorsToSelection();
  announceSelection();
}
// "F♯4": the letter and octave the note is written on, with whatever accidental
// takes it to the pitch that sounds. Read off the pitch itself, so a note the key
// signature sharpens still says so.
function pitchLabel(n,i){
  const k=(n.keys||[])[i], m=(n.midiVals||[])[i];
  if(!k) return '';
  const [name,oct]=k.split('/');
  if(m==null) return name+oct;
  const d=m-noteToMidi(name[0].toUpperCase()+name.slice(1),null,parseInt(oct));
  const glyph=d===0?'':d===1?'♯':d===-1?'♭':d===2?'𝄪':d===-2?'𝄫':(d>0?'+':'')+d;
  return name.toUpperCase()+glyph+oct;
}

// ── Saying the music out loud ───────────────────────────
// Every control got an accessible name, and the music they operate on stayed a
// bare SVG — so a blind musician could work every button and never learn what
// had been written. These turn the score into something that can be read.
const DUR_WORDS={w:'whole note',h:'half note',q:'quarter note','8':'eighth note','16':'sixteenth note','32':'thirty-second note'};
const ACC_WORDS={'#':' sharp','b':' flat','n':' natural','##':' double sharp','bb':' double flat'};
const ART_WORDS={'a.':'staccato','a>':'accent','a-':'tenuto','a^':'marcato','ao':'fermata','a+':'stopped','tr':'trill'};
// "C sharp 4" rather than "C#/4" — screen readers say the punctuation.
function speakPitch(key,acc){
  const [name,oct]=String(key||'').split('/');
  return name+(acc&&ACC_WORDS[acc]?ACC_WORDS[acc]:'')+' '+oct;
}
function describeNote(n,part,mi){
  if(!n) return '';
  const d=decomposeDur(n.dur);
  const bits=[];
  if(n.repeatBars) return 'repeat of the previous '+(n.repeatBars>1?n.repeatBars+' bars':'bar');
  const dur=(d.dot?'dotted ':'')+(DUR_WORDS[d.base]||'note')+(d.tupN?', '+d.tupN+' in the time of '+tupletOccupied(d.tupN):'');
  if(n.rest){ bits.push(dur.replace('note','rest')); }
  else{
    const disp=part?displayKeys(n,part,mi):{keys:n.keys,vfAccs:n.vfAccs};
    const pitches=(disp.keys||[]).map((k,i)=>speakPitch(k,(disp.vfAccs||[])[i]));
    bits.push((pitches.length>1?'chord, ':'')+pitches.join(', '));
    bits.push(dur);
  }
  if(n.dyn) bits.push(n.dyn);
  (n.arts||[]).forEach(a=>{ if(ART_WORDS[a]) bits.push(ART_WORDS[a]); });
  if(n.tie) bits.push('tied');
  if(n.lyric) bits.push('lyric '+n.lyric);
  if(n.sticking) bits.push('stick '+(n.sticking==='R'?'right':'left'));
  return bits.join(', ');
}
// Where a note sits, counted the way a musician would say it.
function positionOfNote(partIdx,noteIdx){
  const notes=parts[partIdx]?.notes||[];
  let mi=0,beats=0,BMAX=beatsAt(0);
  for(let i=0;i<noteIdx&&i<notes.length;i++){
    beats+=noteBeats(notes[i],mi);
    if(beats>=BMAX-.001){ mi++; beats=0; BMAX=beatsAt(mi); }
  }
  return {measure:mi+1, beat:Math.round((beats+1)*100)/100};
}
function announceSelection(){
  const live=document.getElementById('score-live');
  if(!live) return;
  if(!selectedNote){
    const r=getRange();
    if(r){
      const first=r.members[0], last=r.members[r.members.length-1];
      live.textContent=r.count+' notes selected on '+r.members.length+(r.members.length===1?' staff':' staves')
        +', bar '+positionOfNote(first.partIdx,first.i0).measure+' to bar '+positionOfNote(last.partIdx,last.i1).measure;
    }
    else if(caretGap) live.textContent='Cursor at the start of bar '+(positionOfNote(caretGap.partIdx,caretGap.index).measure);
    else live.textContent='';
    return;
  }
  const part=parts[selectedNote.partIdx];
  const n=part?.notes[selectedNote.noteIdx];
  if(!n){ live.textContent=''; return; }
  const pos=positionOfNote(selectedNote.partIdx,selectedNote.noteIdx);
  live.textContent=part.name+', bar '+pos.measure+' beat '+pos.beat+', '+describeNote(n,part,pos.measure-1);
}
// A readable outline of the active part, so the music itself is reachable —
// not only the note the cursor happens to be on.
//
// Rebuilt off the critical path. It walks every bar of the piece, which on a
// long score is more than a keystroke should pay for, and unlike the live
// region nothing needs it within the frame: it is a reference document, read
// when someone goes looking for it. The live announcement above stays
// immediate, because that one is the feedback for the edit you just made.
let _outlineT=0;
function scheduleScoreOutline(){
  clearTimeout(_outlineT);
  _outlineT=setTimeout(()=>{
    if(window.requestIdleCallback) requestIdleCallback(updateScoreOutline,{timeout:1000});
    else updateScoreOutline();
  },400);
}
function updateScoreOutline(){
  const host=document.getElementById('score-outline');
  if(!host) return;
  const part=parts[apIdx];
  if(!part){ host.textContent=''; return; }
  host.innerHTML='';
  const h=el('h2',null,part.name+' — '+(IMAP[part.instId]||IMAP.piano).label
    +', '+(KMAP[currentKeyId]?.label||currentKeyId)+', '+currentTimeSig.sig
    +(isTransposing(part)?', sounds in '+transposeLabel(isTransposing(part)):''));
  host.appendChild(h);
  const ms=toMeasures(part.notes);
  const ol=document.createElement('ol');
  ms.forEach((m,mi)=>{
    const li=el('li',null,'Bar '+(mi+1)+': '+(m.length?m.map(it=>describeNote(it,part,mi)).join('; '):'empty'));
    ol.appendChild(li);
  });
  host.appendChild(ol);
}

// ── What the pitch buttons act on ───────────────────────
// One note, one note of a chord, or every note of a selected passage. Each target
// is {partIdx, noteIdx, pitchIdx?}; leave pitchIdx out and it is every note of the chord.
function selTargets(){
  const r=getRange(), out=[];
  if(r){
    r.members.forEach(m=>{
      for(let i=m.i0;i<=m.i1;i++){
        const n=parts[m.partIdx].notes[i];
        if(n&&!n.rest&&(n.midiVals||[]).length) out.push({partIdx:m.partIdx,noteIdx:i});
      }
    });
    return out;
  }
  if(selectedNote){
    const n=parts[selectedNote.partIdx]?.notes[selectedNote.noteIdx];
    if(n&&!n.rest&&(n.midiVals||[]).length){
      const t={partIdx:selectedNote.partIdx,noteIdx:selectedNote.noteIdx};
      if(selectedNote.pitchIdx!=null && selectedNote.pitchIdx<n.midiVals.length) t.pitchIdx=selectedNote.pitchIdx;
      out.push(t);
    }
  }
  return out;
}
function hasSelection(){ return !!(selectedNote||getRange()); }
// A chord's notes are kept lowest first, which is the order VexFlow draws them in, so
// the accidental belonging to key #i is always drawn on head #i. Returns where the
// note that was at `active` ended up.
function sortChord(n,active){
  const k=n.midiVals.length;
  const idx=Array.from({length:k},(_,i)=>i).sort((a,b)=>n.midiVals[a]-n.midiVals[b]||a-b);
  const mv=idx.map(i=>n.midiVals[i]), ks=idx.map(i=>n.keys[i]), va=idx.map(i=>(n.vfAccs||[])[i]??null);
  n.midiVals=mv; n.keys=ks; n.vfAccs=va;
  return active==null?null:idx.indexOf(active);
}
// Gives note #i of a chord a new pitch, spelled for the key at that bar: notes of the key
// carry its signature and draw no accidental, notes outside it draw the one they need.
function setPitchAt(n,i,midi,mi){
  const sp=spellConcert(midi,mi);
  n.midiVals[i]=midi; n.keys[i]=sp.name+'/'+sp.oct;
  n.vfAccs=n.vfAccs||[]; n.vfAccs[i]=sp.vfAcc;
}
function auditionTargets(ts){
  const t=ts[0]; if(!t) return;
  const midis=[];
  ts.forEach(x=>{
    if(x.partIdx!==t.partIdx) return;
    const n=parts[x.partIdx].notes[x.noteIdx];
    if(x.pitchIdx!=null) midis.push(n.midiVals[x.pitchIdx]); else midis.push(...n.midiVals);
  });
  auditionPreview(midis.slice(0,6), parts[t.partIdx]?.instId, t.partIdx);
}

// Up or down by semitones: the selected note, ONE note of a chord if one is picked out, or
// every note of a selected passage.
function moveSelNote(semitones){
  const ts=selTargets(); if(!ts.length) return;
  ts.forEach(t=>{
    const n=parts[t.partIdx].notes[t.noteIdx];
    const mi=measureIndexOfNote(t.partIdx,t.noteIdx);
    if(t.pitchIdx!=null){
      setPitchAt(n,t.pitchIdx,n.midiVals[t.pitchIdx]+semitones,mi);
      const at=sortChord(n,t.pitchIdx);
      if(!getRange()) selectedNote.pitchIdx=at;
      t.pitchIdx=at;
    } else {
      n.midiVals.forEach((m,i)=>setPitchAt(n,i,m+semitones,mi));
      sortChord(n);
    }
  });
  auditionTargets(ts);
  render(); updateSelectionUI();
}

// Up or down by steps of the scale (7 is an octave), as the arrow keys do in Sibelius. An
// octave keeps the note exactly as it is; a step takes the key's own accidental.
function stepSelNote(steps){
  if(steps%7===0){ moveSelNote(steps/7*12); return; }
  const ts=selTargets().filter(t=>{ const inst=IMAP[parts[t.partIdx].instId]||IMAP.piano; return inst.staffLines!==1&&!inst.unpitched; });
  if(!ts.length) return;
  ts.forEach(t=>{
    const p=parts[t.partIdx], n=p.notes[t.noteIdx], mi=measureIndexOfNote(t.partIdx,t.noteIdx), drums=!!IMAP[p.instId]?.drumset;
    const keys=displayKeys(n,p,mi).keys, scale=drums?[]:partScale(p,mi);
    (t.pitchIdx!=null?[t.pitchIdx]:keys.map((_,i)=>i)).forEach(i=>{
      const [ln,lo]=String(keys[i]).split('/');
      const abs=parseInt(lo)*7+LETTERS.indexOf(ln[0].toUpperCase())+steps;
      const letter=LETTERS[((abs%7)+7)%7];
      const acc=(scale.find(sc=>sc[0]===letter)||[letter,null])[1];
      const midi=noteToMidi(letter,acc,Math.floor(abs/7))-writtenSemis(p);
      if(drums){ n.midiVals[i]=midi; n.keys[i]=letter+'/'+Math.floor(abs/7); (n.vfAccs=n.vfAccs||[])[i]=null; }
      else setPitchAt(n,i,midi,mi);
    });
    const at=sortChord(n,t.pitchIdx);
    if(t.pitchIdx!=null){ t.pitchIdx=at; if(!getRange()) selectedNote.pitchIdx=at; }
  });
  auditionTargets(ts);
  render(); updateSelectionUI();
}
// While you are writing nothing is highlighted, but what you do next with the keyboard
// (add a third, move it, repeat it) is meant for the note you just wrote. Runs `act` on
// that note, then goes back to writing after it.
function onNoteBeforeCursor(act){
  if(hasSelection()){ act(); return; }
  const arr=parts[apIdx].notes, at=caretGap?.partIdx===apIdx?caretGap.index:arr.length, n=arr[at-1];
  if(!n||n.rest){ act(); return; }
  selectedNote={partIdx:apIdx,noteIdx:at-1}; caretGap=null;
  act();
  const end=(selectedNote?.noteIdx??at-1)+1;      // Repeat leaves its copy selected
  selectedNote=null; rangeSel=null;
  caretGap=end>=arr.length?null:{partIdx:apIdx,index:end};
  render(); updateSelectionUI(); scrollAfterEntry();
}
// The first note of the bar before or after the one you are in.
function barStart(partIdx,mi){
  const it=(toMeasures(parts[partIdx].notes)[mi]||[]).find(x=>!x.tieFrom);
  return it?it.srcIdx:-1;
}
function moveByBar(dir,extend){
  const r=extend?getRange():null, from=r?rangeSel.head:selectedNote;
  const pi=from?from.partIdx:apIdx, arr=parts[pi].notes; if(!arr.length) return;
  const here=from?measureIndexOfNote(pi,from.noteIdx):editMeasureIndex();
  let i;
  if(extend){
    if(!from) return;
    // To this bar's edge first, and on to the next bar's once there.
    const edge=mi=>{ const s=barStart(pi,mi); if(dir<0||s<0) return s; const nx=barStart(pi,mi+1); return nx<0?arr.length-1:nx-1; };
    i=edge(here); if(i===from.noteIdx||i<0) i=edge(here+dir);
    if(i<0) i=dir<0?0:arr.length-1;
    setRange(r?rangeSel.anchor:{partIdx:pi,noteIdx:from.noteIdx},{partIdx:pi,noteIdx:i});
    return;
  }
  i=barStart(pi,here+dir); if(i<0) i=dir<0?0:arr.length-1;
  apIdx=pi; rangeSel=null; caretGap=null; selectedNote={partIdx:pi,noteIdx:i};
  render(); updateSelectionUI(); scrollToNote(pi,i);
}
// The note sounding at the same moment on the next staff up or down that has any.
function moveByStaff(dir){
  const from=getRange()?rangeSel.head:selectedNote; if(!from) return;
  let q=from.partIdx+dir; while(parts[q]&&!parts[q].notes.length) q+=dir;
  if(!parts[q]) return;
  const t=partTimeline(from.partIdx)[from.noteIdx].start, tl=partTimeline(q);
  let k=tl.findIndex(x=>x.end>t+1e-6); if(k<0) k=tl.length-1;
  apIdx=q; rangeSel=null; caretGap=null; selectedNote={partIdx:q,noteIdx:k};
  render(); updateSelectionUI(); relabelNoteButtons(); scrollToNote(q,k);
}
function selectAll(){
  if(!parts.some(p=>p.notes.length)) return;
  const first=parts.findIndex(p=>p.notes.length), at={partIdx:first,noteIdx:0};
  selectedNote=null; caretGap=null; copyMode=false; setSelectModeUI();
  rangeSel={anchor:at,head:at,all:true};
  render(); updateSelectionUI(); updateCopyUI();
}
// Adds the letter to the note as a chord: the nearest one above its top note.
function addLetterAbove(letter){
  const t=selTargets()[0]; if(!t) return;
  const p=parts[t.partIdx], n=p.notes[t.noteIdx];
  const top=displayKeys(n,p,measureIndexOfNote(t.partIdx,t.noteIdx)).keys[n.midiVals.length-1];
  if(selectedNote) delete selectedNote.pitchIdx;
  addInterval((LETTERS.indexOf(letter)-LETTERS.indexOf(top[0].toUpperCase())+6)%7+2);
}
// A hairpin under the passage, or from the note to the next one.
function hairpinOnSelection(type){
  const r=getRange(), ms=r?r.members:selectedNote?[{partIdx:selectedNote.partIdx,i0:selectedNote.noteIdx,i1:selectedNote.noteIdx+1}]:[];
  const ok=ms.filter(m=>m.i1>m.i0&&m.i1<parts[m.partIdx].notes.length);
  if(!ok.length){ toast('Select the notes the hairpin goes under first.','warn'); return; }
  ok.forEach(m=>{
    const p=parts[m.partIdx]; p.hairpins=p.hairpins||[];
    const same=p.hairpins.findIndex(h=>h.start===m.i0&&h.end===m.i1), was=same>=0?p.hairpins.splice(same,1)[0].type:null;
    if(was!==type) p.hairpins.push({type,start:m.i0,end:m.i1});   // the same key again takes it off
  });
  render();
}
// S: a slur over the passage, or from the note to the next one; between notes of the same
// pitch it is a tie. Again takes it off. While writing it is about the two notes just
// written, and carries on a slur that reached the first of them.
const isPitched=n=>!!(n&&!n.rest&&!n.repeatBars&&(n.midiVals||[]).length);
const samePitch=(a,b)=>isPitched(a)&&isPitched(b)&&String(a.midiVals)===String(b.midiVals);
function slurOnSelection(){
  const r=getRange(), writing=!hasSelection();
  let ms;
  if(writing){
    const at=caretGap?.partIdx===apIdx?caretGap.index:parts[apIdx].notes.length;
    ms=[{partIdx:apIdx,i0:at-2,i1:at-1}];
  } else ms=r?r.members.map(m=>({...m})):[{partIdx:selectedNote.partIdx,i0:selectedNote.noteIdx,i1:selectedNote.noteIdx+1}];
  ms=ms.filter(m=>{
    const notes=parts[m.partIdx].notes;
    if(r){ while(m.i1>m.i0&&!isPitched(notes[m.i1])) m.i1--; while(m.i1>m.i0&&!isPitched(notes[m.i0])) m.i0++; }
    return m.i1>m.i0&&isPitched(notes[m.i0])&&isPitched(notes[m.i1]);
  });
  if(!ms.length){ toast('A slur or tie needs two notes. Select the first one, or all of them.','warn'); return; }
  ms.forEach(({partIdx,i0,i1})=>{
    const p=parts[partIdx], run=p.notes.slice(i0,i1+1), firsts=run.slice(0,-1);
    if(firsts.every((n,k)=>samePitch(n,run[k+1]))){
      const off=firsts.every(n=>n.tie);
      firsts.forEach(n=>{ if(off) delete n.tie; else n.tie=true; });
      return;
    }
    p.slurs=p.slurs||[];
    const same=p.slurs.findIndex(s=>s.start===i0&&s.end===i1);
    if(same>=0){ p.slurs.splice(same,1); return; }
    const last=writing&&p.slurs.find(s=>s.end===i1), before=writing&&p.slurs.find(s=>s.end===i0);
    if(last) last.end=i0; else if(before) before.end=i1; else p.slurs.push({start:i0,end:i1});
  });
  render(); updateSelectionUI();
}
// X: turns the stem over, with every note on the same beam. Again turns it back.
function flipStems(){
  const ts=selTargets();
  if(!ts.length){ toast('Select a note first, then flip its stem.','warn'); return; }
  // Which notes share a beam is known once they are drawn, and a passage can run off screen.
  if(getRange()){ _drawAll=true; try{ drawScore(); }finally{ _drawAll=false; } }
  const done=new Set();
  ts.forEach(t=>{
    const notes=parts[t.partIdx].notes, beam=beamMates.get(t.partIdx+':'+t.noteIdx)||[t.noteIdx], id=t.partIdx+':'+beam[0];
    if(done.has(id)) return; done.add(id);
    const on=beam.some(i=>notes[i].flip);
    beam.forEach(i=>{ if(on) delete notes[i].flip; else notes[i].flip=true; });
  });
  render(); updateSelectionUI();
}
// Where a clef chosen now would go: at the selected note, or before the next one written.
function clefSpot(){
  const r=getRange(), sel=r?{partIdx:r.members[0].partIdx,noteIdx:r.members[0].i0}:selectedNote;
  const pi=sel?sel.partIdx:apIdx, tl=partTimeline(pi);
  const i=sel?sel.noteIdx:caretGap?.partIdx===pi?caretGap.index:tl.length;
  return {pi,i,beat:i<tl.length?tl[i].start:tl.length?tl[tl.length-1].end:0,end:i>=tl.length&&tl.length>0};
}
function openClefs(){
  const s=clefSpot(), p=parts[s.pi];
  if(partClefFor(p)==='percussion'){ toast('A drum staff keeps its own clef.'); return; }
  const now=clefAt(p,s.beat), bar=measureIndexOfNote(s.pi,Math.min(s.i,p.notes.length-1))+1;
  document.getElementById('clef-where').textContent=s.beat<1e-3?'For '+p.name+', from the start.'
    :s.end?'For '+p.name+', from the next note you write.':'For '+p.name+', from the selected note in bar '+bar+' on.';
  const host=document.getElementById('clef-list'); host.innerHTML='';
  CLEFS.forEach(([id,label],k)=>{
    const b=el('button','clef-btn'+(id===now?' on':'')); b.setAttribute('aria-pressed',String(id===now));
    const pic=el('span','clef-pic'); pic.setAttribute('aria-hidden','true'); b.appendChild(pic);
    b.appendChild(el('span',null,label)); b.appendChild(el('kbd',null,String(k+1)));
    b.onclick=()=>{ closeSheet(); putClef(id); };
    host.appendChild(b); drawClefPicture(pic,id);
  });
  openSheet('clef');
}
function putClef(id){
  const s=clefSpot(), p=parts[s.pi];
  p.clefs=(p.clefs||[]).filter(c=>Math.abs(c.beat-s.beat)>1e-3);
  if(s.beat<1e-3) p.clef=id;
  else if(clefAt(p,s.beat)!==id) p.clefs=p.clefs.concat({beat:s.beat,clef:id}).sort((a,b)=>a.beat-b.beat);
  render(); updateSelectionUI();
}
// Ctrl+3 and friends: with a note selected, it becomes the first of a tuplet of its own
// value and the others wait as rests to be typed into; otherwise the next N notes are one.
function tupletKey(N){
  const n=selectedNoteAny(), on=n?tupletNumOf(n.dur||'q'):tupletMode?tupletN:0;
  tupletN=N;
  if(!n||on){
    if(!n){ tupletMode=on!==N; tupletCount=0; refreshDurRow(); return; }
    toast('Already in a tuplet.'); return;
  }
  const d=decomposeDur(n.dur), {partIdx,noteIdx}=selectedNote, dur=composeDur(d.base,d.dot,N,false);
  const group=[{...n,dur:dur+(n.rest?'r':'')},...Array.from({length:N-1},()=>silence(parts[partIdx],dur))];
  const replaced=writeOver(partIdx,noteIdx,group,durBeats(dur)*N);
  selectedNote={partIdx,noteIdx,filled:true};
  if(replaced>1) toast('The tuplet replaced '+(replaced-1)+(replaced===2?' note':' notes')+' that came after; Undo brings '+(replaced===2?'it':'them')+' back.');
  render(); updateSelectionUI();
}

// Forces an accidental on the letter the note is written on (♯ on a D gives D♯). One note
// of a chord when one is picked out, otherwise every note selected.
function setSelAcc(acc){
  const ts=selTargets(); if(!ts.length) return;
  ts.forEach(t=>{
    const n=parts[t.partIdx].notes[t.noteIdx];
    const which=t.pitchIdx!=null?[t.pitchIdx]:n.midiVals.map((_,i)=>i);
    which.forEach(i=>{
      const midi=n.midiVals[i]; if(midi==null) return;
      const {name,oct}=midiToNote(midi);
      n.keys[i]=name+'/'+oct;
      n.vfAccs=n.vfAccs||[];
      if(acc==='n'){ n.vfAccs[i]='n'; n.midiVals[i]=noteToMidi(name,null,oct); }
      else { n.vfAccs[i]=acc; n.midiVals[i]=noteToMidi(name,acc,oct); }
    });
    const at=sortChord(n,t.pitchIdx);
    if(t.pitchIdx!=null && !getRange()) selectedNote.pitchIdx=at;
  });
  auditionTargets(ts);
  render(); updateSelectionUI();
}

// ── Adding an interval ──────────────────────────────────
// The number is the interval: 3 stacks a third on the note, 5 a fifth, 8 an octave.
// Above, or below with `below`. It is a step of the scale, not a count of semitones, so
// the note lands in the key: a third above E in C major is G, in G major it is G too, and
// above C in C major it is E. The new note becomes the selected one, so the pitch buttons
// move only it, and the next interval stacks on it (C, then 5, then 3 gives C-G-B).
// With a passage selected every note gets one, above its top note or below its bottom.
function addInterval(num,below){
  const ts=selTargets();
  if(!ts.length){ toast('Select a note first, then add an interval above or below it.','warn'); return; }
  const dir=below?-1:1, single=!getRange();
  let added=0, skipped=0; const newMidis=[];
  ts.forEach(t=>{
    const p=parts[t.partIdx], n=p.notes[t.noteIdx];
    const inst=IMAP[p.instId]||IMAP.piano;
    if(inst.staffLines===1||inst.unpitched||inst.drumset||inst.pitchedDrum){ skipped++; return; }
    const mi=measureIndexOfNote(t.partIdx,t.noteIdx);
    // The head the interval is measured from.
    const from=t.pitchIdx!=null?t.pitchIdx:(below?0:n.midiVals.length-1);
    // Work in the pitch the player reads: a trumpet's written third is a third on its page.
    const disp=displayKeys(n,p,mi);
    const [ln,lo]=String(disp.keys[from]).split('/');
    const L=LETTERS.indexOf(ln.toUpperCase());
    if(L<0){ skipped++; return; }
    const abs=parseInt(lo)*7+L+dir*(num-1);
    const letter=LETTERS[((abs%7)+7)%7], oct=Math.floor(abs/7);
    const scale=partScale(p,mi);
    const acc=(scale.find(sc=>sc[0]===letter)||[letter,null])[1];
    const midi=noteToMidi(letter,acc,oct)-writtenSemis(p);
    let idx=n.midiVals.indexOf(midi);
    if(idx<0){
      n.midiVals.push(midi); n.keys.push('C/4'); n.vfAccs=n.vfAccs||[]; n.vfAccs.push(null);
      setPitchAt(n,n.midiVals.length-1,midi,mi);
      idx=sortChord(n,n.midiVals.length-1);
      added++; newMidis.push(midi);
    }
    if(single) selectedNote.pitchIdx=idx;
  });
  if(!added&&!skipped){ toast('That note is already there.'); }
  else if(!added){ toast('Intervals are for pitched notes; this staff has no pitches to stack on.','warn'); }
  else if(skipped) toast('Added to '+added+' notes; skipped '+skipped+' that are not pitched.');
  if(newMidis.length) auditionPreview(newMidis.slice(0,6), parts[ts[0].partIdx]?.instId, ts[0].partIdx);
  render(); updateSelectionUI();
}
function syncIntervalRows(on){
  document.querySelectorAll('.int-row').forEach(r=>r.classList.toggle('dim',!on));
}

// Delete preserves musical time. Only the explicit close-gap command splices it out.
function removeSelected(){
  const r=getRange();
  const targets=r?.members || (selectedNote ? [{partIdx:selectedNote.partIdx,
    i0:selectedNote.noteIdx,i1:selectedNote.noteIdx}] : []);
  if(!targets.length)return;
  if(targets.every(({partIdx,i0,i1})=>parts[partIdx]?.notes.slice(i0,i1+1).every(n=>n.rest))){
    // Already silent. Rests that end a staff hold nothing in place, so they can go.
    const ends=targets.filter(({partIdx,i0})=>parts[partIdx].notes.slice(i0).every(n=>n.rest));
    if(!ends.length){ toast('Already a rest. Delete & close gap takes its time out too.'); return; }
    ends.forEach(({partIdx,i0})=>removeNotesFrom(parts[partIdx],i0,parts[partIdx].notes.length-1));
    apIdx=ends[0].partIdx;
    selectedNote=null; rangeSel=null; caretGap=null;
    render(); updateSelectionUI(); updateCopyUI();
    return;
  }
  for(const {partIdx,i0,i1} of targets){
    const p=parts[partIdx];
    if(!p?.notes[i0]||!p.notes[i1])return;
    const key=(p.clef||IMAP[p.instId]?.clef)==='bass'?'d/3':'b/4';
    for(let i=i1;i>=i0;i--){
      const n=p.notes[i];
      if(n.rest)continue;
      const k=selectedNote?.pitchIdx;
      if(k!=null && n.midiVals.length>1 && k>=0 && k<n.midiVals.length){
        for(const a of [n.keys,n.midiVals,n.vfAccs]) a?.splice(k,1);
        continue;
      }
      // A bar repeat can represent e.g. 5/4, requiring several rests.
      const durs=n.repeatBars ? beatsToDurs(beatsAt(measureIndexOfNote(partIdx,i))) : [n.dur];
      const rests=durs.map((dur,j)=>({keys:[key],dur:dur.replace(/r$/,'')+'r',
        rest:true,vfAccs:[null],midiVals:[],lyric:null,arts:[],grace:[],rud:null,sticking:null,
        dyn:j?null:n.dyn}));
      p.notes[i]=rests[0];
      spliceNotes(p,i+1,0,rests.slice(1));
    }
  }
  const first=targets[0];
  apIdx=first.partIdx;
  selectedNote={partIdx:apIdx,noteIdx:first.i0,erased:true};
  rangeSel=null; caretGap=null;
  render(); updateSelectionUI(); updateCopyUI();
}
function silence(p,dur){
  return {keys:[(p.clef||IMAP[p.instId]?.clef)==='bass'?'d/3':'b/4'],dur:dur+'r',vfAccs:[null],midiVals:[],rest:true,
    lyric:null,dyn:null,arts:[],tempo:null,rud:null,grace:[],sticking:null};
}
// Gives a note a new length without moving anything after it. Shorter leaves a rest in the
// time it gave up; longer writes over what it now covers, as Repeat does.
function resizeNote(pi,i,dur){
  const p=parts[pi], n=p.notes[i], tupN=tupletNumOf(n.dur);
  const diff=durBeats(dur)-durBeats(n.dur);
  n.dur=dur;
  if(i===p.notes.length-1 || Math.abs(diff)<1e-6) return;
  let j=i+1, fill=-diff, replaced=0;
  if(diff>0){
    let got=0;
    while(j<p.notes.length && got<diff-1e-6){
      const x=p.notes[j++];
      got+=x.repeatBars?beatsAt(measureIndexOfNote(pi,j-1)):durBeats(x.dur);
      if(!x.rest) replaced++;
    }
    fill=j<p.notes.length?got-diff:0;   // nothing after it to hold in place
  }
  // Inside a tuplet the rest belongs to the tuplet; next to one, whatever writes it exactly.
  const last=p.notes[j-1], nearby=[tupN,tupletNumOf(last.dur||'q'),0];
  const pad=fill>1e-6?nearby.map(t=>beatsToTupletDurs(fill,t)).find(Boolean)||[]:[];
  spliceNotes(p,i+1,j-i-1,pad.map(d=>silence(p,d)));
  if(replaced) toast('Longer now. It replaced '+replaced+(replaced===1?' note':' notes')+' that came after; Undo brings '+(replaced===1?'it':'them')+' back.');
}
// A span written in N-tuplet values (N=0: plain ones), or null if they can't spell it exactly.
function beatsToTupletDurs(beats,N){
  const ratio=N?tupletOccupied(N)/N:1, plain=beats/ratio;
  if(Math.abs(plain*8-Math.round(plain*8))>1e-4) return null;
  return beatsToDurs(plain).map(d=>d+(N?'t'+N:''));
}
// notes.splice, for a part: hairpins and slurs point at notes by position, so the ones
// further on move along, and one that began or ended on a note taken out goes with it.
function spliceNotes(p,at,cut,items){
  const to=at+cut, delta=items.length-cut;
  p.notes.splice(at,cut,...items);
  for(const k of ['hairpins','slurs']) p[k]=(p[k]||[])
    .filter(s=>!(s.start>=at&&s.start<to)&&!(s.end>=at&&s.end<to))
    .map(s=>({...s,start:s.start>=to?s.start+delta:s.start,end:s.end>=to?s.end+delta:s.end}));
}
// A clef change stands at a moment, not on a note, so writing over the music there leaves
// it be. Only putting time in or taking it out (from..to) carries the later ones along.
function shiftClefs(p,from,to,by){
  if(!p.clefs?.length) return;
  const at=new Map();
  p.clefs.forEach(c=>{ const b=c.beat<from-1e-3?c.beat:c.beat<to-1e-3?from:Math.round((c.beat+by)*1e6)/1e6; at.set(b,{...c,beat:b}); });
  p.clefs=[...at.values()];
  if(at.has(0)){ p.clef=at.get(0).clef; p.clefs=p.clefs.filter(c=>c.beat>0); }
}
// Removes notes [i0..i1] of a part, and the time they took.
function removeNotesFrom(p,i0,i1){
  const tl=partTimeline(parts.indexOf(p)), from=tl[i0].start, to=tl[i1].end;
  spliceNotes(p,i0,i1-i0+1,[]);
  shiftClefs(p,from,to,from-to);
}
// Close gap: remove the note entirely (everything after shifts left). Leaves
// a gap caret at that spot so the next note you write lands in the vacated slot.
// A selected passage goes the same way, staff by staff.
function closeSelectionGap(){
  const r=getRange();
  if(r){
    r.members.slice().reverse().forEach(m=>removeNotesFrom(parts[m.partIdx],m.i0,m.i1));
    const f=r.members[0];
    caretGap={partIdx:f.partIdx,index:f.i0}; apIdx=f.partIdx; rangeSel=null;
    render(); updateSelectionUI();
    return;
  }
  if(!selectedNote)return;
  const p=parts[selectedNote.partIdx]; if(!p)return;
  const idx=selectedNote.noteIdx;
  if(idx<0||idx>=p.notes.length)return;
  removeNotesFrom(p,idx,idx);
  caretGap={partIdx:selectedNote.partIdx,index:idx};
  selectedNote=null;
  render(); updateSelectionUI();
}

// ── Selecting a passage ─────────────────────────────────
// Where each note of a staff begins and ends, in beats from the start. This is the
// common clock: staves are separate lists of notes, and it is time, not position in
// the list, that says which notes of two staves sound together.
function partTimeline(pi){
  const notes=parts[pi]?.notes||[], out=[]; let t=0;
  notes.forEach(n=>{
    let b;
    if(n.repeatBars){          // a bar-repeat sign is exactly the bar it stands in
      let m=0, acc=0;
      while(m<5000 && acc+beatsAt(m)<=t+1e-6){ acc+=beatsAt(m); m++; }
      b=beatsAt(m);
    } else b=durBeats(n.dur);
    out.push({start:t,end:t+b}); t+=b;
  });
  return out;
}
// The passage: every staff from the top corner's to the bottom one's, and in each the
// notes that begin between the earlier corner's start and the later one's end.
// Null while only the first corner is down, or if the notes it named are gone.
function getRange(){
  if(!rangeSel||rangeSel.picking||selectedNote||caretGap) return null;
  if(rangeSel.all){                       // Select all: every staff, end to end
    const members=[]; let count=0, t1=0;
    parts.forEach((p,partIdx)=>{ const k=p.notes.length; if(!k) return;
      members.push({partIdx,i0:0,i1:k-1}); count+=k; t1=Math.max(t1,partTimeline(partIdx)[k-1].end); });
    return members.length?{t0:0,t1,p0:members[0].partIdx,p1:members[members.length-1].partIdx,members,count}:null;
  }
  const a=rangeSel.anchor, h=rangeSel.head;
  const ta=partTimeline(a.partIdx), th=a.partIdx===h.partIdx?ta:partTimeline(h.partIdx);
  const sa=ta[a.noteIdx], sh=th[h.noteIdx];
  if(!sa||!sh) return null;
  const t0=Math.min(sa.start,sh.start), t1=Math.max(sa.end,sh.end);
  const p0=Math.min(a.partIdx,h.partIdx), p1=Math.max(a.partIdx,h.partIdx);
  const members=[]; let count=0;
  for(let pi=p0;pi<=p1;pi++){
    const tl=pi===a.partIdx?ta:pi===h.partIdx?th:partTimeline(pi);
    let i0=-1,i1=-1;
    tl.forEach((x,i)=>{ if(x.start>=t0-1e-6&&x.start<t1-1e-6){ if(i0<0)i0=i; i1=i; } });
    if(i0>=0){ members.push({partIdx:pi,i0,i1}); count+=i1-i0+1; }
  }
  return members.length?{t0,t1,p0,p1,members,count}:null;
}
// What drawScore() paints: the passage in blue; in green the one corner tapped so far.
function rangeHighlight(){
  const keys=new Set();
  if(rangeSel&&rangeSel.picking){
    keys.add(rangeSel.anchor.partIdx+':'+rangeSel.anchor.noteIdx);
    return {keys,color:'#27ae60'};
  }
  const r=getRange(); if(!r) return null;
  r.members.forEach(m=>{ for(let i=m.i0;i<=m.i1;i++) keys.add(m.partIdx+':'+i); });
  return {keys,color:'#2980b9'};
}
// Extending from the keyboard: shift+arrow moves the free corner (the head) one note
// along its staff; with alt it moves one staff up or down, to the note sounding there.
function extendSelection(dx,dy){
  let anchor,head;
  const r=getRange();
  if(r){ anchor=rangeSel.anchor; head=rangeSel.head; }
  else if(selectedNote){ anchor={partIdx:selectedNote.partIdx,noteIdx:selectedNote.noteIdx}; head={...anchor}; }
  else return;
  const notes=parts[head.partIdx]?.notes||[];
  if(dy){
    const q=head.partIdx+dy; if(q<0||q>=parts.length||!parts[q].notes.length) return;
    const at=partTimeline(head.partIdx)[head.noteIdx]; if(!at) return;
    const tl=partTimeline(q); let k=tl.findIndex(x=>x.end>at.start+1e-6);
    if(k<0) k=tl.length-1;
    head={partIdx:q,noteIdx:k};
  } else {
    const k=head.noteIdx+dx; if(k<0||k>=notes.length) return;
    head={partIdx:head.partIdx,noteIdx:k};
  }
  setRange(anchor,head);
}
function setRange(anchor,head){
  const same=anchor.partIdx===head.partIdx&&anchor.noteIdx===head.noteIdx;
  caretGap=null; copyMode=false; setSelectModeUI();
  if(same){ selectedNote={partIdx:anchor.partIdx,noteIdx:anchor.noteIdx}; rangeSel=null; apIdx=anchor.partIdx; }
  else { selectedNote=null; rangeSel={anchor,head}; apIdx=anchor.partIdx; }
  render(); updateSelectionUI(); updateCopyUI(); scrollToNote(head.partIdx,head.noteIdx);
}
function scrollToNote(pi,ni){
  const pos=notePositions.find(q=>q.partIdx===pi&&q.noteIdx===ni);
  const wrap=document.getElementById('score-wrap'); if(!pos||!wrap) return;
  if(pos.x>wrap.scrollLeft+wrap.clientWidth-40||pos.x<wrap.scrollLeft+40)
    wrap.scrollTo({left:Math.max(0,pos.x-wrap.clientWidth/2),top:wrap.scrollTop,behavior:SCROLL_BEHAVIOR});
}
// Alt+Up/Down: walks the selection through a chord's notes (All, then top note down).
function cycleChordPitch(dir){
  if(!selectedNote) return;
  const n=parts[selectedNote.partIdx]?.notes[selectedNote.noteIdx];
  const k=n&&!n.rest?(n.midiVals||[]).length:0; if(k<2) return;
  let cur=selectedNote.pitchIdx;
  if(cur==null) cur=dir>0?k-1:0;
  else cur=Math.max(0,Math.min(k-1,cur+dir));
  selectedNote.pitchIdx=cur;
  render(); updateSelectionUI();
}
function collapseRangeToHead(){
  if(!getRange()) return;
  const h=rangeSel.head; rangeSel=null;
  selectedNote={partIdx:h.partIdx,noteIdx:h.noteIdx}; apIdx=h.partIdx;
  render(); updateSelectionUI();
}
function clearSelection(){
  selectedNote=null; rangeSel=null; caretGap=null;
  if(copyMode){ copyMode=false; setSelectModeUI(); updateCopyUI(); }
  render(); updateSelectionUI();
}
// Collapses a passage to a cursor after its last note, so writing a note while a passage
// is selected adds to the end of it instead of silently going nowhere.
function collapseRangeToCursor(){
  const r=getRange(); if(!r) return;
  const m=r.members.find(x=>x.partIdx===apIdx)||r.members[r.members.length-1];
  apIdx=m.partIdx; selectedNote={partIdx:m.partIdx,noteIdx:m.i1}; rangeSel=null;
}

// Puts `items`, `span` beats long, where notes[at] is, over whatever begins in that stretch.
// A long note running past the end of it leaves a rest, so the rest of the staff keeps its
// beat. Returns how many notes it replaced.
function writeOver(pi,at,items,span){
  const p=parts[pi], tl=partTimeline(pi);
  const to=(at<tl.length?tl[at].start:tl.length?tl[tl.length-1].end:0)+span;
  let j=at; while(j<p.notes.length&&tl[j].start<to-1e-6) j++;
  const lap=j>at&&j<p.notes.length ? tl[j-1].end-to : 0;
  const replaced=p.notes.slice(at,j).filter(n=>!n.rest).length;
  const pad=lap>1e-6 ? ([0,tupletNumOf(p.notes[j-1].dur||'q')].map(t=>beatsToTupletDurs(lap,t)).find(Boolean)||[]).map(d=>silence(p,d)) : [];
  spliceNotes(p,at,j-at,[...items,...pad]);
  return replaced;
}
// A copy of notes [i0..i1] with the hairpins and slurs that lie inside it, and putting one
// down. A tie out of the last note stays behind: it led to a note that is not coming.
function takePassage(p,i0,i1){
  const notes=JSON.parse(JSON.stringify(p.notes.slice(i0,i1+1))), got={notes};
  if(notes.length) delete notes[notes.length-1].tie;
  for(const k of ['hairpins','slurs'])
    got[k]=(p[k]||[]).filter(s=>s.start>=i0&&s.end<=i1).map(s=>({...s,start:s.start-i0,end:s.end-i0}));
  return got;
}
function putPassage(pi,at,got,span){
  const p=parts[pi], copy=JSON.parse(JSON.stringify(got)), replaced=writeOver(pi,at,copy.notes,span);
  for(const k of ['hairpins','slurs']) p[k]=p[k].concat(copy[k].map(s=>({...s,start:s.start+at,end:s.end+at})));
  return replaced;
}

// ── Repeat ──────────────────────────────────────────────
// R repeats what is selected, right after it, on every staff it covers. Like repeating
// bars in Sibelius it writes over what is already there rather than pushing it along: the
// staves you did not select keep their place, and bar numbers, key and metre changes do not
// slide. Where the staff has nothing after the passage this just adds to the end. What it
// wrote is selected, so pressing R again goes on repeating.
async function repeatSelection(){
  let members, sel=getRange();
  if(sel) members=sel.members;
  else if(selectedNote){
    const n=parts[selectedNote.partIdx]?.notes[selectedNote.noteIdx]; if(!n) return;
    members=[{partIdx:selectedNote.partIdx,i0:selectedNote.noteIdx,i1:selectedNote.noteIdx}];
  } else { toast('Select a note or a passage first, then repeat it.','warn'); return; }
  const done=[]; let replaced=0;
  members.forEach(m=>{
    const p=parts[m.partIdx], tl=partTimeline(m.partIdx), at=m.i1+1;
    replaced+=putPassage(m.partIdx,at,takePassage(p,m.i0,m.i1),tl[m.i1].end-tl[m.i0].start);
    done.push({partIdx:m.partIdx,first:at,last:at+m.i1-m.i0});
  });
  caretGap=null; selectedNote=null;
  const f=done[0], l=done[done.length-1];
  if(done.length===1&&f.first===f.last){ selectedNote={partIdx:f.partIdx,noteIdx:f.first}; rangeSel=null; apIdx=f.partIdx; }
  else { rangeSel={anchor:{partIdx:f.partIdx,noteIdx:f.first},head:{partIdx:l.partIdx,noteIdx:l.last}}; apIdx=f.partIdx; }
  render(); updateSelectionUI();
  const h=rangeSel?rangeSel.head:selectedNote; scrollToNote(h.partIdx,h.noteIdx);
  if(replaced) toast('Repeated. It replaced '+replaced+(replaced===1?' note':' notes')+' that came after; Undo brings them back.');
}

// ── Select mode, copy and paste ─────────────────────────
// Select mode: tap the first note and then the last one. The last can be on another staff,
// which takes in every staff between, for the time between the two. What you get is a
// passage: raise or lower it, repeat it, delete it, or copy it (one staff at a time).
// All the per-note fields (pitch, duration, dyn/arts/tempo/lyric/rud/grace/sticking)
// travel with a copy via deep-clone, and so do the hairpins and slurs wholly inside it.
function toggleCopyMode(){
  copyMode=!copyMode;
  rangeSel=null;
  if(copyMode){ selectedNote=null; caretGap=null; } // avoid showing both the edit panel and the copy panel at once
  setSelectModeUI();
  render(); updateSelectionUI(); updateCopyUI();
}
function setSelectModeUI(){
  document.getElementById('copy-toggle-btn')?.classList.toggle('on',copyMode);
}
function pickCopyRangeNote(partIdx,noteIdx){
  const pt={partIdx,noteIdx};
  if(!rangeSel||!rangeSel.picking){
    rangeSel={anchor:pt,head:pt,picking:true};
    render(); updateCopyUI(); hearSelection();
    return;
  }
  const anchor=rangeSel.anchor;
  rangeSel=null;
  setRange(anchor,pt);          // leaves select mode; one note becomes a plain selection
}
function updateCopyUI(){
  const sec=document.getElementById('copy-section');
  if(!copyMode){ sec.style.display='none'; return; }
  sec.style.display='block';
  document.getElementById('copy-status').textContent=
    rangeSel&&rangeSel.picking?'Now tap the last note. It can be on another staff.':'Tap the first note of the passage.';
}
function copySelectedRange(){
  const r=getRange(); if(!r) return;
  if(r.members.length>1){ toast('Copy takes one staff at a time. Repeat (R) works across staves.','warn'); return; }
  const m=r.members[0];
  clipboard=takePassage(parts[m.partIdx],m.i0,m.i1);
  rangeSel=null; copyMode=false; setSelectModeUI();
  render(); updateSelectionUI(); updateCopyUI(); updatePasteUI();
}
function cancelCopyRange(){
  copyMode=false; rangeSel=null; setSelectModeUI();
  render(); updateSelectionUI(); updateCopyUI();
}
function updatePasteUI(){
  const sec=document.getElementById('paste-section');
  if(!clipboard){ sec.style.display='none'; return; }
  sec.style.display='block';
  document.getElementById('paste-status').textContent='Clipboard: '+clipboard.notes.length+(clipboard.notes.length===1?' note':' notes')+' — select where to paste, or leave nothing selected to append.';
}
// Paste OVERWRITES: it replaces as many beats as it is long, starting at the paste
// point (the selected note, the caret gap, or the end), rather than inserting.
function pasteClipboard(){
  if(!clipboard?.notes.length)return;
  const part=parts[apIdx];
  const at=(selectedNote&&selectedNote.partIdx===apIdx)?selectedNote.noteIdx
          :(caretGap&&caretGap.partIdx===apIdx)?caretGap.index
          :part.notes.length;
  const replaced=putPassage(apIdx,at,clipboard,clipboard.notes.reduce((t,n)=>t+noteBeats(n,0),0));
  if(replaced) toast('Pasted over '+replaced+(replaced===1?' note':' notes')+'; Undo brings '+(replaced===1?'it':'them')+' back.');
  selectedNote={partIdx:apIdx,noteIdx:at+clipboard.notes.length-1}; caretGap=null;
  render(); updateSelectionUI(); scrollAfterEntry();
}
// Copy from the keyboard: a note or a passage of one staff, left selected.
function copySelection(){
  const r=getRange();
  if(r&&r.members.length>1){ toast('Copy takes one staff at a time. Repeat (R) works across staves.','warn'); return false; }
  const m=r?r.members[0]:selectedNote?{partIdx:selectedNote.partIdx,i0:selectedNote.noteIdx,i1:selectedNote.noteIdx}:null;
  if(!m) return false;
  clipboard=takePassage(parts[m.partIdx],m.i0,m.i1);
  updatePasteUI();
  return true;
}
function cutSelection(){ if(selectedNote) delete selectedNote.pitchIdx; if(copySelection()) removeSelected(); }
function clearClipboard(){ clipboard=null; updatePasteUI(); }

document.getElementById('score-wrap').addEventListener('click', e=>{
  if(selectedNoteSuppressed) return;   // tail end of a pinch, not a tap
  const mark=!copyMode&&e.target.closest?.('[data-mark]');
  if(mark){ openMark(mark); return; }
  const scoreDiv=document.getElementById('score-div');
  const rect=scoreDiv.getBoundingClientRect();
  const cx=e.clientX-rect.left, cy=e.clientY-rect.top;
  let best=null, bestDist=34;
  for(const pos of notePositions){
    const dx=Math.abs(cx-pos.x);
    const midY=pos.y+(pos.h*0.45);
    const dist=Math.sqrt(dx*dx+(cy-midY)*(cy-midY));
    if(dist<bestDist){bestDist=dist;best=pos;}
  }
  if(copyMode){
    if(best) pickCopyRangeNote(best.partIdx,best.noteIdx);
    return;
  }
  if(best&&e.shiftKey&&(selectedNote||getRange())){
    const an=getRange()?rangeSel.anchor:{partIdx:selectedNote.partIdx,noteIdx:selectedNote.noteIdx};
    setRange(an,{partIdx:best.partIdx,noteIdx:best.noteIdx}); return;
  }
  if(best){
    apIdx=best.partIdx;                 // edit/insert in the staff you tapped
    selectedNote={partIdx:best.partIdx,noteIdx:best.noteIdx};
    caretGap=null;
    // Sound the note you touched. On a multi-stave score the quickest way to
    // know which part you have landed on is to hear it.
    const tapped=parts[best.partIdx]?.notes[best.noteIdx];
    if(tapped && !tapped.rest && (tapped.midiVals||[]).length){
      auditionPreview(tapped.midiVals, parts[best.partIdx].instId);
    }
    render(); updateSelectionUI(); switchTab('notes');
  } else {
    // Tapped empty space — drop an insertion cursor in the nearest gap.
    const g=gapFromTap(cx,cy);
    apIdx=g.partIdx; caretGap=g; selectedNote=null;
    render(); updateSelectionUI(); switchTab('notes');
  }
});
// Which (part, gap-index) an empty-space tap corresponds to: nearest staff by
// vertical distance, then count how many of that part's notes sit left of the tap.
// Picks the staff nearest a tap by its row band (TP + pi*PG), not by scanning
// notePositions — a part with zero notes anywhere (a freshly added instrument,
// or a paste destination that hasn't been written into yet) has no entries in
// notePositions at all, so the old nearest-note search could never land on it
// and silently snapped the tap to whichever staff already had notes.
function gapFromTap(cx,cy){
  const numP=parts.length;
  let bestPart=Math.round((cy/scoreZoom-TP-PG/2)/PG);
  bestPart=Math.max(0,Math.min(numP-1,bestPart));
  const inPart=notePositions.filter(p=>p.partIdx===bestPart);
  let index=0;
  inPart.forEach(p=>{ if(cx>p.x) index=Math.max(index,p.noteIdx+1); });
  return {partIdx:bestPart,index};
}
// Positions the insertion-cursor line inside #score-div (scrolls with content).
function renderCaret(){
  const div=document.getElementById('score-div');
  if(!div)return;
  let caret=document.getElementById('score-caret');
  if(!caret){ caret=document.createElement('div'); caret.id='score-caret'; div.appendChild(caret); }
  if(!caretGap){ caret.style.display='none'; return; }
  const pn=notePositions.filter(p=>p.partIdx===caretGap.partIdx);
  const at=pn.find(p=>p.noteIdx===caretGap.index);
  let x;
  if(at) x=at.x-14*scoreZoom;
  else if(pn.length) x=Math.max(...pn.map(p=>p.x))+34*scoreZoom;
  else x=(FX+30)*scoreZoom;
  // VexFlow draws the 5 staff lines starting ~40px below the stave's sy
  // (default space-above); center the caret over that band (sy+40 .. sy+80).
  const y=(TP+caretGap.partIdx*PG+34)*scoreZoom;
  caret.style.cssText='position:absolute;left:'+x+'px;top:'+y+'px;width:2.5px;height:'+(52*scoreZoom)+'px;background:#2980b9;border-radius:2px;pointer-events:none;box-shadow:0 0 3px rgba(41,128,185,.6);';
  caret.style.display='block';
}
