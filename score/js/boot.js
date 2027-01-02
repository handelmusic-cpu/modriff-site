// ═══════════════════════════════════════════════════════════════════════
// mõdStäff — Keyboard entry, the guided tour, and starting the app
// ═══════════════════════════════════════════════════════════════════════
// Part of a single shared script, split across files so a change to one
// concern is not a change inside a five-thousand-line file. These load as
// ordinary scripts, in the order index.html lists them, and share one global
// scope exactly as they did when they were one block — see js/README.md for
// why it is not ES modules.

// ═══════════════════════════════════════════════════════
// Computer-keyboard entry, with Sibelius's keys
// ═══════════════════════════════════════════════════════
// The keys do what they do in Sibelius wherever mõdStäff has the thing they do. Two
// additions: Alt+number stands in for the numeric keypad, which a laptop does not have,
// and 0 and . work from the main keyboard. Never while typing in a real text field
// (lyrics, BPM, song name), in a dialog, or during the tour.
const MAC=/Mac|iP(hone|ad|od)/.test(navigator.platform||navigator.userAgent||'');
const PAD_DUR={1:'32',2:'16',3:'8',4:'q',5:'h',6:'w'}, PAD_ACC={7:'n',8:'#',9:'b'};
// The keypad's top row, left to right, is accent, staccato, tenuto; a Mac keypad has
// different characters on those keys.
const PAD_ART=MAC?{NumpadEqual:'a>',NumpadDivide:'a.',NumpadMultiply:'a-'}:{NumpadDivide:'a>',NumpadMultiply:'a.',NumpadSubtract:'a-'};
// An accidental from the keypad is for the next note only; the on-screen buttons stay put.
let _accOnce=false;
function padKey(d){
  if(PAD_DUR[d]) setDur(PAD_DUR[d]);
  else if(PAD_ACC[d]){ if(hasSelection()) setSelAcc(PAD_ACC[d]); else { _accOnce=selAcc!==PAD_ACC[d]; setAcc(_accOnce?PAD_ACC[d]:'key'); } }
  else if(d===0) restKey();
}
function restKey(){ if(hasSelection()) removeSelected(); else addRest(); }
function openMarks(sub){ switchTab('markings'); switchSubTab(sub); }
// Each returns false when it has nothing to do with the key, which the browser then keeps.
function commandKey(e,k){
  const low=k.toLowerCase(), digit=/^Digit([2-9])$/.exec(e.code||'');
  // By the key as well as the character: a Mac app may hand Command+. over as Escape.
  if(k==='.'||k==='>'||e.code==='Period'){
    if(e.metaKey) dotThisNote(); else onNoteBeforeCursor(()=>toggleArt(k==='>'||e.shiftKey?'a>':'a.'));
    return true;
  }
  if(low==='z'){ e.shiftKey?redo():undo(); return true; }
  if(low==='y'){ redo(); return true; }
  if(k==='ArrowLeft'||k==='ArrowRight'){ if(e.altKey) return false; moveByBar(k==='ArrowRight'?1:-1,e.shiftKey); return true; }
  if(k==='ArrowUp'||k==='ArrowDown'){
    const up=k==='ArrowUp'?1:-1;
    if(e.altKey) moveByStaff(-up); else onNoteBeforeCursor(()=>stepSelNote(7*up));
    return true;
  }
  if(e.altKey) { if(e.code==='KeyT'){ openMarks('tempo'); return true; } return false; }
  if(digit){ tupletKey(+digit[1]); return true; }
  if(e.shiftKey) return false;
  if(low==='r'){ toggleRehearsal(); return true; }   // Shift with it still reloads the page
  if(low==='a'){ selectAll(); return true; }
  if(low==='c') return copySelection();
  if(low==='x'){ if(!hasSelection()) return false; cutSelection(); return true; }
  if(low==='v'){ if(!clipboard) return false; pasteClipboard(); return true; }
  if(low==='l'){ openMarks('lyrics'); document.getElementById('lyric-inp').focus(); return true; }
  if(low==='e'){ openMarks('dyn'); return true; }
  if(k==='Backspace'||k==='Delete'){ if(!hasSelection()) return false; closeSelectionGap(); return true; }
  if(k==='['){ if(playing) stopScore(); rewindToStart(); return true; }
  if(k==='Home'||k==='End'){ scrollStaff(k==='Home'?-1:1,true); return true; }
  return false;
}
function scrollStaff(dir,all){
  const w=document.getElementById('score-wrap');
  w.scrollTo({left:all?(dir<0?0:w.scrollWidth):w.scrollLeft+dir*w.clientWidth*.9,top:w.scrollTop,behavior:SCROLL_BEHAVIOR});
}
function plainKey(e,k){
  const code=e.code||'', shift=e.shiftKey, alt=e.altKey;
  const pad=/^Numpad([0-9])$/.exec(code), num=/^Digit([0-9])$/.exec(code);
  if(pad||(num&&alt)){ padKey(+(pad||num)[1]); return true; }
  if(PAD_ART[code]){ toggleArt(PAD_ART[code]); return true; }
  const arrow={ArrowUp:1,ArrowDown:-1,ArrowRight:1,ArrowLeft:-1}[k];
  if(arrow){
    const upDown=k==='ArrowUp'||k==='ArrowDown';
    if(upDown){
      if(alt&&shift) onNoteBeforeCursor(()=>moveSelNote(arrow));
      else if(alt) cycleChordPitch(arrow);
      else if(shift) extendSelection(0,-arrow);
      else onNoteBeforeCursor(()=>stepSelNote(arrow));
    }
    else if(alt) return false;
    else if(shift&&hasSelection()) extendSelection(arrow,0);
    else { if(getRange()) collapseRangeToHead(); moveSelection(arrow); }
    return true;
  }
  if(k==='PageUp'||k==='PageDown'){ if(!shift) return false; onNoteBeforeCursor(()=>moveSelNote(k==='PageUp'?1:-1)); return true; }
  if(alt) return false;
  if(num){ const d=+num[1]; if(d===0) restKey(); else if(d>1) onNoteBeforeCursor(()=>addInterval(d,shift)); return true; }
  if(/^[a-g]$/i.test(k)){
    // Caps Lock types capitals too, so it is the Shift key itself that means "into the chord".
    if(shift) onNoteBeforeCursor(()=>addLetterAbove(k.toUpperCase())); else { enterLetterKey(k.toUpperCase()); if(_accOnce){ _accOnce=false; setAcc('key'); } }
    return true;
  }
  switch(k.toLowerCase()){
    case 'r': onNoteBeforeCursor(repeatSelection); return true;
    case '.': toggleDot(); return true;
    case 's': slurOnSelection(); return true;
    case 'x': onNoteBeforeCursor(flipStems); return true;
    case 'q': openClefs(); return true;
    case 'n': switchTab('notes'); return true;
    case 'i': case 'm': switchTab('parts'); return true;
    case 'k': case 't': switchTab('score'); return true;
    case 'l': openMarks('dyn'); return true;
    case 'h': hairpinOnSelection(shift?'decresc':'cresc'); return true;
    case 'p': if(playing) stopScore(true); playScore(); return true;
    case ' ': playing?stopScore():playScore(); return true;
    case '?': openSheet('keys'); return true;
    case 'escape': if(playing) stopScore(); else if(hasSelection()||caretGap||copyMode) clearSelection(); return true;
    case 'backspace': hasSelection()?eraseBack():deleteLastNote(); return true;
    case 'delete': hasSelection()?removeSelected():deleteLastNote(); return true;
    case 'home': case 'end': scrollStaff(k==='Home'?-1:1); return true;
  }
  return false;
}
function keyIsForStaff(t){
  if(t && (t.tagName==='INPUT'||t.tagName==='TEXTAREA'||t.isContentEditable)) return false;
  if(typeof tourActive!=='undefined' && tourActive) return false;
  // A dialog is in front; its own handler owns Enter and Escape, and a letter
  // key must not quietly write a note onto the staff behind it.
  return !document.getElementById('app-sheet')?.classList.contains('on');
}
document.addEventListener('keydown', e=>{
  if(!keyIsForStaff(e.target)) return;
  // Songs or the ··· menu is open: Escape closes it, and nothing else may
  // write onto the staff hidden behind it.
  if(typeof sheetOpen==='function' && sheetOpen()){
    if(e.key==='Escape'){ e.preventDefault(); closeSheet(); }
    else if(/^[1-4]$/.test(e.key)&&document.getElementById('sheet-clef').classList.contains('on')){ e.preventDefault(); closeSheet(); putClef(CLEFS[e.key-1][0]); }
    return;
  }
  if((e.ctrlKey||e.metaKey)?commandKey(e,e.key):plainKey(e,e.key)) e.preventDefault();
});
// The same three from a menu bar (the Mac app's Edit menu), which sends no key press.
[['copy',copySelection],['cut',()=>hasSelection()&&(cutSelection(),true)],['paste',()=>clipboard&&(pasteClipboard(),true)]].forEach(([type,act])=>
  document.addEventListener(type,e=>{
    if(!keyIsForStaff(e.target)||sheetOpen()||String(window.getSelection?.()||'')) return;
    if(act()) e.preventDefault();
  }));

// The list behind ··· > Keyboard shortcuts, and the ? key.
const CMD=MAC?'⌘':'Ctrl+', ALT=MAC?'⌥':'Alt+', SHIFT=MAC?'⇧':'Shift+';
const SHORTCUTS=[
  ['Write',[['A – G','Write that note'],[SHIFT+'A – G','Add it to the chord'],['2 – 9','Add an interval above'],[SHIFT+'2 – 9','Add an interval below'],
    ['0','Rest'],['S','Slur, or tie if it is the same note'],['R','Repeat the note or passage'],[CMD+'2 – 9','Tuplet ('+CMD+'3 is a triplet)'],['Delete','Turn into a rest'],[CMD+'Delete','Delete and close the gap']]],
  ['Number keypad, or '+ALT+'number',[['1  2  3  4  5  6','32nd, 16th, 8th, quarter, half, whole'],['.','Dot'],['7  8  9','Natural, sharp, flat'],
    ['Ctrl+.  Ctrl+>','Staccato, accent'],...(MAC?[['⌘.','Dot this note only, on or off']]:[]),
    [MAC?'=  /  *':'/  *  -','Accent, staccato, tenuto (keypad only)']]],
  ['Move a note',[['↑  ↓','One step'],[CMD+'↑  ↓','An octave'],[SHIFT+ALT+'↑  ↓','A half step'],['X','Flip the stem or beam']]],
  ['Get around',[['←  →','Previous or next note'],[CMD+'←  →','Previous or next bar'],[ALT+'↑  ↓','Pick a note in the chord'],[CMD+ALT+'↑  ↓','Staff above or below'],
    [SHIFT+'←  →','Extend the selection'],[CMD+SHIFT+'←  →','Extend it by a bar'],[SHIFT+'↑  ↓','Extend it to another staff'],[CMD+'A','Select all'],['Esc','Stop, or clear the selection'],['Home  End','Scroll the staff']]],
  ['Edit',[[CMD+'Z',  'Undo'],[MAC?'⇧⌘Z':'Ctrl+Y','Redo'],[CMD+'C  '+CMD+'X  '+CMD+'V','Copy, cut, paste']]],
  ['Play',[['Space','Play or stop'],['P','Play from the selection'],[CMD+'[','Back to the start']]],
  ['Open',[['H  '+SHIFT+'H','Crescendo or diminuendo under the selection'],['I','Instruments'],['M','Volumes'],['K  T','Key, time signature'],[CMD+'E','Dynamics'],[CMD+'L','Lyrics'],[CMD+ALT+'T','Tempo'],['Q','Clefs'],[CMD+'R','Add or remove a rehearsal mark'],['?','This list']]]
];
(()=>{
  const host=document.getElementById('keys-list'); if(!host) return;
  SHORTCUTS.forEach(([title,rows])=>{
    host.appendChild(el('h3','sec',title));
    const list=el('dl','keys');
    rows.forEach(([keys,does])=>{ list.appendChild(el('dt',null,keys)); list.appendChild(el('dd',null,does)); });
    host.appendChild(list);
  });
})();

// ═══════════════════════════════════════════════════════
// Guided tour (hybrid walkthrough + spotlight on the real controls)
// ═══════════════════════════════════════════════════════
const TOUR=[
  {title:'Welcome to mõdStäff', text:'A quick tour of everything the app can do. Tap Next to step through — or Skip anytime. You can reopen it from the ··· menu.'},
  {tab:'notes', sel:'#note-grid', title:'Write notes', text:'Tap a letter (C–B) to add that note. Each one lands in the octave closest to the note before it, so melodies flow naturally. The last button adds a rest.'},
  {tab:'notes', sel:'#score-wrap', title:'The cursor', text:'Tap a note on the staff to select it (it turns blue). New notes insert right after it — so you can add music in the middle, not just the end. Tap an empty spot to drop the blue cursor where the next note will go.'},
  {tab:'notes', sel:'#quick-edit-bar', title:'Change or delete a note', text:'Delete leaves a rest. Tap a pitch to fill it without moving the next beat. To shift later notes earlier, scroll to Delete & close gap. Pick a chord pitch to edit it alone.'},
  {tab:'notes', sel:'#tab-bar', title:'The tabs', text:'Each tab opens its tools just above it. They also show where you are: the note length you’re writing, the part, the key and time. Tap the open tab again to fold it away and give the staff more room.'},
  {tab:'notes', sel:'#dur-row', title:'Note length & octave', text:'Pick whole, half, quarter, 8th, 16th, 32nd — and the dot for dotted rhythms. With a note selected, tapping a length changes that note; later notes stay on their beats. “Octave” shifts notes up or down.'},
  {tab:'notes', sel:'#acc-row', title:'Sharps & flats', text:'“Key” follows the key signature automatically; ♯ ♭ ♮ force an accidental on the notes you enter.'},
  {tab:'chords', sel:'#panel-chords', title:'Chords', text:'Tap a chord to drop the whole thing in at once. “7th” adds the seventh; “Build” lets you stack a custom chord note by note.'},
  {tab:'markings', sel:'#panel-markings', title:'Markings', text:'Dynamics (p, f, cresc.), articulations (accent, staccato), lyrics, and drumline rudiments (rolls, flams, stickings). They apply to a selected note, or attach to your next note. Tempo marks sit above the whole score.'},
  {tab:'parts', sel:'#panel-parts', title:'Instruments & parts', text:'Each staff is a part — tap one to make it active for writing. Add instruments: strings, brass, voices, and percussion including single-line snare/bass drum, 5-line marching tenors & basses, and a 5-line drum set.'},
  {tab:'score', sel:'#panel-score', title:'Key, time & tempo', text:'Set the tempo, key and time signature, add rehearsal marks, and add repeats — repeat barlines and “repeat previous measure” (%) symbols that actually play back.'},
  {sel:'.tb.play', title:'Play it back', text:'Play and stop your song here. The staff scrolls to follow along as it plays.'},
  {tab:'proj', sel:'#panel-proj', title:'Your songs', text:'Tap the song’s name to get here. Songs auto-save; you can also save a file, import MIDI or MusicXML, export, and print the full score or one part.'},
  {sel:'#menu-btn', title:'Everything else', text:'Select a passage, clear, loop, light mode, staff size and this tour again all live under ···. Now go make some music.'}
];
let tourIdx=0, tourActive=false;
function startTour(){
  tourActive=true; tourIdx=0;
  closeSheet();
  document.body.classList.remove('drawer-closed');
  if(parts[apIdx]&&parts[apIdx].notes.length){ selectedNote={partIdx:apIdx,noteIdx:0}; caretGap=null; render(); updateSelectionUI(); }
  buildTourDom();
  tourStep(0);
  safeStore.set('mn_tutorial_seen','1');
}
function buildTourDom(){
  if(document.getElementById('tour-overlay'))return;
  const ov=document.createElement('div'); ov.id='tour-overlay';
  ov.innerHTML='<div id="tour-hole"></div><div id="tour-card">'
    +'<div id="tour-title"></div><div id="tour-text"></div><div id="tour-dots"></div>'
    +'<div id="tour-btns"><button id="tour-skip">Skip</button><span style="flex:1"></span><button id="tour-back">Back</button><button id="tour-next">Next ›</button></div>'
    +'</div>';
  document.body.appendChild(ov);
  document.getElementById('tour-skip').onclick=endTour;
  document.getElementById('tour-back').onclick=()=>{ if(tourIdx>0) tourStep(tourIdx-1); };
  document.getElementById('tour-next').onclick=()=>{ if(tourIdx<TOUR.length-1) tourStep(tourIdx+1); else endTour(); };
  window.addEventListener('resize', tourReposition);
}
function tourStep(i){
  tourIdx=i; const step=TOUR[i];
  if(step.tab) switchTab(step.tab); else closeSheet();
  requestAnimationFrame(()=>positionTour(step,i));
}
function positionTour(step,i){
  document.getElementById('tour-title').textContent=step.title;
  document.getElementById('tour-text').textContent=step.text;
  document.getElementById('tour-dots').innerHTML=TOUR.map((_,k)=>'<span style="width:6px;height:6px;border-radius:50%;display:inline-block;margin:0 3px;background:'+(k===i?'var(--accent)':'var(--muted2)')+'"></span>').join('');
  document.getElementById('tour-back').style.visibility=(i===0)?'hidden':'visible';
  document.getElementById('tour-next').textContent=(i===TOUR.length-1)?'Done ✓':'Next ›';
  const hole=document.getElementById('tour-hole'), card=document.getElementById('tour-card');
  const el=step.sel?document.querySelector(step.sel):null;
  const r=el?el.getBoundingClientRect():null;
  const vh=window.innerHeight, margin=8;
  // Cap how tall the card can ever get before measuring anything below — on a
  // short phone screen this forces the description to scroll internally
  // instead of the card (and its Next/Skip buttons) growing past the edge.
  card.style.maxHeight=(vh-margin*2)+'px';
  card.style.transform='translateX(-50%)'; // horizontal-only from here on, so pixel top/bottom math below isn't fighting a translateY too
  if(r && r.width>0 && r.height>0){
    const pad=6;
    hole.style.display='block';
    hole.style.left=(r.left-pad)+'px'; hole.style.top=(r.top-pad)+'px';
    hole.style.width=(r.width+pad*2)+'px'; hole.style.height=(r.height+pad*2)+'px';
    card.style.maxWidth='340px'; card.style.width='calc(100% - 24px)';
    // Put the card in the roomy staff area when the target is low; below it when high.
    if(r.top < vh*0.42){ card.style.top=(r.bottom+14)+'px'; card.style.bottom='auto'; }
    else { card.style.top='auto'; card.style.bottom=(vh-r.top+14)+'px'; }
    card.style.left='50%';
  } else {
    hole.style.display='none';
    card.style.maxWidth='340px'; card.style.width='calc(100% - 24px)';
    card.style.left='50%'; card.style.top='50%'; card.style.bottom='auto';
  }
  // Safety net: whatever the branch above computed, make sure the card ends
  // up fully on-screen. A spotlighted control near the top/bottom edge of a
  // short phone (plus a longer description) could otherwise push the
  // Next/Skip/Back buttons past the viewport with no scroll (body is
  // overflow:hidden) and no pinch-zoom (viewport is pinned) to reach them —
  // silently bricking the tour until the page is reloaded. Do not remove.
  const cr=card.getBoundingClientRect();
  let top = (!r||!(r.width>0&&r.height>0)) ? (vh-cr.height)/2 : cr.top;
  top=Math.max(margin, Math.min(top, vh-margin-cr.height));
  card.style.top=top+'px'; card.style.bottom='auto';
}
function tourReposition(){ if(tourActive) positionTour(TOUR[tourIdx],tourIdx); }
function endTour(){
  tourActive=false;
  const ov=document.getElementById('tour-overlay'); if(ov)ov.remove();
  window.removeEventListener('resize', tourReposition);
  selectedNote=null; caretGap=null; render(); updateSelectionUI();
  safeStore.set('mn_tutorial_seen','1');
}

// ═══════════════════════════════════════════════════════
// Boot
// ═══════════════════════════════════════════════════════
// ── Accessible names ────────────────────────────────────
// 19 controls were glyph-only or a bare SVG with no text, title or label, so
// a screen reader announced them as "button" and nothing else. Applied here
// rather than inline so the wording stays in one place — several of these
// buttons have their visible glyph rewritten by refreshDurIcons().
const ARIA_LABELS={
  'd-w':'Whole note','d-h':'Half note','d-q':'Quarter note','d-8':'Eighth note',
  'd-16':'Sixteenth note','d-32':'Thirty-second note','d-dot':'Dotted note',
  'qe-d-w':'Whole note','qe-d-h':'Half note','qe-d-q':'Quarter note','qe-d-8':'Eighth note',
  'qe-d-16':'Sixteenth note','qe-d-32':'Thirty-second note','qe-d-dot':'Dotted note',
  'rest-btn':'Add a rest',
  'a-key':'Follow the key signature','a-n':'Natural','a-s':'Sharp','a-f':'Flat',
  'a-ss':'Double sharp','a-ff':'Double flat',
  'd-tuplet':'Toggle tuplet',
  'btn-chord7':'Add sevenths to the chord buttons','btn-chord-mode':'Build a chord note by note',
  'theme-btn':'Switch between light and dark interface',
};
const ARIA_BY_SELECTOR=[
  ['.tb.play','Play the score'],
  ['.tb.stop','Stop playback'],
];
function applyAriaLabels(){
  for(const [id,label] of Object.entries(ARIA_LABELS)){
    const el=document.getElementById(id);
    if(el && !el.getAttribute('aria-label')) el.setAttribute('aria-label',label);
  }
  for(const [sel,label] of ARIA_BY_SELECTOR){
    const el=document.querySelector(sel);
    if(el && !el.getAttribute('aria-label')) el.setAttribute('aria-label',label);
  }
  // The accidental buttons appear twice (quick-edit bar and the Selected
  // panel) and carry no id, so name them by what they do.
  document.querySelectorAll('[onclick^="setSelAcc"]').forEach(el=>{
    if(el.getAttribute('aria-label'))return;
    const t=(el.textContent||'').trim();
    el.setAttribute('aria-label', t==='♯'?'Make this note sharp':t==='♭'?'Make this note flat':'Make this note natural');
  });
  // The octave/tuplet steppers are bare − and + next to their own labels;
  // sighted users get that from proximity, screen readers need it said.
  document.querySelectorAll('#tup-row .chip').forEach(el=>{
    const t=(el.textContent||'').trim();
    if(el.getAttribute('aria-label')||el.getAttribute('title')) return;
    if(t==='−') el.setAttribute('aria-label','Octave down');
    if(t==='+') el.setAttribute('aria-label','Octave up');
  });
}

initTheme();
pitchView=safeStore.get('mn_pitchview')==='concert'?'concert':'written';
{ const z=parseFloat(safeStore.get('mn_zoom')); if(z && z>=MIN_ZOOM && z<=MAX_ZOOM) scoreZoom=z; }
setAcc('key');clearArts();setDyn(null);syncTempoUI();
refreshDurIcons();
relabelNoteButtons();
renderDiatonicChords();
initProjects();
syncKeyTimeUI();  // the Key & time tab's reading, for a first song that was never "loaded"
applyKeyHue();   // initProjects() may have loaded a song in another key
applyAriaLabels();
applyPitchView(pitchView);
render();
initMidi();
document.getElementById('bpm-inp').addEventListener('change',()=>{ setSongBpm(songBpm()); marksChanged(); });
document.getElementById('tempo-num').addEventListener('change',function(){ setTempoNumber(this.value); });
// A song handed over by another mõd app arrives in the link (#mod=…, see js/suite.js) and
// opens as a new song. The tour waits for another visit rather than covering it.
let _handoff=null;
try{ _handoff=window.ModSuite ? ModSuite.receive() : null; }catch(e){}
if(_handoff){
  try{
    const name=_handoff.title||('From '+(_handoff.fromName||'another mõd app'));
    if(_handoff.kind==='midi') importToProject(name, midiToData(parseMIDI(_handoff.data.buffer.slice(_handoff.data.byteOffset,_handoff.data.byteOffset+_handoff.data.byteLength))));
    else if(_handoff.kind==='musicxml') importToProject(name, parseMusicXML(_handoff.data));
    else throw new Error('This version of mõdStäff can\'t open "'+_handoff.kind+'" yet.');
    // mõdRïff titles its charts "mõdRïff: A♭ - D♭ - …"; don't say the app's name twice.
    const from=_handoff.fromName||'another mõd app';
    toast(name.startsWith(from)?'Opened '+name:'Opened from '+from+': '+name);
  }catch(e){ sheetTell('Could not open the song', e.message); console.error(e); }
} else if(!safeStore.get('mn_tutorial_seen')) setTimeout(()=>{ if(!window.__openedFile) startTour(); }, 500);   // nor over a file the app was opened with (js/native.js)

// Register the worker last, so a failure here can never hold up the app.
// Opened straight off disk there is no worker (and no origin to scope one
// to) — the app still runs, it just isn't installable.
if('serviceWorker' in navigator && location.protocol.startsWith('http')){
  window.addEventListener('load',()=>{
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}
