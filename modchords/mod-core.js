/* mod-core.js — the music theory every mõd app shares.
 *
 * One file, no dependencies, no DOM, no clock: pure functions over numbers and strings, so the
 * same copy runs
 *   · in a page:            <script src="mod-core.js"></script>  ->  window.ModCore
 *   · under node:           const ModCore = require('./mod-core.js')
 *   · in Max 9's [v8]:      include("mod-core.js") / require  ->  globalThis.ModCore
 *   · in a [jweb] page:     as in a page
 *
 * Where it came from:
 *   · chords, modes, borrowed chords, secondary dominants, 5-limit tuning — mõdRïff, copied
 *     verbatim by tools/lift-modriff.mjs (the block between the LIFTED markers). The app's
 *     chord parser is tested against Tonal's whole dictionary; test/modriff-parity.test.js
 *     keeps this copy identical to the app's.
 *   · the scale list — mõdKeys and mõdRïff (the same 36 scales).
 *   · pitch sets with pure ratios, note spelling by degree, pulse timing — mõdVïz.
 *   · the MIDI file writer — suite/mod-suite.js, plus a key signature.
 *   · the key-signature rule — mõdRïff's _midiKeySig, with its globals made arguments.
 *
 * Conventions: a pitch class (pc) is 0-11 with C = 0. MIDI 60 is C4. Intervals ("ivs") are
 * semitones above a chord's root, ascending, and may pass the octave (14 is the 9th).
 * Rhythm positions are in cycles (mõdVïz) or quarter notes (MIDI), never seconds, so nothing
 * here depends on a clock — the host's transport supplies time.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.ModCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
'use strict';

var VERSION = '0.1.0';

// ── BEGIN LIFTED FROM modriff/index.html @ 427709a (tools/lift-modriff.mjs; do not edit by hand) ──
const NOTE_FLAT = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];

const NOTE_SHARP = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];

const SHARP_ROOTS = new Set([7,2,9,4,11]);

const FLAT_ROOTS = new Set([5,10,3,8,1,6]);

const MAJOR_STEPS = [0,2,4,5,7,9,11];

const MINOR_STEPS = [0,2,3,5,7,8,10];

const MAJOR_TRIAD_Q = [0,1,1,0,0,1,2]; // 0=maj 1=min 2=dim

const MINOR_TRIAD_Q = [1,2,0,1,1,0,0];

const MAJOR_7TH_T = ['maj7','min7','min7','maj7','dom7','min7','halfdim'];

// The tonic seventh of natural minor is min7, not minMaj7. A minMaj7 needs a
// ♮7 (11 semitones), which is not in MINOR_STEPS at all — so the "diatonic"
// tonic was the one chord in the row sounding a note from outside the scale,
// clashing with the ♭7 the bass and melody generators take from that scale.
// The mMaj7 tonic belongs to harmonic minor, which this app already carries
// as its own mode (MODES.harmonic_minor) and spells correctly there.
const MINOR_7TH_T = ['min7','halfdim','maj7','min7','min7','maj7','dom7'];

const MAJOR_NUMS = ['I','ii','iii','IV','V','vi','vii°'];

const MINOR_NUMS = ['i','ii°','♭III','iv','v','♭VI','♭VII'];

// Functional category: 'tonic'|'subdom'|'dom'|'modal'
const MAJOR_FUNC = ['tonic','subdom','tonic','subdom','dom','tonic','dom'];

const MINOR_FUNC = ['tonic','dom','modal','subdom','dom','modal','modal'];

// ── Church modes & extended scale lookup ──
const MODES = {
 major: {
 steps:[0,2,4,5,7,9,11], triadQ:[0,1,1,0,0,1,2],
 seventh:['maj7','min7','min7','maj7','dom7','min7','halfdim'],
 nums:['I','ii','iii','IV','V','vi','vii°'],
 func:['tonic','subdom','tonic','subdom','dom','tonic','dom'],
 label:'Major'
 },
 dorian: {
 steps:[0,2,3,5,7,9,10], triadQ:[1,1,0,0,1,2,0],
 seventh:['min7','min7','maj7','dom7','min7','halfdim','maj7'],
 nums:['i','ii','♭III','IV','v','vi°','♭VII'],
 func:['tonic','subdom','modal','subdom','dom','modal','modal'],
 label:'Dorian'
 },
 phrygian: {
 steps:[0,1,3,5,7,8,10], triadQ:[1,0,0,1,2,0,1],
 seventh:['min7','maj7','dom7','min7','halfdim','maj7','min7'],
 // ♭vii is lower-case here on purpose: Phrygian's seventh degree carries a
 // minor triad (in E Phrygian that's D–F–A), unlike natural minor's major
 // ♭VII. It read as "♭VII" — a major numeral over a chord the app was
 // correctly playing, and still labelling, as minor.
 nums:['i','♭II','♭III','iv','v°','♭VI','♭vii'],
 func:['tonic','dom','modal','subdom','dom','modal','modal'],
 label:'Phrygian'
 },
 lydian: {
 steps:[0,2,4,6,7,9,11], triadQ:[0,0,1,2,0,1,1],
 seventh:['maj7','dom7','min7','halfdim','maj7','min7','min7'],
 nums:['I','II','iii','#iv°','V','vi','vii'],
 func:['tonic','dom','tonic','dom','dom','tonic','subdom'],
 label:'Lydian'
 },
 mixolydian: {
 steps:[0,2,4,5,7,9,10], triadQ:[0,1,2,0,1,1,0],
 seventh:['dom7','min7','halfdim','maj7','min7','min7','maj7'],
 nums:['I','ii','iii°','IV','v','vi','♭VII'],
 func:['tonic','subdom','dom','subdom','tonic','tonic','modal'],
 label:'Mixolydian'
 },
 minor: {
 steps:[0,2,3,5,7,8,10], triadQ:[1,2,0,1,1,0,0],
 // i7 is min7 — see the note on MINOR_7TH_T above.
 seventh:['min7','halfdim','maj7','min7','min7','maj7','dom7'],
 nums:['i','ii°','♭III','iv','v','♭VI','♭VII'],
 func:['tonic','dom','modal','subdom','dom','modal','modal'],
 label:'Minor'
 },
 locrian: {
 steps:[0,1,3,5,6,8,10], triadQ:[2,0,1,1,0,0,1],
 seventh:['halfdim','maj7','min7','min7','maj7','dom7','min7'],
 nums:['i°','♭II','♭iii','iv','♭V','♭VI','♭vii'],
 func:['tonic','dom','tonic','subdom','modal','modal','modal'],
 label:'Locrian'
 },
 harmonic_minor: {
 steps:[0,2,3,5,7,8,11], triadQ:[1,2,3,1,0,0,2],
 seventh:['minMaj7','halfdim','augMaj7','min7','dom7','maj7','dim7'],
 nums:['i','ii°','♭III+','iv','V','♭VI','vii°'],
 func:['tonic','dom','modal','subdom','dom','modal','dom'],
 label:'Harm. Min.'
 },
 // ── Hijaz / Phrygian dominant ──
 // The 12-tone maqam — the same scale as flamenco's Andalusian cadence,
 // klezmer's Ahava Rabbah and the 5th mode of harmonic minor. Its chord
 // table is derived from the scale rather than chosen: stack the scale's own
 // thirds on each degree and every one lands on a triad the app already
 // knows, with a seventh already in the SEVENTH table, so it needed nothing
 // added to the engine. The ♭II is the characteristic chord — I–♭II is the
 // Phrygian cadence this scale exists for.
 hijaz: {
 steps:[0,1,4,5,7,8,10], triadQ:[0,0,2,1,2,3,1],
 seventh:['dom7','maj7','dim7','minMaj7','halfdim','augMaj7','min7'],
 nums:['I','♭II','iii°','iv','v°','♭VI+','♭vii'],
 func:['tonic','subdom','dom','subdom','dom','modal','modal'],
 label:'Hijaz'
 },
 // ── Pentatonics: five degrees, not seven ──
 // Every other entry here is a seven-note scale whose chords come from
 // stacking its own thirds. That does not work on a pentatonic: stack the
 // scale's own "thirds" in C major pentatonic and degree 1 gives C–E–A, a
 // sixth chord, not a triad. Pentatonic is a melodic scale — in practice you
 // play it over the chords of its parent key — so the qualities below are the
 // parent scale's, read at the five degrees the pentatonic actually has.
 // C major pentatonic is C D E G A, which in C major is I ii iii V vi; C minor
 // pentatonic is C E♭ F G B♭, which in C minor is i ♭III iv v ♭VII. Both are
 // what you would actually comp behind the scale, and the chord a pentatonic
 // leaves out (IV in major) still reaches you through the Borrowed row, since
 // getAllBorrowed() offers every parent-scale root the mode itself lacks.
 major_pent: {
 steps:[0,2,4,7,9], triadQ:[0,1,1,0,1],
 seventh:['maj7','min7','min7','dom7','min7'],
 nums:['I','ii','iii','V','vi'],
 func:['tonic','subdom','tonic','dom','tonic'],
 label:'Maj Pent'
 },
 minor_pent: {
 steps:[0,3,5,7,10], triadQ:[1,0,1,1,0],
 seventh:['min7','maj7','min7','min7','dom7'],
 nums:['i','♭III','iv','v','♭VII'],
 func:['tonic','modal','subdom','dom','modal'],
 label:'Min Pent'
 },
 // Minor pentatonic plus the ♭5 — six degrees. Harmonised the same way the
 // pentatonics are, because a blues has the same split between what you play
 // and what the band plays: the melody leans on ♭3 and ♭5 while the changes
 // underneath are I7 IV7 V7, all dominant, all with a natural 3rd. Comping a
 // C blues on Cm because the scale has an E♭ is the one thing this must not
 // teach. So the qualities below are the blues' real harmony:
 //
 //   I7  ♭III  IV7  ♯iv°7  V7  ♭VII
 //
 // ♯iv°7 is the bar-6 diminished of a jazz blues (F♯°7 in C) — the ♭5 in the
 // scale is exactly the note it is built on. ♭VII is the backdoor, ♭III the
 // rock/blues flat-third chord. Nothing invented; these are the changes.
 blues: {
 steps:[0,3,5,6,7,10], triadQ:[0,0,0,2,0,0],
 seventh:['dom7','maj7','dom7','dim7','dom7','dom7'],
 nums:['I7','♭III','IV7','♯iv°','V7','♭VII'],
 func:['tonic','modal','subdom','dom','dom','modal'],
 label:'Blues'
 },
};

const TRIAD = { 0:[0,4,7], 1:[0,3,7], 2:[0,3,6], 3:[0,4,8] }; // 3=augmented

const SEVENTH = {
 maj7:[0,4,7,11], min7:[0,3,7,10], dom7:[0,4,7,10],
 halfdim:[0,3,6,10], dim7:[0,3,6,9], minMaj7:[0,3,7,11], augMaj7:[0,4,8,11],
 // The whole-tone scale's own seventh: an augmented triad and a ♭7.
 aug7:[0,4,8,10]
};

// Extensions beyond 7th. The recipes the quality menu builds a chord from. They
// are not what a saved chord is: a slot carries the notes it was built with
// (slot.ivs, written by _slotWriteNotes), and a slot from before that is read
// through getIntvs, so editing a recipe here changes chords made from now on and
// the old saves that never had notes written, and nothing else.
const EXTS = {
 triad: (q)=>TRIAD[q]||[0,4,7],
 '7th': (q,t)=>SEVENTH[t]||TRIAD[q],
 '9th': (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+14]; },
 sus2: ()=>[0,2,7],
 sus4: ()=>[0,5,7],
 add9: (q)=>[...(TRIAD[q]||[0,4,7]),14],
 // ── Extended qualities (Pro). Each respects the chord's own triad quality or
 // seventh type where that makes sense, so a ♯11 on a minor degree is built
 // from its minor seventh rather than being forced major. 'alt' and '7sus4'
 // are dominant shapes by definition and are spelled outright. ──
 '6th':   (q)=>[...(TRIAD[q]||[0,4,7]),9],
 '69':    (q)=>[...(TRIAD[q]||[0,4,7]),9,14],
 // A dominant 11 leaves out its major third, the way it is written and voiced
 // nearly everywhere (and the way parseChordSymbol reads "C11"): the 11th is
 // the 4th an octave up, so with the third under it the chord is a sus chord
 // and a major chord at once, with a ♭9 rub between the two. Before 4.9.2.5
 // this kept the third, so the 11 picked from the menu and the C11 typed by
 // name were different chords. Minor 11ths keep theirs — no rub, and m11 is
 // the everyday one — and so does a maj7 11, which is how Tonal spells it.
 '11th':  (q,t)=>{ const s=SEVENTH[t]||TRIAD[q];
                   const keep=(t==='dom7') ? s.filter(x=>x!==4) : s;
                   return [...keep,s[0]+14,s[0]+17]; },
 '#11':   (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+14,s[0]+18]; },
 '13th':  (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+14,s[0]+21]; },
 'b9':    (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+13]; },
 '#9':    (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+15]; },
 'b13':   (q,t)=>{ const s=SEVENTH[t]||TRIAD[q]; return [...s,s[0]+20]; },
 'alt':   ()=>[0,4,10,13,15,20],
 '7sus4': ()=>[0,5,7,10],
 'maj9':  ()=>[0,4,7,11,14],
 'dim7':  ()=>[0,3,6,9],
 'aug':   ()=>[0,4,8],
 // Power chord — root and fifth only. No third, so it carries no major/minor
 // quality at all, which is the point: "C5" sounds the same whether the
 // underlying degree is major, minor or diminished.
 power: ()=>[0,7],
};

// Everything above builds a chord from three fields: a triad quality, a
// seventh type, and ONE key from EXTS. That shape cannot hold a 13♭9 — it is a
// 13th AND a ♭9, two EXTS keys — so one of them had to go, and the chord
// sounded as something else. Same for 7♯9♭13, 9♯11, 7♭9♯11: any chord with
// more than one tension. It also cannot say what it is: a minor slot with
// ext 'b9' sounds as m7♭9 but draws as "Dm" + "b9".
//
// The general model is what a chord actually is:
//
//   { root: 0-11, ivs: [0,4,7,10,13,21], bass: 0-11 | null }
//
// ivs are semitones above the root, ascending and unique. They may pass the
// octave — 13 is the ♭9, 21 the 13th — because a tension written as a 9th is
// voiced as a 9th, not as a crushed 2nd beside the root. There is no "kind"
// of chord any more: a quality is just which numbers are in the set, so no
// symbol has to lose a note to fit.
//
// The old fields stay where they are and still drive everything today:
// chordFromSlot() reads a slot either way, so the call sites of getIntvs can
// move over one at a time, and a slot that never had ivs keeps sounding
// exactly as it did.
//
// Self-contained on purpose — tests/chords/ lifts this block out of the file
// and runs it under node — and only var and function declarations, so code
// that runs before this line in the file can still call into it (the
// temporal dead zone note in CLAUDE.md).
var CHORD_LETTER_PC = {C:0, D:2, E:4, F:5, G:7, A:9, B:11};

// A degree as written in a symbol -> semitones above the root, before its
// sharp or flat. 9/11/13 sit an octave up, for the reason above.
var CHORD_DEGREE_SEMIS = {2:2, 3:4, 4:5, 5:7, 6:9, 7:10, 9:14, 11:17, 13:21};

// An altered 4th or 6th is the 11th or 13th written low: C7♯4 is C7♯11.
var CHORD_ALTER_DEGREE = {4:11, 5:5, 6:13, 9:9, 11:11, 13:13};

// 'C', 'F#', 'B♭' -> 0-11, or null. Sharps and flats stack ("Fx" does not).
function chordNotePc(s){
 const m = /^([A-G])([#♯b♭]*)$/.exec(String(s||'').trim());
 if(!m) return null;
 let pc = CHORD_LETTER_PC[m[1]];
 for(const c of m[2]) pc += (c==='#'||c==='♯') ? 1 : -1;
 return ((pc%12)+12)%12;
}

// Any chord symbol -> {root, ivs, bass, sym}, or null if any part of it is not
// understood. Strict on purpose: the failure this replaces is a chord that
// quietly lost a note, so a symbol it cannot read in full is refused rather
// than played as the part it could.
//
// Not a dictionary. Tonal.js and friends look the quality up in a table of
// known chords, and a table has an edge: C7♭5♭9♯9♭13 and Calt are not in
// Tonal's, and come back empty. This reads a symbol the way a player does —
// a quality, a chord number, then any number of alterations, adds and omits —
// so a combination nobody listed still parses. Tonal is the test oracle for
// every symbol it does know (tests/chords/), and the two agree on all of
// them but the deliberate differences recorded there.
function parseChordSymbol(sym){
 if(typeof sym !== 'string') return null;
 const src = sym.trim();
 const rm = /^([A-G][#♯b♭]?)(.*)$/.exec(src);
 if(!rm) return null;
 const root = chordNotePc(rm[1]);
 let q = rm[2], bass = null;
 // A slash bass is a note name after the LAST slash. "6/9" and "m/maj7" have
 // a slash too, but nothing after it starts with a capital A-G.
 const bm = /\/\s*([A-G][#♯b♭]?)\s*$/.exec(q);
 if(bm){ bass = chordNotePc(bm[1]); q = q.slice(0, bm.index); }
 q = q.replace(/♯/g,'#').replace(/♭/g,'b').replace(/[−–]/g,'-')
      .replace(/\s+/g,'').replace(/6\/9/g,'69');

 let third = 4, fifth = 7, sixth = false, seventh = null, top = 0;
 let maj = null, dim = false, sus = null, power = false, alt = false;
 let num = null;                        // the chord number, once one is read
 const alters = [], adds = [], omit = {};
 const take = re => { const m = re.exec(q); if(m) q = q.slice(m[0].length); return m; };
 let m, first = true, sep = false;
 while(q.length){
  if(take(/^[(),.\/]/)){ sep = true; continue; }
  const afterSep = sep; sep = false;
  // maj before m: "Cmaj7" is not minor. Δ alone is a maj7 (resolved
  // below). "ma" only when it is not the start of "madd9", which is minor.
  // Fake-book minor, before the maj test below would take its M: DMI, GMI7,
  // EMI7(♭5) — how the Real Book and most printed lead sheets spell it.
  if(first && take(/^(MIN|Min|MI|Mi)(?![a-z])/)){ third = 3; first = false; continue; }
  if(num===null && (m = take(/^(maj|Maj|MAJ|ma(?!dd)|M|Δ|△|\^)/))){ maj = m[1]; first = false; continue; }
  // "-" straight after the root is minor (C-7 is Cm7); anywhere later it is a
  // flat (C7-9).
  if(first && (m = take(/^(min|mi|m|-)/))){ third = 3; first = false; continue; }
  if((m = take(/^(omit|no)(1|3|5)/))){ omit[m[2]] = true; first = false; continue; }
  if(num===null && take(/^(dim|o|°)/)){ third = 3; fifth = 6; dim = true; first = false; continue; }
  if(num===null && take(/^[øØh]7?/)){ third = 3; fifth = 6; seventh = 10; num = 7; first = false; continue; }
  if((m = take(/^sus(2|4)?/))){ sus = m[1]==='2' ? 2 : 5; first = false; continue; }
  if((m = take(/^add([#b+\-]?)(2|4|6|9|11|13)/))){
   adds.push(CHORD_DEGREE_SEMIS[m[2]] + (m[1]==='#'||m[1]==='+' ? 1 : m[1] ? -1 : 0));
   first = false; continue;
  }
  if(take(/^alt/)){ alt = true; if(num===null) num = 7; first = false; continue; }
  if((m = take(/^([#b+\-])(13|11|9|6|5|4)/))){
   const deg = CHORD_ALTER_DEGREE[m[2]];
   alters.push({deg:deg, s:CHORD_DEGREE_SEMIS[deg] + (m[1]==='#'||m[1]==='+' ? 1 : -1)});
   first = false; continue;
  }
  // A "+" that is not a sharp on a degree (read just above) is augmented,
  // before the number or after it: C+7, C7+, C9aug.
  if(take(/^(aug|\+)/)){ fifth = 8; first = false; continue; }
  if(num===null && take(/^dom/)){ seventh = -1; num = 7; first = false; continue; }
  if((m = take(/^(69|13|11|9|7|6|5|2)/))){
   const n = +m[1];
   first = false;
   if(num !== null){
    // A second bare number is a tension in parentheses: C7(9), C7(9,13).
    // Only after a bracket or comma — "C99" is a typo, not a ninth twice.
    if(afterSep && (n===9 || n===11 || n===13)){ adds.push(CHORD_DEGREE_SEMIS[n]); continue; }
    if(n===7 && alt) continue;            // "Calt7" says the 7 alt already has
    return null;
   }
   num = n;
   if(n===5) power = true;
   else if(n===6) sixth = true;
   else if(n===69){ sixth = true; adds.push(14); }
   else if(n===2) adds.push(14);           // C2: the ninth added, no seventh
   else { seventh = -1; top = n===7 ? 0 : n; }   // which 7th is settled below
   continue;
  }
  return null;
 }

 // Δ on its own is a maj7; "maj" on its own is only a major triad — unless
 // a tension follows it (Cmaj♯11), which only a seventh chord carries. A
 // moved fifth is not a tension: CM♭5 is still a triad.
 if(maj && num===null && (maj==='Δ' || maj==='△' || alters.some(a => a.deg !== 5))) seventh = -1;
 if(seventh === -1) seventh = maj ? 11 : dim ? 9 : 10;
 if(alt){ third = 4; fifth = null; seventh = 10; top = 0;
          alters.push({deg:9,s:13},{deg:9,s:15},{deg:13,s:20}); }
 if(sus !== null) third = sus;
 if(power){ third = null; seventh = null; }

 let ext = [];
 if(top >= 9) ext.push(14);
 if(top === 11) ext.push(17);
 if(top === 13) ext.push(21);
 // A dominant 11 drops its major third: the 11th sits a minor 9th above it,
 // the one interval a voicing avoids. EXTS['11th'] does the same. Minor 11ths keep theirs (it is a 9th
 // clear of a minor third), and so does anything that asks with add11.
 if(top === 11 && third === 4 && seventh === 10) third = null;

 const set = [0];
 for(const a of alters){
  if(a.deg === 5){ if(fifth === 7 || fifth === null) fifth = a.s; else set.push(a.s); continue; }
  // An altered tension replaces the natural one the chord number stacked:
  // 13♭9 is 1 3 5 ♭7 ♭9 13, not 9 and ♭9 at once.
  const nat = CHORD_DEGREE_SEMIS[a.deg];
  ext = ext.filter(x => x !== nat);
  set.push(a.s);
 }
 if(third !== null && !omit[3]) set.push(third);
 if(fifth !== null && !omit[5]) set.push(fifth);
 if(sixth) set.push(9);
 if(seventh !== null) set.push(seventh);
 const ivs = set.concat(ext, adds)
  .filter((x, i, a) => a.indexOf(x) === i)
  .sort((a, b) => a - b);
 if(omit[1]) ivs.shift();
 return {root: root, ivs: ivs, bass: (bass === null || bass === root) ? null : bass, sym: src};
}

// Which key a list of chords is in: the major or minor scale that contains
// the most of them, with the first and last chord as the tiebreak — songs
// start and end home far more often than not. Creep's G B C Cm fits G major
// and E minor equally (B and Cm are borrowed in both); it starts and ends on
// G major, so G major.
function guessChordKey(syms){
 const cs = syms.map(parseChordSymbol).filter(Boolean);
 if(!cs.length) return {root: 0, mode: 'major'};
 const SC = {major: [0,2,4,5,7,9,11], minor: [0,2,3,5,7,8,10]};
 const isMinor = c => c.ivs.indexOf(3) >= 0 && c.ivs.indexOf(4) < 0;
 let best = null;
 for(let r = 0; r < 12; r++) for(const mode of ['major', 'minor']){
  const sc = SC[mode].map(x => (x + r) % 12);
  let s = 0;
  for(const c of cs){
   if(sc.indexOf(c.root) >= 0) s += 0.5;
   if(c.ivs.every(i => sc.indexOf((c.root + i) % 12) >= 0)) s += 1;
  }
  const home = c => c.root === r && isMinor(c) === (mode === 'minor');
  if(home(cs[0])) s += 2;
  if(home(cs[cs.length - 1])) s += 2;
  if(!best || s > best.s + 1e-9) best = {root: r, mode: mode, s: s};
 }
 return {root: best.root, mode: best.mode};
}

// ── Spelling: an interval set -> the name a player would write ─────────────
// The other direction from parseChordSymbol, and the inverse of it: whatever
// this returns, parsed again, is the same notes. `tests/chords/spell.test.js`
// asserts exactly that round trip over every symbol in the Tonal fixture,
// which is the only test that matters here — a speller that is merely
// plausible puts a name on screen that is not the chord being played.
//
// Needed in three places, all of which had nothing to say about a chord the
// quality menu cannot hold:
//   · _slotExtSuffix — "Dm" + "b9" for a chord that is Dm7♭9
//   · the Chord field's prefill, which has to show a symbol you can edit
//   · the iReal Pro and chord-sheet imports, for a chord whose written name
//     did not survive (a transposed song, or one built from numerals)
//
// Not a reverse lookup in a table: the same reason parseChordSymbol is not
// one. It reads the set the way a player names it — the third, the fifth, the
// seventh, how far up the natural stack runs, then every leftover note as an
// alteration or an add.
// A tension above the octave, as it is written. Below the octave the same
// pitch is a different degree — 9 semitones is a 6th, not a 13th — so the two
// have separate tables and a leftover note is named from the one it is in.
var CHORD_TENSION_NAME = {13:'♭9', 14:'9', 15:'♯9', 17:'11', 18:'♯11', 20:'♭13', 21:'13'};

var CHORD_LOW_ADD_NAME = {1:'add♭9', 2:'add2', 5:'add4', 6:'add♯4', 8:'add♭6', 9:'add6', 10:'add♭7', 11:'add7'};

// The altered dominant, which is a name rather than a stack: 1 3 ♭7 ♭9 ♯9 ♭13
// with no fifth. Spelled out it is "C7♭9♯9♭13no5", which is the same chord and
// not what anyone calls it.
var CHORD_ALT_SET = '0,4,10,13,15,20';

// opts.parts  — return {base, sfx, full} instead of a string. base is the root
//               and the quality; sfx is every alteration and add past it, which
//               is what the chart and the chord cards draw in small type.
// opts.rootName — use this spelling of the root rather than the table's. The
//               app labels a chord in the key it is in ("F♯m" in E, not
//               "G♭m"), and re-spelling a slot it already named would change
//               the note name under the player's eyes.
function spellChord(rootPc, ivs, bassPc, opts){
 const parts = !!(opts && opts.parts);
 const nil = parts ? {base:'', sfx:'', full:''} : '';
 if(!Array.isArray(ivs) || !ivs.length) return nil;
 const name = (opts && opts.rootName) || CHORD_SPELL_NAMES[((rootPc % 12) + 12) % 12] || '';
 const slash = (bassPc != null && bassPc !== rootPc) ? ('/' + (CHORD_SPELL_NAMES[((bassPc % 12) + 12) % 12] || '')) : '';
 const out = (base, sfx) => parts ? {base: base, sfx: sfx, full: base + sfx + slash}
                                  : (base + sfx + slash);
 const sorted = ivs.slice().sort((a, b) => a - b);
 if(sorted.join(',') === CHORD_ALT_SET) return out(name + 'alt', '');

 const rest = new Set(sorted);
 rest.delete(0);
 const eat = n => { const h = rest.has(n); rest.delete(n); return h; };
 const has = n => rest.has(n);

 // The third. A sus chord has a 2nd or a 4th in its place, not beside it.
 let third = null, susName = '';
 if(eat(4)) third = 'maj';
 else if(eat(3)) third = 'min';
 else if(has(5)){ rest.delete(5); susName = 'sus4'; }
 else if(has(2)){ rest.delete(2); susName = 'sus2'; }

 // The fifth. Whether there was one at all matters: spelling a chord that
 // has no fifth without saying so puts one back when it is read again.
 const hadFifth = has(7) || has(6) || has(8);
 let fifth = '';
 if(eat(7)) fifth = '';
 else if(eat(6)) fifth = '♭5';
 else if(eat(8)) fifth = '♯5';

 // The seventh, and the sixth that stands in for it.
 let sev = null, sixth = false;
 if(eat(11)) sev = 'maj';
 else if(eat(10)) sev = 'min';
 else if(third === 'min' && fifth === '♭5' && eat(9)) sev = 'dim';
 if(sev === null && eat(9)) sixth = true;

 // How far up the stack the chord is named. The number is the highest
 // tension present in its NATURAL form, and only while the degrees under it
 // are filled by something — natural or altered.
 //   1 3 5 ♭7 9 13    -> C13      (9 is there, 11 is skipped as dominants do)
 //   1 3 5 ♭7 ♭9 13   -> C13♭9    (the 9 slot is filled, by a ♭9)
 //   1 3 5 ♭7 13      -> C7add13  (nothing in the 9 slot; "C13no9" is not a name)
 //   1 3 5 ♭7 ♭9      -> C7♭9     (the top note is altered, so it is the alteration)
 // Only a seventh chord stacks: a sixth chord's one extension is 6/9, and a
 // diminished seventh is a closed name that takes adds rather than numbers.
 let num = 0;
 const ninthish = has(13) || has(14) || has(15);
 if(sev === 'maj' || sev === 'min'){
  if(has(21) && ninthish) num = 13;
  else if(has(17) && ninthish) num = 11;
  else if(has(14)) num = 9;
 }
 // A dominant 11 has no major third — that is what the name means, and
 // parseChordSymbol drops one when it reads it back. So a chord that has
 // both is not an 11th however it is stacked: it is a 9th with an added 11,
 // which is also what a player would write. Without this, 1 3 ♯5 ♭7 9 11
 // came back as the same chord minus its third.
 if(num === 11 && sev === 'min' && third === 'maj') num = 9;
 if(num === 13){ rest.delete(21); rest.delete(14); rest.delete(17); }
 else if(num === 11){ rest.delete(17); rest.delete(14); }
 else if(num === 9){ rest.delete(14); }

 let s = '';
 if(third === 'min') s += 'm';
 if(sev === 'dim') s = '°7';
 else if(sev === 'maj') s += num ? ('maj' + num) : 'maj7';
 else if(sev === 'min') s += num ? String(num) : '7';
 else if(sixth) s += (has(14) && (rest.delete(14), true)) ? '6/9' : '6';
 else if(third === null && susName === '' && fifth === '' && !rest.size) s += '5';
 if(sev !== 'dim') s += susName;

 const tail = [];
 // ♭5/♯5 sit after the chord number. An augmented or flat-five triad has
 // nothing between the root letter and the accidental, and "C♯5" reads as a
 // C♯ power chord — so a bare one is named with a word instead.
 if(fifth && sev !== 'dim'){
  if(s === '' && fifth === '♯5') s = 'aug';
  else if(s === '' && fifth === '♭5') s = 'maj♭5';
  else tail.push(fifth);
 }
 // Everything left. Above the octave a tension is written as an alteration
 // (♭9, ♯11) when the chord has a seventh for it to alter, and as an add when
 // it does not — "Cadd♭9" rather than "C♭9", which would read as a C♭ ninth.
 for(const iv of [...rest].sort((a, b) => a - b)){
  const nm = CHORD_TENSION_NAME[iv];
  if(nm === undefined){ tail.push(CHORD_LOW_ADD_NAME[iv] || ('add' + iv)); continue; }
  if(nm === '9' || nm === '11' || nm === '13' || sev === null) tail.push('add' + nm);
  else tail.push(nm);
 }
 // Said last, and only when it has to be: a missing third or fifth that
 // would otherwise be read back in. A dominant 11 has no third by definition
 // (parseChordSymbol drops it, as EXTS['11th'] does), so it does not say so.
 if(third === null && susName === '' && !(sev === null && !sixth && !num)
    && !(num === 11 && sev === 'min')) tail.push('no3');
 if(!hadFifth && (third !== null || sev !== null || sixth)) tail.push('no5');

 return out(name + s, tail.join(''));
}

// Which of the two names a black note gets when the app has to choose. Flats:
// the app's own chord grid and every lead sheet spell these flat far more
// often than sharp, and a chord that came in written with a sharp keeps its
// own label rather than being spelled at all.
var CHORD_SPELL_NAMES = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];

var CHORD_NUMERALS = ['I','♭II','II','♭III','III','IV','♯IV','V','♭VI','VI','♭VII','VII'];

var CHORD_FUNC_BY_DEGREE = {0:'tonic', 2:'subdom', 3:'tonic', 4:'tonic', 5:'subdom', 7:'dom', 8:'subdom', 9:'tonic', 11:'dom'};

// ── Borrowed chord definitions ──
// Returns { label, semis, type7, func } relative to root
function getAllBorrowed(m) {
 if (m === 'major') return [
 // Tonic function borrowings — borrowed from the parallel *natural* minor,
 // so i7 is min7 here too (Cm7 in C major), matching MINOR_7TH_T.
 {label:'i', semis:0, type7:'min7', func:'tonic', bass:null},
 // Subdominant borrowings
 {label:'iv', semis:MINOR_STEPS[3], type7:'min7', func:'subdom', bass:null},
 {label:'ii°', semis:MINOR_STEPS[1], type7:'halfdim', func:'subdom', bass:null},
 // Dominant borrowings 
 {label:'v', semis:MINOR_STEPS[4], type7:'min7', func:'dom', bass:null},
 // Modal colour chords
 {label:'♭III', semis:MINOR_STEPS[2], type7:'maj7', func:'modal', bass:null},
 {label:'♭VI', semis:MINOR_STEPS[5], type7:'maj7', func:'modal', bass:null},
 {label:'♭VII', semis:MINOR_STEPS[6], type7:'dom7', func:'modal', bass:null},
 // Neapolitan (II — very colour)
 {label:'♭II', semis:1, type7:'maj7', func:'modal', bass:null},
 ];
 if (m === 'minor') return [
 // Tonic from parallel major
 {label:'I', semis:MAJOR_STEPS[0], type7:'maj7', func:'tonic', bass:null},
 {label:'III', semis:MAJOR_STEPS[2], type7:'maj7', func:'tonic', bass:null},
 // Subdominant from parallel major
 {label:'IV', semis:MAJOR_STEPS[3], type7:'maj7', func:'subdom', bass:null},
 {label:'ii', semis:MAJOR_STEPS[1], type7:'min7', func:'subdom', bass:null},
 // Dominant from parallel major
 {label:'V', semis:MAJOR_STEPS[4], type7:'dom7', func:'dom', bass:null},
 ];
 // Church / extended modes: borrow the chromatic colour chords from the
 // parallel major and parallel minor — the diatonic seventh chords of those
 // two scales whose root pitch-class isn't already a degree of this mode.
 const md = MODES[m]; if(!md) return [];
 const inMode = new Set(md.steps.map(s=>((s%12)+12)%12));
 const out=[], seen=new Set();
 const addFrom=(steps,nums,sevenths,funcs)=>{
  steps.forEach((s,i)=>{
   const pc=((s%12)+12)%12;
   if(inMode.has(pc)||seen.has(pc)) return; // already diatonic, or root already covered
   seen.add(pc);
   out.push({label:nums[i], semis:s, type7:sevenths[i], func:funcs[i], bass:null});
  });
 };
 addFrom(MAJOR_STEPS, MAJOR_NUMS, MAJOR_7TH_T, MAJOR_FUNC);
 addFrom(MINOR_STEPS, MINOR_NUMS, MINOR_7TH_T, MINOR_FUNC);
 return out;
}

// Secondary dominants
function getSecDoms(m) {
 const md=MODES[m]||MODES.major;
 const steps=md.steps, nums=md.nums;
 const skip = m==='major'?new Set([0,6]):(m==='minor'?new Set([0,1]):new Set([0]));
 return steps.flatMap((s,i)=>{
 if(skip.has(i)) return [];
 let semis = s + 7;
 if(semis > 11) semis -= 12;
 return [{label:'V/'+nums[i].replace('°','').replace('+',''), semis, type7:'dom7', func:'dom'}];
 });
}

// ── Pure tuning (Equal / Pure) ──────────────────────────────────────────────
// Equal temperament puts a major third 13.7 c above a 5:4 and a minor third
// 15.6 c under a 6:5, so a held triad of harmonic-rich voices beats: C's 5th
// partial and E's 4th should be the same pitch and are 10 Hz apart. Pure
// tuning moves each chord tone to its small-whole-number ratio against the
// chord's ROOT, which stays where equal temperament has it (what a Yamaha
// Harmony Director does).
//
// One table of cents-to-add, indexed by semitones above the root, so every
// pitch calculation that wants it reads this and nothing spells a ratio out a
// second time. 5-limit: 1200*log2(n/d) - 100*semitones. A dominant seventh
// would rather have 7:4 (-31.2 c) than 9:5 (+17.6 c); that needs the chord's
// quality and is not here yet.
//
// A var, not a let: _webChordOn reads it from far away and this section sits
// well below the code that first calls it (the dead-zone rule in CLAUDE.md).
var TUNING_JI5 = [0, 11.73, 3.91, 15.64, -13.69, -1.96, -9.78, 1.96, 13.69, -15.64, 17.60, -11.73];
// ── END LIFTED ──

// ═══════════════════════════════════════════════════════════════════════════
// NOTES
// ═══════════════════════════════════════════════════════════════════════════

var LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
var LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function pc(n) { return ((Math.round(n) % 12) + 12) % 12; }

function ascii(s) { return String(s).replace(/♯/g, '#').replace(/♭/g, 'b'); }

// 'C4' / 'F#3' / 'B♭5' / 'Cb4' / 'E##2' -> MIDI number (C4 = 60), or null.
function noteNumber(name) {
  var m = /^([A-Ga-g])([#♯b♭]*)(-?\d+)$/.exec(String(name || '').trim());
  if (!m) return null;
  var p = LETTER_PC[m[1].toUpperCase()];
  for (var i = 0; i < m[2].length; i++) p += (m[2][i] === '#' || m[2][i] === '♯') ? 1 : -1;
  return p + (parseInt(m[3], 10) + 1) * 12;
}

// A pitch class's name. opts.flats (default true, as mõdRïff's chord names), opts.ascii.
function pcName(p, opts) {
  opts = opts || {};
  var n = (opts.flats === false ? NOTE_SHARP : NOTE_FLAT)[pc(p)];
  return opts.ascii ? ascii(n) : n;
}

// MIDI -> 'D♭4'. Same options as pcName.
function noteName(midi, opts) {
  return pcName(midi, opts) + (Math.floor(Math.round(midi) / 12) - 1);
}

function midiToHz(m, a4) { return (a4 || 440) * Math.pow(2, (m - 69) / 12); }
function hzToMidi(hz, a4) { return 69 + 12 * Math.log2(hz / (a4 || 440)); }

// The name a note gets as a degree of a scale (mõdVïz's spellNote): the letter is the
// tonic's letter moved up `degree` steps (0 = the tonic), the accidental whatever makes the
// semitone come out right. spellDegree('E♭', 2, 7) is 'G' (the 3rd of E♭ major);
// spellDegree('E', 2, 8) is 'G♯'. Takes ASCII or Unicode; answers in Unicode.
function spellDegree(tonic, degree, semitone) {
  var t = ascii(tonic);
  var tonicPc = LETTER_PC[t[0]] + (t.slice(1).split('').reduce(function (a, c) { return a + (c === '#' ? 1 : -1); }, 0));
  var letter = LETTERS[(LETTERS.indexOf(t[0]) + degree) % 7];
  var alter = ((tonicPc + semitone - LETTER_PC[letter]) % 12 + 12 + 6) % 12 - 6;
  return letter + (alter < 0 ? '♭'.repeat(-alter) : '♯'.repeat(alter));
}

// mõdRïff's useFlats() with its globals as arguments: whether a key writes its black notes
// as flats. A minor key follows its relative major (G minor is B♭ major's two flats).
function useFlats(rootPc, modeId) {
  var kr = modeId === 'minor' ? (pc(rootPc) + 3) % 12 : pc(rootPc);
  return FLAT_ROOTS.has(kr) || !SHARP_ROOTS.has(kr);
}

// ═══════════════════════════════════════════════════════════════════════════
// SCALES
// ═══════════════════════════════════════════════════════════════════════════

// The 36 scales mõdRïff and mõdKeys offer, as degrees. The ids are mõdRïff's mode ids, so
// the twelve with a chord table (MODES, lifted above) share an id with their entry here.
var SCALE_LIST = [
  ['major', 'Major', '1 2 3 4 5 6 7'], ['minor', 'Minor', '1 2 b3 4 5 b6 b7'],
  ['dorian', 'Dorian', '1 2 b3 4 5 6 b7'], ['phrygian', 'Phrygian', '1 b2 b3 4 5 b6 b7'],
  ['lydian', 'Lydian', '1 2 3 #4 5 6 7'], ['mixolydian', 'Mixolydian', '1 2 3 4 5 6 b7'],
  ['locrian', 'Locrian', '1 b2 b3 4 b5 b6 b7'], ['harmonic_minor', 'Harmonic Minor', '1 2 b3 4 5 b6 7'],
  ['hijaz', 'Hijaz', '1 b2 3 4 5 b6 b7'], ['major_pent', 'Major Pentatonic', '1 2 3 5 6'],
  ['minor_pent', 'Minor Pentatonic', '1 b3 4 5 b7'], ['blues', 'Blues', '1 b3 4 b5 5 b7'],
  ['double_harmonic', 'Double Harmonic', '1 b2 3 4 5 b6 7'], ['whole_tone', 'Whole Tone', '1 2 3 #4 #5 #6'],
  ['diminished', 'Diminished (W–H)', '1 2 b3 4 b5 b6 6 7'], ['gong', 'Gong (Chinese Major)', '1 2 3 5 6'],
  ['yu', 'Yu (Chinese Minor)', '1 b3 4 5 b7'], ['hirajoshi', 'Hirajōshi', '1 2 b3 5 b6'],
  ['in_scale', 'In (Miyako-bushi)', '1 b2 4 5 b6'], ['bhairav', 'Rāg Bhairav', '1 b2 3 4 5 b6 7'],
  ['todi', 'Rāg Todi', '1 b2 b3 #4 5 b6 7'], ['yaman', 'Rāg Yaman', '1 2 3 #4 5 6 7'],
  ['kafi', 'Rāg Kāfī', '1 2 b3 4 5 6 b7'], ['asavari', 'Rāg Āsāvarī', '1 2 b3 4 5 b6 b7'],
  ['shivaranjani', 'Rāg Shivranjani', '1 2 b3 5 6'], ['african_hex', 'African Hexatonic', '1 b2 3 4 5 b6'],
  ['prometheus', 'Prometheus', '1 2 3 #4 5 b7'], ['aug_hex', 'Augmented', '1 b3 3 5 #5 7'],
  ['persian', 'Persian', '1 b2 3 4 b5 b6 7'], ['egyptian', 'Egyptian', '1 2 4 5 b7'],
  ['pelog', 'Pelog', '1 b2 b3 5 b6'], ['hungarian_minor', 'Hungarian Minor', '1 2 b3 #4 5 b6 7'],
  ['romanian_minor', 'Romanian Minor', '1 2 b3 #4 5 6 b7'], ['algerian', 'Algerian', '1 2 b3 #4 5 b6 7'],
  ['enigmatic', 'Enigmatic', '1 b2 3 #4 #5 #6 7'], ['spanish8', 'Spanish 8-Tone', '1 b2 b3 3 4 b5 b6 b7']
];
var DEGREE_SEMIS = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };

var SCALES = SCALE_LIST.map(function (s) {
  var steps = s[2].split(' ').map(function (d) {
    var a = /^([b#]*)(\d)$/.exec(d);
    return DEGREE_SEMIS[+a[2]] + (a[1].match(/#/g) || []).length - (a[1].match(/b/g) || []).length;
  });
  return { id: s[0], label: s[1], degrees: s[2], steps: steps, chords: !!MODES[s[0]] };
});
var SCALE_BY_ID = {};
SCALES.forEach(function (s) { SCALE_BY_ID[s.id] = s; });

function scale(id) { return SCALE_BY_ID[id] || null; }

// Semitones above the tonic, ascending: scaleSteps('dorian') -> [0,2,3,5,7,9,10].
function scaleSteps(id) { var s = SCALE_BY_ID[id]; return s ? s.steps.slice() : null; }

// The pitch classes of a scale on a root, in scale order.
function scalePcs(rootPc, id) {
  var st = scaleSteps(id); if (!st) return null;
  return st.map(function (x) { return pc(rootPc + x); });
}

// Which scale a set of steps is (e.g. Live 12's Song.scale_intervals), or null. Rotations
// count as different scales, as in Live: [0,2,3,5,7,9,10] is Dorian, not Major.
function scaleFromSteps(steps) {
  var key = (steps || []).map(pc).filter(function (x, i, a) { return a.indexOf(x) === i; })
    .sort(function (a, b) { return a - b; }).join(',');
  for (var i = 0; i < SCALES.length; i++) if (SCALES[i].steps.join(',') === key) return SCALES[i].id;
  return null;
}

function inScale(midi, rootPc, id) {
  var st = scaleSteps(id); return !!st && st.indexOf(pc(midi - rootPc)) >= 0;
}

// The nearest MIDI note in the scale. dir: 0 nearest (ties go down), 1 up, -1 down.
function snapToScale(midi, rootPc, id, dir) {
  if (!scaleSteps(id)) return midi;
  for (var d = 0; d < 12; d++) {
    if (dir !== 1 && inScale(midi - d, rootPc, id)) return midi - d;
    if (dir !== -1 && inScale(midi + d, rootPc, id)) return midi + d;
  }
  return midi;
}

// The MIDI key signature for a root and mode: mõdRïff's rule — the major key holding the
// most of the mode's notes, so D Dorian is written like C major, a pentatonic as the major
// key it sits in, E Hijaz like A minor. Ties go to the song's own key (or its relative major
// for a mode with a minor third, then marked minor). Returns {sf: -7..7, mi: 0|1}.
// opts.flats: spell an F♯/G♭ key as six flats (mõdRïff passes useFlats()).
function keySignature(rootPc, modeId, opts) {
  var st = scaleSteps(modeId) || (MODES[modeId] && MODES[modeId].steps) || MAJOR_STEPS;
  var r = pc(rootPc), minorish = st.indexOf(3) >= 0;
  var set = st.map(function (x) { return (r + x) % 12; });
  function fit(t) { return set.filter(function (p) { return MAJOR_STEPS.indexOf(((p - t) % 12 + 12) % 12) >= 0; }).length; }
  var order = [minorish ? (r + 3) % 12 : r];
  for (var k = 0; k < 12; k++) if (order.indexOf(k) < 0) order.push(k);
  var t = order[0], best = fit(t);
  order.forEach(function (k) { var f = fit(k); if (f > best) { best = f; t = k; } });
  if (best < set.length - 1) t = order[0];
  var mi = (minorish && t === (r + 3) % 12) ? 1 : 0;
  var FIFTHS = { 0: 0, 7: 1, 2: 2, 9: 3, 4: 4, 11: 5, 6: 6, 1: -5, 8: -4, 3: -3, 10: -2, 5: -1 };
  var flats = opts && opts.flats !== undefined ? opts.flats : useFlats(rootPc, modeId);
  var sf = FIFTHS[t]; if (t === 6 && flats) sf = -6;
  return { sf: sf, mi: mi };
}

// ═══════════════════════════════════════════════════════════════════════════
// CHORDS
// ═══════════════════════════════════════════════════════════════════════════
// parseChordSymbol(sym)          -> {root, ivs, bass, sym} | null     (lifted, strict)
// spellChord(rootPc, ivs, bass)  -> 'Dm7♭5'                          (lifted, round-trips)
// guessChordKey(symbols)         -> {root, mode}                     (lifted)

// A chord built from parts: chord(2, [0,3,7,10]) is Dm7. Same shape the parser returns.
function chord(rootPc, ivs, bassPc, name) {
  var r = pc(rootPc), b = bassPc == null ? null : pc(bassPc);
  var sorted = ivs.slice().sort(function (a, b2) { return a - b2; });
  return { root: r, ivs: sorted, bass: b === r ? null : b, sym: name || nameChord(r, sorted, b === r ? null : b) };
}

// A chord's sounding notes, close position, root at opts.octave (default 4: C4 = 60).
// A slash bass goes below the lowest note. Accepts a symbol or a parsed chord.
function chordNotes(c, opts) {
  if (typeof c === 'string') c = parseChordSymbol(c);
  if (!c) return null;
  var oct = opts && opts.octave != null ? opts.octave : 4;
  var base = (oct + 1) * 12 + c.root;
  var notes = c.ivs.map(function (i) { return base + i; });
  if (c.bass != null) {
    var low = notes[0] - ((notes[0] - c.bass) % 12 + 12) % 12;
    if (low === notes[0]) low -= 12;
    notes.unshift(low);
  }
  return notes;
}

// The voicing of a chord nearest the previous one: every inversion of its notes (tensions
// kept where they sit above the octave), at every octave whose lowest note is in
// [opts.low, opts.high] (default 52-67, the middle of a keyboard), scored by how far the
// voices move — the sum of each new note's distance to the nearest previous note. With no
// previous chord, the one nearest opts.center (default 60). A slash bass is added under it,
// in [opts.bassLow, +11] (default 40: E2). Returns MIDI numbers, ascending.
// opts.inversion (0 root, 1 first, 2 second, 3 third) keeps only that inversion; a chord with
// fewer notes below the octave uses its highest (a triad has no third inversion: second).
function voiceLead(c, prev, opts) {
  if (typeof c === 'string') c = parseChordSymbol(c);
  if (!c) return null;
  opts = opts || {};
  var lo = opts.low != null ? opts.low : 52, hi = opts.high != null ? opts.high : 67;
  var center = opts.center != null ? opts.center : 60;
  var core = c.ivs.filter(function (i) { return i < 12; });
  var upper = c.ivs.filter(function (i) { return i >= 12; });
  var best = null, inv0 = 0, inv1 = core.length - 1;
  if (opts.inversion != null && core.length) inv0 = inv1 = Math.max(0, Math.min(core.length - 1, Math.round(opts.inversion)));
  for (var inv = inv0; inv <= inv1; inv++) {
    var shape = core.slice(inv).concat(core.slice(0, inv).map(function (i) { return i + 12; }));
    shape = shape.map(function (i) { return i - shape[0]; });
    var tops = upper.map(function (i) { return i - core[inv]; });
    for (var low = lo; low <= hi; low++) {
      if (pc(low) !== pc(c.root + core[inv])) continue;
      var notes = shape.map(function (i) { return low + i; });
      tops.forEach(function (i) { var n = low + i; while (n <= notes[notes.length - 1]) n += 12; notes.push(n); });
      notes.sort(function (a, b) { return a - b; });
      var cost = 0;
      if (prev && prev.length) notes.forEach(function (n) {
        cost += Math.min.apply(null, prev.map(function (p) { return Math.abs(p - n); }));
      });
      else cost = Math.abs(notes[0] - center) + Math.abs(notes[notes.length - 1] - center) * 0.5;
      if (!best || cost < best.cost - 1e-9) best = { cost: cost, notes: notes };
    }
  }
  if (!best) return chordNotes(c, opts);
  var out = best.notes;
  if (c.bass != null) {
    var bl = opts.bassLow != null ? opts.bassLow : 40;
    var b = bl + ((c.bass - bl) % 12 + 12) % 12;
    while (b >= out[0]) b -= 12;
    out = [b].concat(out);
  }
  return out;
}

function triadOf(type7) { return SEVENTH[type7] ? SEVENTH[type7].slice(0, 3) : [0, 4, 7]; }

// Spell a chord in a key: the root named the way the key writes it (F♯m in E, not G♭m).
function spellIn(rootPc, ivs, keyRootPc, modeId) {
  return nameChord(rootPc, ivs, null, pcName(rootPc, { flats: useFlats(keyRootPc, modeId) }));
}

// spellChord, except that a diminished triad is written the way players write it: B°, not
// Bm♭5 (both parse back to the same notes; spellChord itself stays mõdRïff's).
function nameChord(rootPc, ivs, bassPc, rootName) {
  var opts = rootName ? { rootName: rootName } : undefined;
  if (ivs.slice().sort(function (a, b) { return a - b; }).join(',') === '0,3,6') {
    return spellChord(rootPc, [0, 3, 7], bassPc, opts).replace(/m(?=\/|$)/, '°');
  }
  return spellChord(rootPc, ivs, bassPc, opts);
}

// The chords of a mode, one per degree, from mõdRïff's MODES table:
// [{degree, numeral, func, root, ivs, sym}]. opts.sevenths: seventh chords, else triads.
// Only the twelve modes with a chord table (scale(id).chords) have chords; others -> null.
function diatonicChords(rootPc, modeId, opts) {
  var md = MODES[modeId]; if (!md) return null;
  var sev = !!(opts && opts.sevenths);
  return md.steps.map(function (s, i) {
    var ivs = sev ? SEVENTH[md.seventh[i]].slice() : TRIAD[md.triadQ[i]].slice();
    var r = pc(rootPc + s);
    return { degree: i, numeral: md.nums[i], func: md.func[i], root: r, ivs: ivs, sym: spellIn(r, ivs, rootPc, modeId) };
  });
}

// mõdRïff's borrowed chords for a mode (the parallel major/minor's colour chords), as chords.
function borrowedChords(rootPc, modeId, opts) {
  var sev = !(opts && opts.sevenths === false);
  return getAllBorrowed(modeId).map(function (b) {
    var r = pc(rootPc + b.semis), ivs = sev ? SEVENTH[b.type7].slice() : triadOf(b.type7);
    return { numeral: b.label, func: b.func, root: r, ivs: ivs, sym: spellIn(r, ivs, rootPc, modeId) };
  });
}

// mõdRïff's secondary dominants for a mode (V/ii, V/iii, …), as dominant sevenths or triads.
function secondaryDominants(rootPc, modeId, opts) {
  var sev = !(opts && opts.sevenths === false);
  return getSecDoms(modeId).map(function (d) {
    var r = pc(rootPc + d.semis), ivs = sev ? SEVENTH.dom7.slice() : [0, 4, 7];
    return { numeral: d.label, func: d.func, root: r, ivs: ivs, sym: spellIn(r, ivs, rootPc, modeId) };
  });
}

// A chord table (a MODES id) for any scale, e.g. Live 12's Song.scale_intervals: the scale
// itself when it has one, else the seven-note mode sharing most of its notes — ties go to the
// mode with the scale's own third, then to the one adding fewest notes, then in this order.
var CHORD_MODE_ORDER = ['major', 'minor', 'dorian', 'mixolydian', 'lydian', 'phrygian', 'harmonic_minor', 'hijaz', 'locrian'];
function chordModeFor(steps) {
  var id = scaleFromSteps(steps || []);
  if (id && MODES[id]) return id;
  var set = (steps || []).map(pc);
  var third = set.indexOf(3) >= 0 && set.indexOf(4) < 0 ? 3 : set.indexOf(4) >= 0 && set.indexOf(3) < 0 ? 4 : null;
  var best = 'major', bestScore = null;
  CHORD_MODE_ORDER.forEach(function (m) {
    var st = MODES[m].steps;
    var shared = set.filter(function (x, i) { return set.indexOf(x) === i && st.indexOf(x) >= 0; }).length;
    var score = [shared, third != null && st.indexOf(third) >= 0 ? 1 : 0, -st.filter(function (x) { return set.indexOf(x) < 0; }).length];
    for (var k = 0; bestScore && k < 3 && score[k] === bestScore[k]; k++);
    if (!bestScore || (k < 3 && score[k] > bestScore[k])) { best = m; bestScore = score; }
  });
  return set.length ? best : 'major';
}

function transposeChord(c, semis) {
  return chord(c.root + semis, c.ivs, c.bass == null ? null : c.bass + semis);
}

// ═══════════════════════════════════════════════════════════════════════════
// TUNING
// ═══════════════════════════════════════════════════════════════════════════

// Cents to add to an equal-tempered note to make it pure (5-limit), by semitones above the
// chord root: mõdRïff's TUNING_JI5 (its "Chord intervals: Pure" switch).
var JI5_CENTS = TUNING_JI5;

function ratioToCents(r) { return 1200 * Math.log2(r); }
function pureOffsetCents(semitonesAboveRoot) { return JI5_CENTS[pc(semitonesAboveRoot)]; }

// mõdVïz's pitch sets: chords and scales with their pure ratios (lowest term = the root),
// equal-tempered semitones, scale degrees (0 = root) for spelling, and a display suffix.
var harmonicSeventh = 'The seventh is tuned to the 7th harmonic.';
var symmetricTuning = 'Equal temperament keeps this scale’s step pattern exact.';
var D7 = [0, 2, 4, 6], D9 = [0, 2, 4, 6, 8], DIA = [0, 1, 2, 3, 4, 5, 6];
var PITCH_SET_GROUPS = [
  { label: 'Triads and fifths', sets: {
    major: { label: 'Major triad', ratios: [4, 5, 6], semitones: [0, 4, 7], degrees: [0, 2, 4], suffix: ' major' },
    minor: { label: 'Minor triad', ratios: [10, 12, 15], semitones: [0, 3, 7], degrees: [0, 2, 4], suffix: ' minor' },
    diminished: { label: 'Diminished triad', ratios: [25, 30, 36], semitones: [0, 3, 6], degrees: [0, 2, 4], suffix: 'dim' },
    augmented: { label: 'Augmented triad', ratios: [16, 20, 25], semitones: [0, 4, 8], degrees: [0, 2, 4], suffix: 'aug' },
    sus2: { label: 'Suspended 2nd', ratios: [8, 9, 12], semitones: [0, 2, 7], degrees: [0, 1, 4], suffix: 'sus2' },
    sus4: { label: 'Suspended 4th', ratios: [6, 8, 9], semitones: [0, 5, 7], degrees: [0, 3, 4], suffix: 'sus4' },
    power: { label: 'Power chord', ratios: [2, 3], semitones: [0, 7], degrees: [0, 4], suffix: '5' } } },
  { label: 'Sixths and sevenths', sets: {
    sixth: { label: 'Major 6th', ratios: [12, 15, 18, 20], semitones: [0, 4, 7, 9], degrees: [0, 2, 4, 5], suffix: '6' },
    minor6: { label: 'Minor 6th', ratios: [30, 36, 45, 50], semitones: [0, 3, 7, 9], degrees: [0, 2, 4, 5], suffix: 'm6' },
    major7: { label: 'Major 7th', ratios: [8, 10, 12, 15], semitones: [0, 4, 7, 11], degrees: D7, suffix: 'maj7' },
    minor7: { label: 'Minor 7th', ratios: [10, 12, 15, 18], semitones: [0, 3, 7, 10], degrees: D7, suffix: 'm7' },
    harmonic7: { label: 'Dominant 7th', ratios: [4, 5, 6, 7], semitones: [0, 4, 7, 10], degrees: D7, suffix: '7', tuningNote: harmonicSeventh },
    dominant7sus4: { label: 'Dominant 7 sus4', ratios: [12, 16, 18, 21], semitones: [0, 5, 7, 10], degrees: [0, 3, 4, 6], suffix: '7sus4', tuningNote: harmonicSeventh },
    halfDiminished7: { label: 'Half-diminished 7th', ratios: [25, 30, 36, 45], semitones: [0, 3, 6, 10], degrees: D7, suffix: 'm7♭5' },
    diminished7: { label: 'Diminished 7th', ratios: [125, 150, 180, 216], semitones: [0, 3, 6, 9], degrees: D7, suffix: 'dim7', tuningNote: 'This voicing stacks three pure minor thirds of 6:5.' },
    minorMajor7: { label: 'Minor-major 7th', ratios: [40, 48, 60, 75], semitones: [0, 3, 7, 11], degrees: D7, suffix: 'm(maj7)' } } },
  { label: 'Added and extended chords', sets: {
    add9: { label: 'Add 9', ratios: [4, 5, 6, 9], semitones: [0, 4, 7, 14], degrees: [0, 2, 4, 8], suffix: 'add9' },
    minorAdd9: { label: 'Minor add 9', ratios: [20, 24, 30, 45], semitones: [0, 3, 7, 14], degrees: [0, 2, 4, 8], suffix: 'm(add9)' },
    major9: { label: 'Major 9th', ratios: [8, 10, 12, 15, 18], semitones: [0, 4, 7, 11, 14], degrees: D9, suffix: 'maj9' },
    minor9: { label: 'Minor 9th', ratios: [20, 24, 30, 36, 45], semitones: [0, 3, 7, 10, 14], degrees: D9, suffix: 'm9' },
    dominant9: { label: 'Dominant 9th', ratios: [4, 5, 6, 7, 9], semitones: [0, 4, 7, 10, 14], degrees: D9, suffix: '9', tuningNote: harmonicSeventh },
    dominant13: { label: 'Dominant 13th', ratios: [12, 15, 18, 21, 27, 40], semitones: [0, 4, 7, 10, 14, 21], degrees: [0, 2, 4, 6, 8, 12], suffix: '13', tuningNote: harmonicSeventh } } },
  { label: 'Modes and minor scales', scale: true, sets: {
    majorScale: { label: 'Major scale (Ionian)', ratios: [24, 27, 30, 32, 36, 40, 45], semitones: [0, 2, 4, 5, 7, 9, 11], degrees: DIA, suffix: ' major scale' },
    dorian: { label: 'Dorian', ratios: [120, 135, 144, 160, 180, 200, 216], semitones: [0, 2, 3, 5, 7, 9, 10], degrees: DIA, suffix: ' Dorian' },
    phrygian: { label: 'Phrygian', ratios: [30, 32, 36, 40, 45, 48, 54], semitones: [0, 1, 3, 5, 7, 8, 10], degrees: DIA, suffix: ' Phrygian' },
    lydian: { label: 'Lydian', ratios: [96, 108, 120, 135, 144, 160, 180], semitones: [0, 2, 4, 6, 7, 9, 11], degrees: DIA, suffix: ' Lydian' },
    mixolydian: { label: 'Mixolydian', ratios: [120, 135, 150, 160, 180, 200, 216], semitones: [0, 2, 4, 5, 7, 9, 10], degrees: DIA, suffix: ' Mixolydian' },
    minorScale: { label: 'Natural minor (Aeolian)', ratios: [120, 135, 144, 160, 180, 192, 216], semitones: [0, 2, 3, 5, 7, 8, 10], degrees: DIA, suffix: ' natural minor' },
    locrian: { label: 'Locrian', ratios: [45, 48, 54, 60, 64, 72, 81], semitones: [0, 1, 3, 5, 6, 8, 10], degrees: DIA, suffix: ' Locrian' },
    harmonicMinor: { label: 'Harmonic minor', ratios: [120, 135, 144, 160, 180, 192, 225], semitones: [0, 2, 3, 5, 7, 8, 11], degrees: DIA, suffix: ' harmonic minor' },
    melodicMinor: { label: 'Melodic minor (ascending)', ratios: [120, 135, 144, 160, 180, 200, 225], semitones: [0, 2, 3, 5, 7, 9, 11], degrees: DIA, suffix: ' melodic minor' } } },
  { label: 'Pentatonic and blues', scale: true, sets: {
    majorPentatonic: { label: 'Major pentatonic', ratios: [24, 27, 30, 36, 40], semitones: [0, 2, 4, 7, 9], degrees: [0, 1, 2, 4, 5], suffix: ' major pentatonic' },
    minorPentatonic: { label: 'Minor pentatonic', ratios: [30, 36, 40, 45, 54], semitones: [0, 3, 5, 7, 10], degrees: [0, 2, 3, 4, 6], suffix: ' minor pentatonic' },
    majorBlues: { label: 'Major blues', ratios: [120, 135, 144, 150, 180, 200], semitones: [0, 2, 3, 4, 7, 9], degrees: [0, 1, 2, 2, 4, 5], suffix: ' major blues' },
    minorBlues: { label: 'Minor blues', ratios: [90, 108, 120, 128, 135, 162], semitones: [0, 3, 5, 6, 7, 10], degrees: [0, 2, 3, 4, 4, 6], suffix: ' minor blues' } } },
  { label: 'Symmetric scales', scale: true, sets: {
    wholeTone: { label: 'Whole tone', ratios: [160, 180, 200, 225, 250, 288], semitones: [0, 2, 4, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 6], suffix: ' whole tone', tuningNote: symmetricTuning },
    halfWhole: { label: 'Diminished (half–whole)', ratios: [180, 192, 216, 225, 256, 270, 300, 324], semitones: [0, 1, 3, 4, 6, 7, 9, 10], degrees: [0, 1, 2, 2, 4, 4, 5, 6], suffix: ' half–whole diminished', tuningNote: symmetricTuning },
    wholeHalf: { label: 'Diminished (whole–half)', ratios: [360, 405, 432, 480, 512, 576, 600, 675], semitones: [0, 2, 3, 5, 6, 8, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 5, 6], suffix: ' whole–half diminished', tuningNote: symmetricTuning } } }
];
var PITCH_SETS = {};
PITCH_SET_GROUPS.forEach(function (g) {
  Object.keys(g.sets).forEach(function (id) {
    var s = g.sets[id], o = { id: id, group: g.label, scale: !!g.scale };
    for (var k in s) o[k] = s[k];
    PITCH_SETS[id] = o;
  });
});

function pitchSet(id) { return PITCH_SETS[id] || null; }

// Each tone's distance above the root, in cents, pure or equal.
function pitchSetCents(id, tuning) {
  var s = PITCH_SETS[id]; if (!s) return null;
  return tuning === 'equal'
    ? s.semitones.map(function (x) { return x * 100; })
    : s.ratios.map(function (r) { return ratioToCents(r / s.ratios[0]); });
}

// Each tone's frequency over a root frequency.
function pitchSetHz(id, rootHz, tuning) {
  var c = pitchSetCents(id, tuning); if (!c) return null;
  return c.map(function (x) { return rootHz * Math.pow(2, x / 1200); });
}

// Each tone's name over a tonic ('E♭' -> ['E♭','G','B♭'] for 'major').
function pitchSetNames(id, tonic) {
  var s = PITCH_SETS[id]; if (!s) return null;
  return s.semitones.map(function (st, i) { return spellDegree(tonic, s.degrees[i], st); });
}

// A Scala .scl file for ratios over their first (the scale's 1/1 is implied; the octave 2/1
// closes it). Ratios are reduced into the octave, sorted and de-duplicated, and written as
// exact fractions. https://www.huygens-fokker.org/scala/scl_format.html
// opts.cents: instead of ratios (pass null), each tone's cents above the first; written as
//   cents, which Scala reads by their decimal point ('111.73', '100.0').
// opts.names: a name per tone (in the order given), written as a comment after its pitch;
//   the first tone's name goes on the closing 2/1.
function toScala(description, ratios, filename, opts) {
  var steps = scalaSteps(ratios, opts);
  var named = !!(opts && opts.names);
  function line(text, name) { return ' ' + text + (named ? ' ! ' + name : ''); }
  var lines = ['! ' + (filename || 'mod-core.scl'), '!', String(description).replace(/\n/g, ' '),
    ' ' + steps.length, '!'];
  steps.slice(1).forEach(function (s) { lines.push(line(s.text, s.name)); });
  lines.push(line('2/1', steps[0].name));
  return lines.join('\n') + '\n';
}

// The tones of a scale, reduced into the octave, sorted and de-duplicated, each with the text
// Scala reads and its name: [{ cents, text, name }], the 1/1 first.
function scalaSteps(ratios, opts) {
  function gcd(a, b) { return b ? gcd(b, a % b) : a; }
  var names = (opts && opts.names) || [], steps = [], seen = {};
  if (ratios) {
    var base = ratios[0];
    ratios.forEach(function (r, i) {
      var n = r, d = base;
      while (n >= 2 * d) d *= 2;
      while (n < d) n *= 2;
      var g = gcd(n, d); n /= g; d /= g;
      var key = n + '/' + d; if (seen[key]) return; seen[key] = 1;
      steps.push({ cents: ratioToCents(n / d), text: key, name: names[i] });
    });
  } else {
    opts.cents.forEach(function (c, i) {
      c = ((c % 1200) + 1200) % 1200;
      var text = sclCents(c); if (seen[text]) return; seen[text] = 1;
      steps.push({ cents: c, text: text, name: names[i] });
    });
  }
  steps.sort(function (a, b) { return a.cents - b.cents; });
  if (steps[0].cents !== 0) throw new Error('a Scala scale starts on its 1/1');
  return steps;
}

// Cents as Scala reads them: up to 6 decimals, always with a decimal point.
function sclCents(c) {
  var s = String(Number(c.toFixed(6)));
  return s.indexOf('.') < 0 ? s + '.0' : s;
}

// An Ableton Live 12 tuning file (.ascl): a Scala file (as toScala, with opts.cents and
// opts.names) plus Ableton's @ABL directives in comments after the pitches. The directives
// follow the specification Live ships in its Core Library ("Tunings/Specification - Make your
// own tuning.ascl") and the tunings beside it:
//   opts.filename   the first line; Live shows it as the tuning's name
//   opts.names      also become NOTE_NAMES (Live's piano roll and note choosers)
//   opts.reference  { octave, index, hz }: REFERENCE_PITCH. Live numbers octaves with middle C
//                   (MIDI 60) in octave 3, so A = 440 Hz is { octave: 3, index: 9, hz: 440 } in
//                   a 12-note C tuning. index counts the sorted tones, 0 = the 1/1.
//   opts.rootMidi   the MIDI note that plays index 0 of the reference octave; written as
//                   NOTE_RANGE_BY_INDEX with its lowest note on MIDI 0 (needs opts.reference)
//   opts.source, opts.link   SOURCE and LINK
function toAscl(description, ratios, opts) {
  opts = opts || {};
  var steps = scalaSteps(ratios, opts), n = steps.length;
  var out = toScala(description, ratios, opts.filename || 'mod-core.ascl', opts) + '!\n';
  function abl(s) { out += '! @ABL ' + s + '\n'; }
  if (opts.names) {
    abl('NOTE_NAMES ' + steps.map(function (s) {
      if (/"/.test(s.name)) throw new Error('a note name cannot hold a double quote');
      return '"' + s.name + '"';
    }).join(' '));
  }
  var ref = opts.reference;
  if (ref) {
    if (!(ref.index >= 0 && ref.index < n)) throw new Error('reference index out of range');
    abl('REFERENCE_PITCH ' + ref.octave + ' ' + ref.index + ' ' + sclCents(ref.hz));
  }
  if (opts.rootMidi != null) {
    if (!ref) throw new Error('rootMidi needs a reference pitch');
    var lowest = ref.octave * n - opts.rootMidi, oct = Math.floor(lowest / n);
    abl('NOTE_RANGE_BY_INDEX ' + oct + ' ' + (lowest - oct * n));
  }
  if (opts.source) abl('SOURCE ' + String(opts.source).replace(/\n/g, ' '));
  if (opts.link) abl('LINK ' + opts.link);
  return out;
}

// ═══════════════════════════════════════════════════════════════════════════
// RHYTHM (mõdVïz)
// ═══════════════════════════════════════════════════════════════════════════
// A lane strikes `pulses` times per cycle, evenly; lanes share the cycle, so 3 and 2 are a
// 3:2 polyrhythm and 4:5:6 are a major chord's frequency ratios slowed down. Positions are
// in cycles; the host's transport turns cycles into time.

// The strikes of one lane in [from, to), in cycles.
function strikes(pulses, from, to) {
  var out = [], first = Math.ceil(from * pulses - 1e-8) + 0, limit = to * pulses - 1e-8;
  for (var k = first; k < limit; k++) out.push(k / pulses);
  return out;
}

// Every strike of every lane in [from, to): [{at, lane, pulse}] in time order, lanes in
// order at a shared instant. `pulse` counts from the start of its cycle (0 = the downbeat).
function polyrhythm(lanes, from, to) {
  if (from == null) from = 0;
  if (to == null) to = from + 1;
  var ev = [];
  lanes.forEach(function (p, lane) {
    strikes(p, from, to).forEach(function (at) {
      ev.push({ at: at, lane: lane, pulse: Math.round((at - Math.floor(at + 1e-9)) * p) % p });
    });
  });
  return ev.sort(function (a, b) { return a.at - b.at || a.lane - b.lane; });
}

// The polyrhythm's lanes as notes in quarter notes, for a clip: cycleBeats quarter notes per
// cycle, `cycles` cycles, each strike lasting `gate` of its lane's step. notes[lane] is the
// MIDI note of each lane (a number, or an array cycled through pulse by pulse).
function polyrhythmNotes(lanes, notes, opts) {
  opts = opts || {};
  var beats = opts.cycleBeats || 4, cycles = opts.cycles || 1, gate = opts.gate || 0.5;
  return polyrhythm(lanes, 0, cycles).map(function (e) {
    var n = notes[e.lane % notes.length];
    if (Array.isArray(n)) n = n[e.pulse % n.length];
    return { midi: n, start: e.at * beats, dur: beats / lanes[e.lane] * gate, vel: e.pulse === 0 ? 110 : 90, lane: e.lane };
  });
}

function gcdInt(a, b) { return b ? gcdInt(b, a % b) : a; }
// How many strikes until every lane meets again on one cycle: the lanes' LCM.
function lcm(list) { return list.reduce(function (a, b) { return a / gcdInt(a, b) * b; }, 1); }

// A lane's strike rate in Hz at a tempo, with a cycle of cycleBeats beats. Past ~20 Hz a lane
// stops being heard as a rhythm and starts being heard as a pitch: that is mõdVïz.
function pulseHz(pulses, bpm, cycleBeats) { return pulses * bpm / (60 * (cycleBeats || 4)); }

// The tempo at which a lane of `pulses` sounds `hz` (the inverse of pulseHz).
function bpmForHz(hz, pulses, cycleBeats) { return hz * 60 * (cycleBeats || 4) / pulses; }

// ═══════════════════════════════════════════════════════════════════════════
// MIDI FILES
// ═══════════════════════════════════════════════════════════════════════════
// mod-suite.js's writer, with a key signature and channels. notes: [{midi, start, dur, vel?,
// ch?}] with start/dur in quarter notes, ch 0-15 (9 is drums). opts: {bpm, title, num, den,
// program, key: {sf, mi}}. Format 1, one track. Returns a Uint8Array.
function midiFile(notes, opts) {
  opts = opts || {};
  var TPQ = 480, ev = [];
  notes.forEach(function (n) {
    var ch = (n.ch || 0) & 15;
    var on = Math.round(n.start * TPQ), off = Math.round((n.start + n.dur) * TPQ);
    ev.push({ t: on, b: [0x90 | ch, n.midi & 127, (n.vel || 90) & 127] });
    ev.push({ t: off, b: [0x80 | ch, n.midi & 127, 0] });
  });
  // Note-offs before note-ons at the same tick, so repeated pitches don't cut each other.
  ev.sort(function (a, b) { return a.t - b.t || ((a.b[0] & 0xf0) - (b.b[0] & 0xf0)); });
  function vlq(n) { var out = [n & 127]; while ((n >>= 7)) out.unshift((n & 127) | 128); return out; }
  function utf8(s) {
    if (typeof TextEncoder !== 'undefined') return Array.from(new TextEncoder().encode(s));
    return Array.from(unescape(encodeURIComponent(s)), function (c) { return c.charCodeAt(0); });
  }
  var trk = [];
  function meta(type, bytes) { trk.push(0, 0xff, type); trk.push.apply(trk, vlq(bytes.length)); trk.push.apply(trk, bytes); }
  if (opts.title) meta(0x03, utf8(opts.title));
  var tempo = Math.round(60000000 / (opts.bpm || 120));
  meta(0x51, [(tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255]);
  meta(0x58, [opts.num || 4, Math.round(Math.log2(opts.den || 4)), 24, 8]);
  if (opts.key) meta(0x59, [opts.key.sf & 255, opts.key.mi ? 1 : 0]);
  trk.push(0, 0xc0, (opts.program || 0) & 127);
  var last = 0;
  ev.forEach(function (e) { trk.push.apply(trk, vlq(e.t - last)); trk.push.apply(trk, e.b); last = e.t; });
  trk.push(0, 0xff, 0x2f, 0);
  var len = trk.length;
  var head = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, 1, (TPQ >> 8) & 255, TPQ & 255,
    0x4d, 0x54, 0x72, 0x6b, (len >>> 24) & 255, (len >> 16) & 255, (len >> 8) & 255, len & 255];
  return new Uint8Array(head.concat(trk));
}

// ═══════════════════════════════════════════════════════════════════════════
// PHRASES AND PROGRESSIONS (mõd MIDI Tools)
// ═══════════════════════════════════════════════════════════════════════════
// What the MIDI Tools (devices/miditools) need beyond the chord model: mõdRïff's melody and
// bass composer PhraseGen (lifted below, never edited by hand), a progression written as
// numerals, the chord a handful of notes spells, and a seeded random source so a tool gives the
// same notes for the same settings. Times are in quarter notes.

// ── BEGIN LIFTED PHRASEGEN FROM modriff/index.html @ 3c52964 (tools/lift-phrasegen.mjs; do not edit by hand) ──
// The melody and bass generators' composer (1.x). Every style used to be one
// fixed rhythm row (Pop Hook was literally the same sixteen steps on every
// press) with pitches drawn at random under it, so pressing Generate twice
// gave the same line with different notes, and nothing about the song — its
// tempo, its drums, its meter — reached the line at all.
//
// This writes a phrase the way a player does: a short motif (a rhythm and a
// melodic shape), then a form that develops it — repeat it, move it up the
// scale, answer it, end on a cadence. Each style is a set of tendencies
// (density, syncopation, range, which intervals it likes, how much it
// repeats itself) plus, where the rhythm IS the style (clave, one drop,
// walking), a rhythm vocabulary to draw from rather than one row.
//
// What it reads: the key and its scale, the chord, the tempo (fast songs get
// fewer sixteenths and longer notes), the swing, the meter, and the drum
// pattern — a bass locks onto the kick and keeps off the snare, a hook
// borrows the kick's syncopations.
//
// A theme is the motif and form of the last fresh Generate. Arrange and the
// per-chord rewrites of Bass+Mel Sync re-use it on every chord, so a song gets
// ONE hook carried through its changes and fitted to each chord, instead of a
// stranger's line on every chord. Pressing Generate starts a new one.
//
// Self-contained on purpose (no app globals): tests/gen/phrasegen.test.js
// lifts it out of this file and runs it in Node.
var PhraseGen = (function(){
 'use strict';
 function mod12(x){ return ((x % 12) + 12) % 12; }
 function clamp(x, a, b){ return x < a ? a : (x > b ? b : x); }
 function pick(R, a){ return a[Math.floor(R() * a.length) % a.length]; }
 function wpick(R, opts){
  var t = 0, i;
  for(i = 0; i < opts.length; i++) t += Math.max(0, opts[i][1]);
  if(!(t > 0)) return opts.length ? opts[0][0] : null;
  var r = R() * t;
  for(i = 0; i < opts.length; i++){ r -= Math.max(0, opts[i][1]); if(r <= 0) return opts[i][0]; }
  return opts[opts.length - 1][0];
 }

 // ── Styles ──────────────────────────────────────────────────────────────
 // n: notes per 8 steps the motif aims for [min, max]. synco: how far weight
 // moves off the beat. sixteenth: weight of the 'e' and 'a'. legato: how much
 // of the gap a note fills. span: the phrase's range in semitones. iv: how much
 // the line likes each motion (rep = repeat the note, step, third, fourth,
 // fifth, sixth, oct). ct: chord-tone pull on strong / weak positions.
 // kick, snare: groove lock (negative keeps off it). forms: phrase plans,
 // a letter is a motif and ~ a variation of it.
 var MEL = {
  hook:     { unit:[8], lib:'hook', n:[2,4], synco:.62, sixteenth:.75, legato:.85, span:10, firstOn:.6,
              iv:{rep:1.3, step:2.3, third:1.5, fourth:.8, fifth:.55, sixth:.3, oct:.12}, ct:[5,1.6],
              kick:.55, snare:0, penta:.65, contours:['arch','fall','wave','rise','arch'],
              forms:[['A','A~'],['A','B'],['A','A~','A','B'],['A','A','A~','B'],['A','B','A','C']], vary:['seq','tail','answer','seq'] },
  riff:     { unit:[8], lib:'riff', n:[2,5], synco:.4, sixteenth:.85, legato:.7, span:7, firstOn:.9,
              iv:{rep:2.2, step:2.2, third:1.3, fourth:.9, fifth:.6, sixth:.2, oct:.35}, ct:[4,1.4],
              kick:.45, snare:0, penta:.8, contours:['flat','wave','rise'],
              forms:[['A','A','A','A~'],['A','A','A~','A'],['A','A~','A','B']], vary:['tail','seq'] },
  callresponse:{ unit:[8], lib:'callresponse', n:[2,4], synco:.45, sixteenth:.6, legato:.85, span:12, firstOn:.85,
              iv:{rep:1, step:2.2, third:1.6, fourth:1, fifth:.7, sixth:.35, oct:.2}, ct:[5,1.6],
              kick:.3, snare:0, penta:.5, contours:['rise','arch'],
              forms:[['A','A^'],['A','A^','A','B^']], vary:['answer'] },
  rock:     { unit:[8], lib:'rock', n:[2,4], synco:.22, sixteenth:.25, legato:1, span:9, firstOn:.9,
              iv:{rep:2.4, step:2.2, third:1.4, fourth:.9, fifth:.6, sixth:.2, oct:.15}, ct:[6,1.5],
              kick:.35, snare:0, penta:.9, contours:['fall','arch','flat'],
              forms:[['A','A~'],['A','A','A~','B'],['A','B','A','B~']], vary:['tail','seq'] },
  jazz:     { unit:[8], lib:'jazz', n:[3,6], synco:.5, sixteenth:.15, legato:.9, span:14, firstOn:.55,
              iv:{rep:.4, step:2.4, third:1.8, fourth:1.1, fifth:.7, sixth:.5, oct:.15}, ct:[5,1.3],
              kick:.15, snare:0, penta:0, chrom:.45, ext:true, contours:['wave','fall','arch','valley'],
              forms:[['A','B'],['A','A~','B','C'],['A','B','A~','C']], vary:['seq','tail'] },
  motown:   { unit:[8], lib:'motown', n:[2,4], synco:.48, sixteenth:.5, legato:.85, span:10, firstOn:.7,
              iv:{rep:1.5, step:2.3, third:1.6, fourth:.9, fifth:.7, sixth:.4, oct:.15}, ct:[5,1.5],
              kick:.45, snare:0, penta:.6, contours:['arch','rise','wave'],
              forms:[['A','A~'],['A','A~','A','B'],['A','A~','A~','B']], vary:['seq','seq','tail'] },
  funk:     { unit:[8], lib:'funk', n:[3,5], synco:.8, sixteenth:1.25, legato:.45, span:7, firstOn:.95,
              iv:{rep:1.9, step:1.8, third:1.2, fourth:.9, fifth:.7, sixth:.2, oct:.6}, ct:[4,1.6],
              kick:.9, snare:-.3, penta:.8, contours:['flat','wave'],
              forms:[['A','A','A','A~'],['A','A~','A','B'],['A','A','B','A~']], vary:['tail','seq'] },
  acid:     { unit:[16], lib:'acid', n:[5,8], synco:.45, sixteenth:1.3, legato:.6, span:12, firstOn:1,
              iv:{rep:3.2, step:1.5, third:1, fourth:.7, fifth:.8, sixth:.3, oct:1.4}, ct:[3,1.2],
              kick:.3, snare:0, penta:.5, contours:['flat'], slide:.25,
              forms:[['A','A~'],['A','A','A','A~'],['A','B']], vary:['tail'] },
  latin:    { unit:[16], n:[2,4], synco:.55, sixteenth:.5, legato:.85, span:10, firstOn:1, rhythm:'clave',
              iv:{rep:1.2, step:2.4, third:1.6, fourth:.9, fifth:.6, sixth:.3, oct:.2}, ct:[5,1.5],
              kick:0, snare:0, penta:.4, contours:['arch','wave','fall'],
              forms:[['A','A~'],['A','B']], vary:['seq','tail'] },
  arpeggio: { unit:[8,16], n:[4,8], synco:0, sixteenth:1, legato:1, span:19, firstOn:1, rhythm:'grid', pitch:'arp',
              iv:{rep:.3, step:1, third:1, fourth:1, fifth:1, sixth:1, oct:1}, ct:[9,9],
              kick:0, snare:0, penta:0, contours:['rise'],
              forms:[['A','A~'],['A','A','A~','A^'],['A','A~','A','B']], vary:['seq','answer'] },
  scalerun: { unit:[8], n:[5,8], synco:.1, sixteenth:1, legato:1, span:14, firstOn:1, rhythm:'grid', pitch:'run',
              iv:{rep:.2, step:4, third:.8, fourth:.3, fifth:.2, sixth:.1, oct:.05}, ct:[6,1],
              kick:0, snare:0, penta:0, contours:['rise','fall','wave','arch','valley'],
              forms:[['A','B'],['A','A^'],['A','B','A^','C']], vary:['answer','seq'] }
 };
 // A bass's motion is mostly root, fifth and octave, with steps to get
 // between them; `role` weights each note by what it is in the chord.
 var BASS_IV = {rep:2.2, step:1.6, third:1.1, fourth:1.3, fifth:1.4, sixth:.5, oct:1.6};
 var BASS = {
  rock:     { unit:[8], lib:'b_rock', n:[3,4], synco:.15, sixteenth:.15, legato:.95, firstOn:1, rootOnOne:1,
              iv:BASS_IV, role:{root:6, fifth:2.5, third:.6, seventh:.4, other:.4}, kick:1.6, snare:-.2, approach:.55,
              forms:[['A','A~'],['A','A','A','A~'],['A','A~','A','B']], vary:['tail'] },
  funk:     { unit:[16], lib:'b_funk', n:[3,5], synco:.8, sixteenth:1.3, legato:.45, firstOn:1, rootOnOne:1,
              iv:{rep:2, step:1.4, third:.9, fourth:1, fifth:1.2, sixth:.3, oct:2.6}, role:{root:5, fifth:1.6, third:.6, seventh:1.6, other:.6},
              kick:1.4, snare:-.6, approach:.45, chrom:.35, slide:.15,
              forms:[['A','A~'],['A','A','A','A~'],['A','A~','A','B']], vary:['tail','tail','seq'] },
  motown:   { unit:[16], lib:'b_motown', n:[3,5], synco:.55, sixteenth:.6, legato:.85, firstOn:1, rootOnOne:.95,
              iv:{rep:1.2, step:2, third:1.6, fourth:1.2, fifth:1.4, sixth:.8, oct:1.4}, role:{root:4, fifth:2.5, third:2, seventh:.8, sixth:1.4, other:.8},
              kick:.6, snare:-.2, approach:.7, chrom:.4,
              forms:[['A','A~'],['A','B'],['A','A~','A','B']], vary:['tail','seq'] },
  acid:     { unit:[16], lib:'b_acid', n:[5,8], synco:.4, sixteenth:1.3, legato:.6, firstOn:1, rootOnOne:1,
              iv:{rep:2.6, step:1.5, third:1, fourth:.9, fifth:1, sixth:.3, oct:2.4}, role:{root:6, fifth:1.2, third:1, seventh:1.2, other:1},
              kick:.5, snare:0, approach:.25, slide:.35, accentRand:.25,
              forms:[['A'],['A','A~']], vary:['tail'] },
  latin:    { unit:[16], n:[2,4], synco:.6, sixteenth:.4, legato:1, firstOn:0, rootOnOne:.9, rhythm:'tumbao',
              iv:BASS_IV, role:{root:5, fifth:4, third:.8, seventh:.6, other:.4}, kick:0, snare:0, approach:.5, slideLast:.5,
              forms:[['A','A~'],['A','A']], vary:['tail'] },
  reggae:   { unit:[16], n:[2,4], synco:.5, sixteenth:.4, legato:.9, firstOn:0, rootOnOne:.85, rhythm:'drop',
              iv:{rep:1.4, step:2, third:1.4, fourth:1.2, fifth:1.3, sixth:.6, oct:1}, role:{root:5, fifth:2.5, third:1.8, seventh:1.2, other:1},
              kick:0, snare:0, approach:.5,
              forms:[['A','A~'],['A','A']], vary:['tail'] },
  pedal:    { unit:[8,16], n:[4,8], synco:0, sixteenth:1, legato:1, firstOn:1, rootOnOne:1, rhythm:'pedal', pitch:'pedal',
              iv:BASS_IV, role:{root:9, fifth:1, third:.2, seventh:.3, other:.2}, kick:.6, snare:0, approach:.5,
              forms:[['A','A~'],['A','A','A','A~']], vary:['tail'] },
  halftime: { unit:[16], n:[1,2], synco:0, sixteenth:0, legato:1, firstOn:1, rootOnOne:1, rhythm:'long',
              iv:BASS_IV, role:{root:6, fifth:3, third:1.4, seventh:1, other:.6}, kick:1.2, snare:0, approach:.4,
              forms:[['A','A~'],['A','B']], vary:['tail'] },
  jazz:     { unit:[16], n:[4,4], synco:0, sixteenth:0, legato:1, firstOn:1, rootOnOne:1, rhythm:'walk', pitch:'walk',
              iv:BASS_IV, role:{root:5, fifth:3, third:3, seventh:2, other:1.4}, kick:0, snare:0, approach:1, chrom:.45,
              forms:[['A','B'],['A','A~']], vary:['tail'] },
  arpeggio: { unit:[8,16], n:[4,4], synco:0, sixteenth:0, legato:1, firstOn:1, rootOnOne:1, rhythm:'grid', pitch:'arp',
              iv:BASS_IV, role:{root:5, fifth:3, third:2, seventh:1.5, other:.2}, kick:0, snare:0, approach:.3,
              forms:[['A','A~'],['A','A','A~','A^']], vary:['seq','answer'] },
  riff:     { unit:[8], lib:'b_riff', n:[2,5], synco:.4, sixteenth:.8, legato:.7, firstOn:1, rootOnOne:1,
              iv:{rep:2.2, step:1.8, third:1.2, fourth:1.1, fifth:1.3, sixth:.4, oct:1.8}, role:{root:5, fifth:2.5, third:1.3, seventh:1.2, other:.8},
              kick:1, snare:-.3, approach:.4,
              forms:[['A','A','A','A~'],['A','A','A~','A'],['A','A~','A','B']], vary:['tail','seq'] },
  hook:     { unit:[8], lib:'b_hook', n:[2,4], synco:.6, sixteenth:.6, legato:.85, firstOn:1, rootOnOne:.95,
              iv:{rep:1.4, step:2, third:1.4, fourth:1.2, fifth:1.4, sixth:.5, oct:1.2}, role:{root:5, fifth:2.8, third:1.6, seventh:1, other:.7},
              kick:1.1, snare:-.3, approach:.5,
              forms:[['A','A~'],['A','B'],['A','A~','A','B']], vary:['tail','seq'] }
 };

 // ── Context ─────────────────────────────────────────────────────────────
 function context(part, o){
  var R = typeof o.rand === 'function' ? o.rand : Math.random;
  var c = { part: part, R: R, steps: Math.max(1, Math.min(256, o.steps | 0 || 16)) };
  c.keyPc = mod12(o.keyPc || 0);
  var sc = (o.scale && o.scale.length) ? o.scale : [0,2,4,5,7,9,11];
  c.scalePcs = []; sc.forEach(function(d){ var p = mod12(c.keyPc + d); if(c.scalePcs.indexOf(p) < 0) c.scalePcs.push(p); });
  c.rootPc = mod12(o.chordRoot == null ? c.keyPc : o.chordRoot);
  var ivs = (o.chordIvs && o.chordIvs.length) ? o.chordIvs : [0,4,7];
  var up = ivs.filter(function(d){ return d >= 0; }), low = ivs.filter(function(d){ return d < 0; });
  if(!up.length) up = [0,4,7];
  c.chordPcs = []; up.forEach(function(d){ var p = mod12(c.rootPc + d); if(c.chordPcs.indexOf(p) < 0) c.chordPcs.push(p); });
  // A slash chord's bass note rides in front, below the root (see _playChartSlot2).
  c.bassPc = low.length ? mod12(c.rootPc + low[0]) : c.rootPc;
  var fifthIv = 7; up.forEach(function(d){ var x = mod12(d); if(x >= 6 && x <= 8 && fifthIv === 7) fifthIv = x; });
  c.thirdPc = c.chordPcs.length > 1 ? c.chordPcs[1] : mod12(c.rootPc + 4);
  c.fifthPc = mod12(c.rootPc + fifthIv);
  c.seventhPc = c.chordPcs.length > 3 ? c.chordPcs[3] : null;
  // Scale tones a half step above a chord tone: the classic avoid notes.
  c.avoid = c.scalePcs.filter(function(n){ return c.chordPcs.some(function(t){ return mod12(n - t) === 1; }); });
  // The scale's pentatonic: of each half-step pair, drop the note that is not
  // in the key's own tonic triad (major: 4 and 7; minor: 2 and 6).
  c.penta = c.scalePcs.slice();
  if(c.scalePcs.length === 7){
   var tri = [c.keyPc, mod12(c.keyPc + sc[2]), mod12(c.keyPc + sc[4])];
   var drop = [];
   c.scalePcs.forEach(function(a){
    var b = mod12(a + 1);
    if(c.scalePcs.indexOf(b) < 0) return;
    drop.push(tri.indexOf(b) >= 0 ? a : (tri.indexOf(a) >= 0 ? b : a));
   });
   c.penta = c.scalePcs.filter(function(p){ return drop.indexOf(p) < 0; });
   if(c.penta.length < 4) c.penta = c.scalePcs.slice();
  }
  // Meter: a bar of the drums' unit, and where its beats fall.
  var m = o.meter || {beats:4, unit:4};
  var beats = m.beats || 4, unit = m.unit || 4;
  c.barLen = Math.max(2, Math.round(beats * 16 / unit));
  c.beatLen = (unit === 8 && beats % 3 === 0) ? 6 : Math.max(1, Math.round(16 / unit));
  if(c.barLen > c.steps) c.barLen = c.steps;
  c.bars = Math.max(1, Math.round(c.steps / c.barLen));
  // Tempo: the faster the song, the fewer sixteenths and the fewer notes.
  c.bpm = clamp(+o.bpm || 110, 40, 260);
  var fast = clamp((c.bpm - 105) / 55, -1, 1.2);
  c.sixteenthMul = fast > 0 ? Math.max(.25, 1 - .62 * fast) : 1 + .25 * -fast;
  c.densMul = 1 - .18 * fast;
  c.swing = clamp(+o.swing || 0, 0, 100);
  // The drums: kick, snare and hat per step, read at the line's own steps.
  c.groove = null;
  var g = o.groove;
  if(g && g.steps && g.kick && (g.kick.some(Boolean) || (g.snare && g.snare.some(Boolean)))){
   c.groove = {n: g.steps, kick: g.kick, snare: g.snare || [], hat: g.hat || []};
   var kOff = 0, kAll = 0, h16 = 0;
   for(var i = 0; i < g.steps; i++){
    if(g.kick[i]){ kAll++; if(i % c.beatLen) kOff++; }
    if(g.hat && g.hat[i] && i % 2) h16++;
   }
   c.groove.sync = kAll ? kOff / kAll : 0;       // how syncopated the kick is
   c.groove.busy = h16 / Math.max(1, g.steps / 2); // hats on the 16ths
  }
  c.lo = o.lo | 0 || (part === 'bass' ? 33 : 55);
  c.hi = o.hi | 0 || (part === 'bass' ? 57 : 84);
  if(c.hi - c.lo < 12) c.hi = c.lo + 12;
  c.centre = clamp(o.centre | 0 || Math.round((c.lo + c.hi) / 2), c.lo + 3, c.hi - 3);
  return c;
 }
 function kickAt(c, s){ return !!(c.groove && c.groove.kick[s % c.groove.n]); }
 function snareAt(c, s){ return !!(c.groove && c.groove.snare[s % c.groove.n]); }
 // How strong a position is in the bar: 1 the downbeat, then the bar's middle,
 // the beats, the eighths, the sixteenths.
 function strength(c, s){
  var p = s % c.barLen;
  if(p === 0) return 1;
  if(c.barLen % (2 * c.beatLen) === 0 && p === c.barLen / 2) return .85;
  if(p % c.beatLen === 0) return .7;
  if(p % 2 === 0) return .45;
  return .2;
 }
 function isChord(c, m){ return c.chordPcs.indexOf(mod12(m)) >= 0; }

 // ── Rhythm ──────────────────────────────────────────────────────────────
 function onsetProb(c, P, s, i){
  var w = strength(c, s), p = s % c.barLen;
  var syn = clamp(P.synco + (c.groove ? .3 * c.groove.sync : 0), 0, 1);
  if(p % c.beatLen === 0) w *= 1 - .55 * syn;
  else if(p % 2 === 0) w *= 1 + .9 * syn;
  else w *= (.55 + 1.1 * syn) * P.sixteenth * c.sixteenthMul * (c.groove ? .8 + .4 * c.groove.busy : 1) * (c.swing > 20 ? .7 : 1);
  if(c.groove){
   if(kickAt(c, s)) w *= 1 + P.kick;
   else if(P.kick >= .9) w *= .7;            // and leaves the rest to the kick's gaps
   if(snareAt(c, s)) w *= Math.max(.1, 1 + P.snare);
  }
  return w;
 }
 // A motif's rhythm: onsets drawn from the weights above until the count is
 // what the style wants for that length.
 function rhythmFree(c, P, len, start){
  var nMin = Math.max(1, Math.round(P.n[0] * len / 8)), nMax = Math.max(nMin, Math.round(P.n[1] * len / 8 * c.densMul));
  var w = [], tot = 0, i;
  for(i = 0; i < len; i++){ w.push(onsetProb(c, P, start + i, i)); tot += w[i]; }
  var want = nMin + Math.floor(c.R() * (nMax - nMin + 1));
  var best = null;
  for(var tries = 0; tries < 24; tries++){
   var on = [];
   for(i = 0; i < len; i++){
    var pr = clamp(w[i] * want / tot, .01, .97);
    if(i === 0) pr = c.R() < P.firstOn ? .97 : .03;
    if(c.R() < pr) on.push(i);
   }
   if(on.length >= nMin && on.length <= nMax){ best = on; break; }
   if(!best || Math.abs(on.length - want) < Math.abs(best.length - want)) best = on;
  }
  if(!best.length) best = [0];
  return best;
 }
 // The rhythms whose shape is the style: drawn from a vocabulary (per bar of
 // sixteen) and then varied, so the identity stays and the line still moves.
 // Each style's rhythms, written by hand: eight to sixteen per style, in
 // sixteenths, a cell of the style's motif length (8 = two beats, 16 = a bar).
 // Generate picks one — weighted toward fewer sixteenths at a fast tempo and,
 // for a part that locks to the drums, toward the cells whose hits are the
 // kick's — and the phrase is built on it. Sampling onsets one at a time
 // (rhythmFree) is kept for the meters these 4/4 cells do not fit.
 var LIB = {
  // melody
  hook:   [[0,3,6],[0,2,3,6],[2,4,6],[0,3,4],[0,1,2,4],[3,6],[0,2,4,6],[0,3,5,6],[1,3,6],[0,4,6,7],[2,3,6],[0,2,5],[0,3,4,7],[2,3,4,6]],
  riff:   [[0,2,3,6],[0,1,2,4,6],[0,3,6,7],[0,2,4,5,6],[0,3,4,6],[0,2,3,5,6],[0,1,3,4,6],[0,4,5,6],[0,2,6,7],[0,3,5,7],[0,1,4,6]],
  callresponse: [[0,2,4],[0,2,3,4],[0,3,4,6],[0,1,2,4],[2,3,4,6],[0,4,6],[0,2,4,6],[1,2,4],[0,3,6]],
  rock:   [[0,2,4,6],[0,2,4],[0,4,6],[0,2,6],[0,4],[2,4,6],[0,6],[0,3,4],[0,2,4,5],[0,2,3,4,6]],
  jazz:   [[0,2,4,6],[2,4,6,7],[0,3,4,6],[0,2,4,7],[1,2,4,6],[0,2,3,4,6],[2,4,7],[0,3,6,7],[0,2,6,7],[0,4,6,7],[0,1,2,4,6]],
  motown: [[0,2,4],[0,3,4,6],[0,2,3,6],[0,1,3,4],[2,4,6],[0,3,6],[0,2,4,6],[0,2,5,6],[0,4,5,6],[0,3,4,7]],
  funk:   [[0,3,6],[0,2,3,6],[0,3,5,6],[0,1,3,6,7],[0,3,4,6],[0,2,5,7],[0,3,6,7],[1,3,6],[0,2,3,5,6],[0,3,5],[0,1,4,6,7],[0,2,4,7]],
  acid:   [[0,1,3,4,6,8,9,11,12,14],[0,2,3,5,6,8,10,11,13,14],[0,1,2,4,5,7,8,10,12,13,15],[0,3,4,6,8,9,11,12,14,15],[0,2,4,5,7,8,10,12,13,15],
           [0,1,3,5,6,8,9,11,13,14],[0,2,3,4,6,8,10,11,12,14],[0,1,4,5,7,8,9,12,13,15],[0,1,2,3,6,8,9,10,11,14]],
  clave:  [[0,3,6,10,12],[2,4,8,11,14],[0,3,7,10,12],[0,3,6,8,10,12,14],[0,2,3,6,8,10,11,14],[0,3,6,10,13],[2,3,6,8,12,14],[0,3,6,9,12],
           [0,2,4,7,10,12,14],[3,6,10,12],[0,3,8,10,11,14],[0,4,6,10,12,15]],
  // bass
  b_rock:   [[0,2,4,6],[0,4,6],[0,2,4,5,6],[0,4],[0,2,4],[0,3,4,6],[0,4,7],[0,2,6],[0,4,5,6],[0,2,3,4,6]],
  b_funk:   [[0,3,6,8,10,13],[0,3,7,8,11,14],[0,2,3,6,8,11,14],[0,3,6,9,10,12,15],[0,4,6,7,10,12,14],[0,3,4,7,8,10,13],[0,2,6,8,9,11,14],
             [0,3,5,8,11,12,14],[0,1,3,6,8,10,11,14],[0,3,6,8,11,13],[0,6,7,10,12,15],[0,3,8,9,11,14]],
  b_motown: [[0,3,4,6,8,10,12,14],[0,2,3,6,8,11,12,14],[0,4,6,7,8,10,14,15],[0,2,4,6,8,10,11,14],[0,3,6,8,9,12,14],[0,4,5,8,10,12,13,14],
             [0,2,3,4,8,10,11,12,14],[0,3,4,8,11,12,15],[0,6,8,10,12,13,14],[0,2,6,8,10,14,15]],
  b_hook:   [[0,3,6],[0,3,4],[0,2,3,6],[0,4,6,7],[0,3,6,7],[0,2,4],[0,6],[0,3,5],[0,2,6],[0,3,4,6]],
  b_riff:   [[0,2,3,6],[0,3,6],[0,2,4,6],[0,1,2,4,6],[0,3,4,6],[0,2,3,5,6],[0,4,6,7],[0,3,5,7],[0,1,3,6]],
  tumbao: [[3,8,11,14],[3,6,11,14],[3,8,11],[0,3,8,11,14],[3,7,11,15],[2,6,10,14],[3,8,10,14],[3,6,8,11,14],[0,3,8,11],[3,7,8,11,15],[2,3,8,11,14]],
  drop:   [[4,6,12,14,15],[2,4,10,12],[4,7,9,12],[6,8,12,14],[4,6,7,12,14],[3,4,11,12,14],[4,6,10,12,14],[4,5,6,12,13,14],[2,4,8,12,14],[4,7,12,15],[6,12,14],[4,6,8,12]],
  long:   [[0,8],[0],[0,8,12],[0,12],[0,10,13],[0,4,8],[0,6,8],[0,8,14],[0,12,14],[0,7,8],[0,3,8],[0,8,11],[0,4,12]]
 };
 LIB.b_acid = LIB.acid;
 // How well a cell suits this song: fewer sixteenths at a fast tempo, and the
 // kick's hits (and not the snare's) for a part that locks to the drums.
 function cellWeight(c, P, cell, start){
  var w = 1, L = cell[cell.length - 1] > 7 ? 16 : 8;
  cell.forEach(function(x){
   if(x % 2) w *= Math.min(1.3, c.sixteenthMul);
   if(c.groove){
    if(kickAt(c, start + x)) w *= 1 + Math.max(0, P.kick);
    else if(P.kick >= .9) w *= .6;
    if(snareAt(c, start + x) && P.snare < 0) w *= Math.max(.15, 1 + P.snare);
   }
  });
  // A part locked to the drums wants the kicks it leaves out to be few.
  if(c.groove && P.kick >= .9) for(var k = 0; k < L; k++) if(kickAt(c, start + k) && cell.indexOf(k) < 0) w *= .65;
  // The faster the song the more a busy cell costs (and slow, the more it pays).
  w *= Math.pow(c.densMul, 1.5 * cell.length);
  return w;
 }
 // A rhythm from the style's cells, as long as `len`: one cell, or one per
 // cell-length stretch, the first one most likely to come back (a motif).
 function rhythmLib(c, P, len, start){
  var voc = LIB[P.lib], L = 0;
  voc.forEach(function(x){ L = Math.max(L, x[x.length - 1] + 1); });
  L = L > 8 ? 16 : (L > 4 ? 8 : 4);
  var out = [], first = null;
  for(var b = 0; b < len; b += L){
   var opts = voc.map(function(cell){ var w = cellWeight(c, P, cell, start + b); if(first && cell === first) w *= 3; return [cell, w]; });
   var cell = wpick(c.R, opts); if(!first) first = cell;
   cell.forEach(function(x){ if(b + x < len) out.push(b + x); });
  }
  return out;
 }
 function rhythmTemplate(c, P, len, start){
  var voc = LIB[P.rhythm === 'clave' ? 'clave' : P.rhythm === 'tumbao' ? 'tumbao' : P.rhythm === 'drop' ? 'drop' : 'long'];
  var base = wpick(c.R, voc.map(function(cell){ return [cell, cellWeight(c, P, cell, start)]; })), out = [];
  var k = c.barLen / 16;
  base.forEach(function(x){ var y = Math.round(x * k); if(y < len && out.indexOf(y) < 0) out.push(y); });
  // One onset nudged toward the kick (a long note waits for it) or moved by a sixteenth.
  if(out.length > 1 && c.R() < .25){
   var j = 1 + Math.floor(c.R() * (out.length - 1)), at = out[j];
   if(c.groove && P.kick > 0){
    for(var d = -2; d <= 2; d++) if(kickAt(c, start + at + d) && at + d > out[j - 1] && at + d < len){ out[j] = at + d; break; }
   } else if(P.rhythm !== 'clave'){ var mv = at + (c.R() < .5 ? -1 : 1); if(mv > out[j - 1] && mv < len && (j + 1 >= out.length || mv < out[j + 1])) out[j] = mv; }
  }
  // A clave melody decorates the five: a pickup or an answer between them.
  if(P.rhythm === 'clave' && c.R() < .3){
   var free = []; for(var f = 1; f < len; f++) if(out.indexOf(f) < 0 && out.indexOf(f - 1) < 0 && out.indexOf(f + 1) < 0) free.push(f);
   for(var e = c.R() < .5 ? 1 : 2; e > 0 && free.length; e--) out.push(free.splice(Math.floor(c.R() * free.length), 1)[0]);
  }
  out.sort(function(a, b){ return a - b; });
  return out;
 }
 function rhythmGrid(c, P, len){
  // Arpeggios and runs: a steady figure, chosen by tempo. Straight eighths, a
  // gallop (an eighth and two sixteenths), its reverse, 3+3+2, or sixteenths
  // when there is time for them.
  var slow = c.bpm < 132, figs = [[0,2,4,6]];
  if(slow || c.part !== 'bass') figs.push([0,2,3,4,6,7], [0,1,2,4,5,6], [0,3,6], [0,3,6,8,11,14].filter(function(x){ return x < 8; }));
  if(slow && P.pitch === 'run') figs.push([0,1,2,3,4,5,6,7], [0,1,2,3,4,5,6,7], [0,2,3,4,6,7]);
  if(slow && c.part !== 'bass') figs.push([0,1,2,3,4,5,6,7]);
  var f = pick(c.R, figs), out = [];
  for(var b = 0; b < len; b += 8) f.forEach(function(x){ if(b + x < len) out.push(b + x); });
  return out;
 }
 function rhythmPedal(c, P, len, start){
  var sub = c.bpm >= 140 ? pick(c.R, [2,4]) : pick(c.R, [2,2,2,1,4]);
  var out = [];
  for(var i = 0; i < len; i += sub) out.push(i);
  // A push from the kick where the drums have one between the pulses.
  if(c.groove) for(var j = 0; j < len; j++) if(kickAt(c, start + j) && out.indexOf(j) < 0 && c.R() < .7) out.push(j);
  return out.sort(function(a, b){ return a - b; });
 }
 function rhythmWalk(c, P, len){
  var out = [];
  for(var i = 0; i < len; i += c.beatLen) out.push(i);
  // A skip into the next beat now and then: the eighth-note triplet feel's cheap cousin.
  if(out.length > 2 && c.R() < .35){ var b = out[1 + Math.floor(c.R() * (out.length - 2))]; if(b + c.beatLen - 1 < len && c.beatLen >= 3) out.push(b + c.beatLen - 1); }
  return out.sort(function(a, b){ return a - b; });
 }
 function makeRhythm(c, P, len, start){
  if(P.rhythm === 'grid') return rhythmGrid(c, P, len);
  if(P.rhythm === 'pedal') return rhythmPedal(c, P, len, start);
  if(P.rhythm === 'walk') return rhythmWalk(c, P, len);
  if(P.rhythm) return rhythmTemplate(c, P, len, start);
  // The 4/4 cells, where the bar is one: a 3/4 or 6/8 bar is drawn step by step.
  if(P.lib && LIB[P.lib] && c.barLen === 16 && c.beatLen === 4){
   var r = rhythmLib(c, P, len, start);
   // Now and then one onset moves a sixteenth, so a cell is a family, not a stamp.
   if(r.length > 2 && c.R() < .25) r = mutateRhythm(c, P, r, len);
   if(r.length) return r;
  }
  return rhythmFree(c, P, len, start);
 }
 // Change a rhythm a little: move, add or drop one onset (never the first).
 function mutateRhythm(c, P, on, len){
  var r = on.slice(), op = c.R();
  if(op < .4 && r.length > 1){
   var j = 1 + Math.floor(c.R() * (r.length - 1)), to = r[j] + (c.R() < .5 ? -1 : 1);
   if(to > r[j - 1] && to < len && (j + 1 >= r.length || to < r[j + 1])) r[j] = to;
  } else if(op < .7){
   var free = []; for(var i = 1; i < len; i++) if(r.indexOf(i) < 0) free.push(i);
   if(free.length) r.push(pick(c.R, free));
  } else if(r.length > 2){ r.splice(1 + Math.floor(c.R() * (r.length - 1)), 1); }
  return r.sort(function(a, b){ return a - b; });
 }

 // ── Pitch ───────────────────────────────────────────────────────────────
 function ivWeight(P, a){
  var t = P.iv;
  if(a === 0) return t.rep;
  if(a === 1) return t.step * .75;
  if(a === 2) return t.step;
  if(a === 3 || a === 4) return t.third;
  if(a === 5) return t.fourth;
  if(a === 6) return .1;
  if(a === 7) return t.fifth;
  if(a === 8 || a === 9) return t.sixth;
  if(a === 12) return t.oct;
  if(a < 12) return .06;
  return .015;
 }
 function role(c, m){
  var p = mod12(m);
  if(p === c.rootPc || p === c.bassPc) return 'root';
  if(p === c.fifthPc) return 'fifth';
  if(p === c.thirdPc) return 'third';
  if(p === c.seventhPc || p === mod12(c.rootPc + 10)) return 'seventh';
  if(p === mod12(c.rootPc + 9)) return 'sixth';
  return 'other';
 }
 // The pitches a line may use: the scale (or its pentatonic) and the chord.
 function pool(c, P, penta){
  var pcs = (penta ? c.penta : c.scalePcs).slice();
  c.chordPcs.forEach(function(p){ if(pcs.indexOf(p) < 0) pcs.push(p); });
  if(c.part === 'bass' && pcs.indexOf(c.bassPc) < 0) pcs.push(c.bassPc);
  var out = [];
  for(var m = c.lo; m <= c.hi; m++) if(pcs.indexOf(mod12(m)) >= 0) out.push(m);
  return out;
 }
 function contourAt(name, t){
  switch(name){
   case 'arch': return Math.sin(Math.PI * t) * 2 - 1;
   case 'valley': return 1 - Math.sin(Math.PI * t) * 2;
   case 'rise': return t * 2 - 1;
   case 'fall': return 1 - t * 2;
   case 'wave': return Math.sin(2 * Math.PI * t);
   default: return 0;
  }
 }
 function choosePitch(c, P, st, prev, prevIv, target, sigma, cands, strong){
  var opts = [];
  for(var i = 0; i < cands.length; i++){
   var m = cands[i], w;
   var a = prev == null ? 2 : Math.abs(m - prev);
   w = prev == null ? 1 : ivWeight(P, a);
   var ct = isChord(c, m), av = c.avoid.indexOf(mod12(m)) >= 0;
   if(c.part === 'bass') w *= P.role[role(c, m)] || P.role.other || .5;
   var ctw = P.ct || [1.6, 1.1];
   if(ct) w *= strong ? ctw[0] : ctw[1];
   else if(av) w *= strong ? .03 : .5;
   else if(strong) w *= P.ext && (mod12(m - c.rootPc) === 2 || mod12(m - c.rootPc) === 9) ? .9 : .35;
   // After a leap, turn back by step: the gap fills itself.
   if(prev != null && prevIv && Math.abs(prevIv) >= 5 && a > 2 && (m - prev) * prevIv > 0) w *= .25;
   var d = (m - target) / sigma;
   w *= .02 + Math.exp(-.5 * d * d);
   opts.push([m, w]);
  }
  return wpick(c.R, opts);
 }
 function nearest(list, m, filt){
  var best = null, bd = 1e9;
  for(var i = 0; i < list.length; i++){
   if(filt && !filt(list[i])) continue;
   var d = Math.abs(list[i] - m);
   if(d < bd || (d === bd && list[i] < best)){ bd = d; best = list[i]; }
  }
  return best;
 }
 function nearestChord(c, cands, m, which){
  return nearest(cands, m, function(x){
   var p = mod12(x);
   if(which === 'root') return p === c.bassPc || p === c.rootPc;
   if(which === 'stable') return p === c.rootPc || p === c.thirdPc;
   if(which === 'open') return p === c.fifthPc || p === c.thirdPc || p === mod12(c.keyPc + 2);
   return c.chordPcs.indexOf(p) >= 0;
  });
 }
 function shiftDeg(cands, m, k){
  var i = cands.indexOf(m);
  if(i < 0){ m = nearest(cands, m); i = cands.indexOf(m); }
  return cands[clamp(i + k, 0, cands.length - 1)];
 }

 // Pitches for one motif's onsets. `ctx` carries the previous note across motifs.
 function pitchMotif(c, P, on, len, start, run){
  var cands = run.cands, out = [];
  if(P.pitch === 'arp') return pitchArp(c, P, on, run);
  if(P.pitch === 'pedal') return pitchPedal(c, P, on, len, start, run);
  if(P.pitch === 'walk') return pitchWalk(c, P, on, len, start, run);
  for(var k = 0; k < on.length; k++){
   var s = start + on[k], st = strength(c, s), t = (s + .5) / c.steps;
   var strong = st >= .7 || k === 0;
   var target = run.centre + contourAt(run.contour, t) * run.span / 2;
   var m;
   // A bass states the root with the first note of each bar (a tumbao's
   // anticipation and a one drop's beat three included), not just on beat one.
   var bar = Math.floor(s / c.barLen), firstOfBar = run.bar !== bar;
   run.bar = bar;
   if(c.part === 'bass' && firstOfBar && s % c.barLen < c.beatLen * 3 && c.R() < P.rootOnOne) m = nearestChord(c, cands, run.prev == null ? c.centre : (run.prev + c.centre) / 2, 'root');
   else if(P.pitch === 'run' && run.prev != null){
    m = shiftDeg(cands, run.prev, run.dir * (c.R() < .88 ? 1 : 2));
    // A run lands on the chord at the beat: one more step if that gets there.
    if(strong && !isChord(c, m)){ var m2 = shiftDeg(cands, m, run.dir); if(isChord(c, m2)) m = m2; }
   }
   else m = choosePitch(c, P, st, run.prev, run.prevIv, target, Math.max(3, run.span / 2.5), cands, strong);
   if(P.pitch === 'run'){
    if(c.R() < .18) run.dir = -run.dir;
    if(m >= cands[cands.length - 2]) run.dir = -1; if(m <= cands[1]) run.dir = 1;
   }
   if(m == null) m = nearestChord(c, cands, target, 'root') || c.centre;
   run.prevIv = run.prev == null ? 0 : m - run.prev;
   run.prev = m;
   out.push(m);
  }
  return out;
 }
 function pitchArp(c, P, on, run){
  if(!run.arp){
   var tones = c.chordPcs.slice(0, 4);
   var lo = run.centre - (c.part === 'bass' ? 5 : 7);
   var base = nearest(run.cands, lo, function(x){ return tones.indexOf(mod12(x)) >= 0; });
   var up = run.cands.filter(function(x){ return x >= base && tones.indexOf(mod12(x)) >= 0; });
   var octs = c.part === 'bass' ? 1 : (c.R() < .5 ? 1 : 2);
   var per = tones.length;
   up = up.slice(0, per * octs + 1);
   if(up.length < 3) up = run.cands.filter(function(x){ return isChord(c, x); }).slice(0, 5);
   var shape = pick(c.R, ['up','down','updown','broken','alberti','up']);
   var seq;
   if(shape === 'up') seq = up.slice(0, -1);
   else if(shape === 'down') seq = up.slice(1).reverse();
   else if(shape === 'updown') seq = up.concat(up.slice(1, -1).reverse());
   else if(shape === 'broken'){ seq = []; for(var i = 0; i + 2 < up.length; i++) seq.push(up[i], up[i + 2]); if(!seq.length) seq = up; }
   else seq = [up[0], up[Math.min(2, up.length - 1)], up[1], up[Math.min(2, up.length - 1)]];
   run.arp = seq; run.arpI = 0;
  }
  var out = [];
  for(var k = 0; k < on.length; k++){ out.push(run.arp[run.arpI % run.arp.length]); run.arpI++; }
  run.prev = out[out.length - 1];
  return out;
 }
 function pitchPedal(c, P, on, len, start, run){
  if(run.ped == null) run.ped = nearestChord(c, run.cands, c.centre - 4, c.R() < .85 ? 'root' : 'chord');
  var out = [], oct = c.R() < .5;
  for(var k = 0; k < on.length; k++){
   var s = start + on[k], m = run.ped;
   if(oct && s % 8 === 6 && m + 12 <= c.hi) m += 12;          // the octave pop
   out.push(m);
  }
  run.prev = run.ped;
  return out;
 }
 // Walking: a chord tone on each downbeat, scale or chromatic steps between,
 // the last beat of the bar leading into the next downbeat's root.
 function pitchWalk(c, P, on, len, start, run){
  var out = [], cands = run.cands;
  for(var k = 0; k < on.length; k++){
   var s = start + on[k], p = s % c.barLen, m;
   var nextDown = p >= c.barLen - c.beatLen;
   if(run.prev == null) run.walk0 = nearestChord(c, cands, c.centre + (c.R() < .5 ? -3 : 7), 'root');
   var prev = run.prev == null ? run.walk0 : run.prev;
   if(p === 0){
    m = run.prev == null ? prev : nearestChord(c, cands, prev, c.R() < .8 ? 'root' : 'chord');
    // Each bar walks one way: up through the chord, or down through the scale.
    run.dir = m <= cands[0] + 5 ? 1 : (m >= cands[cands.length - 1] - 7 ? -1 : (c.R() < .55 ? 1 : -1));
   } else if(nextDown){
    var tgt = nearestChord(c, cands, prev, 'root');
    var r = c.R();
    m = r < P.chrom ? tgt + (prev > tgt ? 1 : -1) : (r < .8 ? shiftDeg(cands, tgt, prev > tgt ? 1 : -1) : tgt - 5 >= c.lo ? tgt - 5 : tgt + 7);
    if(m === prev) m = shiftDeg(cands, tgt, -1);
   } else if(strength(c, s) >= .7 && !(p === c.beatLen && c.R() < .4)){
    // A chord tone in the bar's direction (beat two is a passing step as often).
    var ct = cands.filter(function(x){ return isChord(c, x) && (x - prev) * run.dir > 0 && Math.abs(x - prev) <= 7; });
    m = ct.length ? (c.R() < .7 ? ct[run.dir > 0 ? 0 : ct.length - 1] : pick(c.R, ct)) : shiftDeg(cands, prev, run.dir);
   } else m = shiftDeg(cands, prev, run.dir * (c.R() < .75 ? 1 : 2));
   if(m == null || (m === prev && p !== 0)) m = shiftDeg(cands, prev, prev > c.centre ? -1 : 1);
   m = clamp(m, c.lo, c.hi);
   run.prevIv = m - prev; run.prev = m; out.push(m);
  }
  return out;
 }

 // ── Forms ───────────────────────────────────────────────────────────────
 // A phrase plan stretched or cut to the number of motifs the grid holds;
 // the last motif is the cadence, the middle one the half cadence.
 function planForm(c, P, nSeg){
  var f = pick(c.R, P.forms.filter(function(x){ return x.length <= Math.max(1, nSeg); }).concat(nSeg >= 4 ? [] : [P.forms[0].slice(0, nSeg)]));
  var out = [];
  for(var i = 0; i < nSeg; i++){
   var tok = f[i % f.length];
   // A repeat of a form that is shorter than the grid comes back varied.
   if(i >= f.length && tok === 'A' && i % f.length === 0) tok = 'A~';
   out.push(tok);
  }
  return out;
 }
 function vary(c, P, op, base, cands, len, start, run){
  var on = base.on.slice(), ps = base.ps.slice();
  if(op === 'repeat') return {on: on, ps: ps};
  if(P.pitch === 'arp'){
   // An arpeggio varies inside its chord: the next inversion, or the figure backwards.
   var ch = cands.filter(function(x){ return isChord(c, x); });
   if(op === 'answer') ps = ps.slice().reverse();
   else { var kk = c.R() < .5 ? 1 : -1; ps = ps.map(function(m){ return shiftDeg(ch, m, kk); }); }
   return {on: on, ps: ps};
  }
  if(op === 'seq'){
   var k = pick(c.R, [1, -1, 2, 1, -2]);
   ps = ps.map(function(m){ return shiftDeg(cands, m, k); });
  } else if(op === 'answer'){
   // The same rhythm with its shape turned over, a step or a fourth lower.
   var first = ps[0], fi = cands.indexOf(nearest(cands, first));
   var drop = c.part === 'bass' ? 0 : pick(c.R, [-2, -3, -1]);
   ps = ps.map(function(m){ var i = cands.indexOf(nearest(cands, m)); return cands[clamp(2 * fi - i + drop, 0, cands.length - 1)]; });
  } else { // tail: keep the head, write a new ending from where it stands
   var keep = Math.max(1, Math.ceil(on.length / 2));
   if(c.R() < .5) on = on.slice(0, keep).concat(mutateRhythm(c, P, on, len).filter(function(x){ return x > on[keep - 1]; }));
   run.prev = ps[keep - 1]; run.prevIv = 0;
   var tail = on.slice(keep);
   ps = ps.slice(0, keep).concat(tail.length ? pitchMotif(c, P, tail, len, start, run) : []);
  }
  // The strong positions keep their chord tones whatever moved.
  for(var j = 0; j < on.length; j++){
   if(P.pitch === 'arp') break;
   if((strength(c, start + on[j]) >= .7 || j === 0) && !isChord(c, ps[j])){
    var n = nearestChord(c, cands, ps[j], 'chord');
    if(n != null && Math.abs(n - ps[j]) <= 2) ps[j] = n;
   }
  }
  return {on: on, ps: ps};
 }

 // ── Theme reuse ─────────────────────────────────────────────────────────
 // A motif kept as its rhythm and its steps through the scale, so it can be
 // put back on any chord: started from the same chord tone, walked by the
 // same scale steps, its strong notes nudged onto the new chord.
 function degPath(cands, ps){
  var i0 = cands.indexOf(nearest(cands, ps[0]));
  return ps.map(function(m){ return cands.indexOf(nearest(cands, m)) - i0; });
 }
 function chordDegOf(c, m){
  var p = mod12(m);
  if(p === c.rootPc || p === c.bassPc) return 'root';
  if(p === c.thirdPc) return 'third';
  if(p === c.fifthPc) return 'fifth';
  return 'chord';
 }
 function realize(c, P, mot, cands, start, centre){
  var want = mot.deg0 === 'third' ? c.thirdPc : mot.deg0 === 'fifth' ? c.fifthPc : mot.deg0 === 'root' ? (c.part === 'bass' ? c.bassPc : c.rootPc) : null;
  var first = nearest(cands, centre + (mot.off0 || 0), function(x){ return want == null ? isChord(c, x) : mod12(x) === want; });
  if(first == null) first = nearest(cands, centre);
  var i0 = cands.indexOf(first);
  var ps = mot.path.map(function(d){ return cands[clamp(i0 + d, 0, cands.length - 1)]; });
  for(var j = 0; j < mot.on.length; j++){
   var strong = strength(c, start + mot.on[j]) >= .7;
   if(strong && !isChord(c, ps[j]) && P.pitch !== 'arp'){
    var n = nearestChord(c, cands, ps[j], 'chord');
    if(n != null && Math.abs(n - ps[j]) <= 2) ps[j] = n;
   } else if(!strong && c.R() < .1 && j > 0){ ps[j] = shiftDeg(cands, ps[j], c.R() < .5 ? 1 : -1); }
  }
  return ps;
 }

 // ── The whole line ──────────────────────────────────────────────────────
 function generate(part, o){
  var table = part === 'bass' ? BASS : MEL;
  var style = table[o.style] ? o.style : (part === 'bass' ? 'funk' : 'hook');
  var P = table[style];
  var c = context(part, o);
  var th = o.theme && o.theme.style === style && o.theme.steps === c.steps && o.theme.barLen === c.barLen ? o.theme : null;
  var unit = th ? th.unit : pick(c.R, P.unit.filter(function(u){ return u <= c.steps; }).concat(P.unit[0] > c.steps ? [c.steps] : []));
  unit = Math.max(1, Math.min(unit, c.steps));
  if(c.barLen % unit && unit < c.barLen) unit = c.barLen;
  // A part that locks to the kick needs a motif as long as the kick's own
  // pattern: a half-bar motif repeated under a kick that only repeats every
  // bar can follow it for half the bar at most.
  if(!th && c.groove && P.kick >= .9 && !P.rhythm){
   var per = c.groove.n;
   for(var pp = 1; pp < c.groove.n; pp++){
    if(c.groove.n % pp) continue;
    var rep = true;
    for(var q = 0; q < c.groove.n && rep; q++) if(!!c.groove.kick[q] !== !!c.groove.kick[(q + pp) % c.groove.n]) rep = false;
    if(rep){ per = pp; break; }
   }
   if(per > unit && per <= c.steps && c.steps % per === 0) unit = per;
  }
  var nSeg = Math.max(1, Math.ceil(c.steps / unit));
  var form = th ? th.form : planForm(c, P, nSeg);
  var penta = c.R() < (P.penta || 0);
  var cands = pool(c, P, th ? th.penta : penta);
  if(cands.length < 3) cands = pool(c, P, false);
  // The phrase's own register: the style's span around the part's centre.
  // Free to wander the whole range, a line drifted off one end and stayed.
  var half = part === 'bass' ? 11 : Math.ceil((P.span || 12) / 2) + 3;
  var band = cands.filter(function(m){ return Math.abs(m - c.centre) <= half; });
  if(band.length >= 5) cands = band;
  var run = { cands: cands, prev: null, prevIv: 0, dir: c.R() < .5 ? 1 : -1,
              contour: th ? th.contour : pick(c.R, P.contours || ['flat']),
              span: P.span || 12, centre: c.centre + (part === 'bass' ? -3 : 0) };
  if(part !== 'bass' && P.span) run.span = Math.min(P.span, c.hi - c.lo);
  var motifs = {}, notes = [];
  var newTheme = { style: style, steps: c.steps, barLen: c.barLen, unit: unit, form: form, penta: th ? th.penta : penta, contour: run.contour, motifs: {} };
  for(var si = 0; si < nSeg; si++){
   var start = si * unit, len = Math.min(unit, c.steps - start);
   if(len <= 0) break;
   var tok = form[si] || 'A', id = tok.charAt(0), mark = tok.charAt(1);
   var cad = si === nSeg - 1 && nSeg > 1, half = nSeg >= 4 && si === nSeg / 2 - 1;
   var seg;
   var tm = th && th.motifs[tok];
   if(tm && tm.on.every(function(x){ return x < len; })){
    seg = {on: tm.on.slice(), ps: realize(c, P, tm, cands, start, run.prev == null ? run.centre : run.prev)};
    run.prev = seg.ps[seg.ps.length - 1];
   } else if(motifs[id] && mark){
    seg = vary(c, P, mark === '^' ? 'answer' : pick(c.R, P.vary || ['seq']), motifs[id], cands, len, start, run);
   } else if(motifs[id]){
    seg = {on: motifs[id].on.slice(), ps: motifs[id].ps.slice()};
    if(P.pitch === 'arp' || P.pitch === 'pedal' || P.pitch === 'walk'){ seg.ps = pitchMotif(c, P, seg.on, len, start, run); }
   } else {
    var on = makeRhythm(c, P, len, start).filter(function(x){ return x < len; });
    if(!on.length) on = [0];
    seg = {on: on, ps: pitchMotif(c, P, on, len, start, run)};
   }
   seg.on = seg.on.filter(function(x, i){ return x < len && seg.ps[i] != null; });
   seg.ps = seg.ps.slice(0, seg.on.length);
   if(!motifs[id]) motifs[id] = {on: seg.on.slice(), ps: seg.ps.slice()};
   if(!newTheme.motifs[tok] && seg.on.length) newTheme.motifs[tok] = {on: seg.on.slice(), path: degPath(cands, seg.ps), deg0: chordDegOf(c, seg.ps[0]),
                                                  off0: seg.ps[0] - (run.centre)};
   // Cadences: the phrase ends home, its middle ends open.
   var L = seg.ps.length;
   if(L && (cad || half)){
    if(part === 'bass'){
     if(cad && c.R() < (P.approach || 0) && seg.on[L - 1] >= len - 3 && L > 1 && P.pitch !== 'walk'){
      var tgt = nearestChord(c, cands, seg.ps[L - 2], 'root');
      seg.ps[L - 1] = c.R() < (P.chrom || 0) ? tgt + (seg.ps[L - 2] > tgt ? 1 : -1) : shiftDeg(cands, tgt, c.R() < .5 ? 1 : -1);
     }
    } else if(P.pitch !== 'arp' && P.pitch !== 'pedal'){
     var tg = nearestChord(c, cands, seg.ps[L - 1], cad ? 'stable' : 'open');
     if(tg != null) seg.ps[L - 1] = tg;
    }
   }
   for(var k = 0; k < seg.on.length; k++) notes.push({at: start + seg.on[k], m: clamp(seg.ps[k], c.lo, c.hi), seg: si, segEnd: start + len, cad: cad && k === seg.on.length - 1});
   if(seg.ps.length) run.prev = seg.ps[seg.ps.length - 1];
  }
  // ── Lengths, accents, slides ──
  notes.sort(function(a, b){ return a.at - b.at; });
  var cells = [];
  for(var s = 0; s < c.steps; s++) cells.push({v: 0, note: 0, oct: 0, len: 1, accent: false, slide: false});
  for(var i = 0; i < notes.length; i++){
   var n = notes[i], nx = i + 1 < notes.length ? notes[i + 1].at : c.steps + (notes.length ? notes[0].at : 0);
   if(nx === n.at) continue;
   var gap = Math.max(1, nx - n.at), ln;
   if(n.cad || P.legato >= 1) ln = gap;
   else ln = Math.max(1, Math.min(gap, Math.round(gap * P.legato + (c.R() - .5))));
   if(part !== 'bass' && gap >= 6 && !n.cad && c.R() < .3) ln = Math.max(2, Math.round(gap * .6));
   var cell = cells[n.at];
   cell.v = 1; cell.note = mod12(n.m); cell.oct = Math.floor(n.m / 12) - 1; cell.len = Math.min(ln, 16);
   var p = n.at % c.barLen;
   cell.accent = p === 0 || (strength(c, n.at) < .7 && strength(c, n.at) >= .45 && c.R() < .25 && P.synco > .4) || (P.accentRand ? c.R() < P.accentRand : false);
   if(P.slide && i > 0 && notes[i - 1].at + 2 >= n.at && c.R() < P.slide) cell.slide = true;
   if(P.slideLast && i === notes.length - 1 && c.R() < P.slideLast) cell.slide = true;
  }
  return { cells: cells, theme: newTheme, style: style, form: form, unit: unit };
 }

 var THEMES = {};
 return {
  generate: generate,
  // The theme of the part's last fresh line, or null. A fresh Generate drops it.
  theme: function(part){ return THEMES[part] || null; },
  setTheme: function(part, t){ THEMES[part] = t || null; },
  forget: function(part){ THEMES[part] = null; },
  styles: function(part){ return Object.keys(part === 'bass' ? BASS : MEL); },
  // The rhythm cells each style draws from, by style: for the test that counts them.
  rhythms: function(part, style){ var P = (part === 'bass' ? BASS : MEL)[style]; var k = P && (P.lib || (P.rhythm === 'clave' || P.rhythm === 'tumbao' || P.rhythm === 'drop' ? P.rhythm : P.rhythm === 'long' ? 'long' : null)); return k && LIB[k] ? LIB[k] : null; },
  _ctx: context
 };
})();
// ── END LIFTED PHRASEGEN ──

// A seeded random source in [0, 1): the same seed gives the same sequence (mulberry32, the
// generator mõdRïff's PhraseGen tests use).
function rng(seed) {
  var s = (seed >>> 0) || 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    var t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// PhraseGen's styles: {mel: ['hook', …], bass: ['rock', …]}, in the app's order.
var PHRASE_STYLES = { mel: PhraseGen.styles('mel'), bass: PhraseGen.styles('bass') };

// One line from PhraseGen as notes. part 'mel' or 'bass'; opts are PhraseGen's (style, steps,
// keyPc, scale (steps above the key), chordRoot (pc or MIDI), chordIvs, lo, hi, centre, bpm,
// swing, meter {beats, unit}, groove, theme, rand) plus at (start, quarter notes, default 0)
// and stepBeats (a step's length, default 0.25: sixteenths). A theme from an earlier call
// with the same style and steps carries its motif and form over to the new chord, the way
// mõdRïff's Arrange carries one hook through a song's changes.
// -> {notes: [{pitch, start, dur, accent, slide}], theme}
function phraseNotes(part, opts) {
  var o = {}, k;
  for (k in opts) o[k] = opts[k];
  var step = o.stepBeats || 0.25, at = o.at || 0;
  var out = PhraseGen.generate(part === 'bass' ? 'bass' : 'mel', o);
  var notes = [];
  out.cells.forEach(function (c, i) {
    if (!c.v) return;
    // PhraseGen's lines loop, so a last note may ring on into the first; here it stops at the end.
    var len = Math.min(c.len, out.cells.length - i);
    notes.push({ pitch: c.note + (c.oct + 1) * 12, start: at + i * step, dur: len * step, accent: !!c.accent, slide: !!c.slide });
  });
  return { notes: notes, theme: out.theme };
}

// ── Progressions as numerals ──
// A numeral as the tables write it: a leading b/# becomes ♭/♯, a trailing o/dim becomes °.
function normalNumeral(tok) {
  return String(tok).trim().replace(/^b/, '♭').replace(/^#/, '♯').replace(/(dim|o)$/, '°');
}

// A progression written as numerals in a key, e.g. 'I V vi IV', 'ii V I', 'i ♭VI ♭III ♭VII',
// 'I V/vi vi IV', with ASCII b/# and o accepted. Each numeral is looked up in mõdRïff's tables
// for the mode: the mode's own chords first, then its borrowed chords, then its secondary
// dominants; a seventh written on a numeral (V7) asks for that chord's seventh chord.
// opts.sevenths: seventh chords throughout (else triads). Returns one entry per numeral,
// {numeral, root, ivs, sym, source: 'diatonic'|'borrowed'|'secondary'}, or null where the
// mode has no such chord.
function progression(text, rootPc, modeId, opts) {
  var sev = !!(opts && opts.sevenths);
  var tables = {};
  function table(seventh) {
    var key = seventh ? 1 : 0;
    if (!tables[key]) {
      var o = { sevenths: seventh };
      tables[key] = [['diatonic', diatonicChords(rootPc, modeId, o) || []],
        ['borrowed', borrowedChords(rootPc, modeId, o)], ['secondary', secondaryDominants(rootPc, modeId, o)]];
    }
    return tables[key];
  }
  return String(text).split(/[\s,|–—-]+/).filter(Boolean).map(function (raw) {
    var tok = normalNumeral(raw.replace(/7$/, '')), seventh = sev || /7$/.test(raw);
    var tabs = table(seventh);
    for (var pass = 0; pass < 2; pass++) {
      for (var t = 0; t < tabs.length; t++) {
        var hit = tabs[t][1].filter(function (c) {
          return pass === 0 ? c.numeral === tok : c.numeral.replace(/°$/, '') === tok.replace(/°$/, '');
        })[0];
        if (hit) return { numeral: hit.numeral, root: hit.root, ivs: hit.ivs.slice(), sym: hit.sym, source: tabs[t][0] };
      }
    }
    return null;
  });
}

// ── The chord a set of notes spells ──
// The shapes a root is chosen by, as pitch-class sets above it, most telling first.
var CHORD_SHAPES = [[0, 4, 7, 10], [0, 4, 7, 11], [0, 3, 7, 10], [0, 3, 6, 10], [0, 3, 6, 9], [0, 3, 7, 11],
  [0, 4, 7, 9], [0, 3, 7, 9], [0, 4, 7], [0, 3, 7], [0, 3, 6], [0, 4, 8], [0, 5, 7], [0, 2, 7], [0, 4, 10], [0, 3, 10], [0, 4], [0, 3], [0, 7]];

// The chord MIDI notes spell: {root, ivs, bass, sym}, as chord() returns it, or null for no
// notes. The root is the pitch class over which the notes make the fullest known shape
// (a seventh chord before a triad, a triad before a third), and among shapes of one size the
// bass's (C E G A is C6, A C E G is Am7); a 2nd, 4th or ♭9 over a chord with a third is
// counted as its 9th, 11th or ♭9 (ivs 14, 17, 13).
function chordOfNotes(midis) {
  var set = [];
  (midis || []).forEach(function (m) { var p = pc(m); if (set.indexOf(p) < 0) set.push(p); });
  if (!set.length) return null;
  var bass = pc(Math.min.apply(null, midis));
  var best = null;
  set.forEach(function (r) {
    var rel = set.map(function (p) { return pc(p - r); });
    var score = 0;
    for (var i = 0; i < CHORD_SHAPES.length; i++) {
      if (CHORD_SHAPES[i].every(function (x) { return rel.indexOf(x) >= 0; })) {
        score = CHORD_SHAPES[i].length * 100 + (CHORD_SHAPES.length - i);
        break;
      }
    }
    if (r === bass) score += 50;
    if (!best || score > best.score) best = { score: score, root: r, rel: rel };
  });
  var third = best.rel.indexOf(3) >= 0 || best.rel.indexOf(4) >= 0;
  var ivs = best.rel.map(function (x) { return third && (x === 1 || x === 2 || x === 5) ? x + 12 : x; });
  return chord(best.root, ivs, bass);
}

// ═══════════════════════════════════════════════════════════════════════════
// ADDED FOR mõdPulse (devices/modpulse; tests in test/modpulse.test.js)
// ═══════════════════════════════════════════════════════════════════════════

// The pitch set whose tones are these semitones above the lowest (in any order, octaves kept),
// e.g. [0, 4, 7] -> 'major', [0, 3, 7, 10] -> 'minor7'; null if none. Chords come before scales
// (PITCH_SET_GROUPS order), so a chord built from a scale finds its pure ratios.
function pitchSetFor(semitones) {
  var lo = Math.min.apply(null, semitones || []);
  var s = (semitones || []).map(function (x) { return x - lo; }).sort(function (a, b) { return a - b; });
  var hit = null;
  PITCH_SET_GROUPS.some(function (g) {
    return Object.keys(g.sets).some(function (id) {
      var t = g.sets[id].semitones;
      if (t.length !== s.length) return false;
      for (var i = 0; i < t.length; i++) if (t[i] !== s[i]) return false;
      hit = id; return true;
    });
  });
  return hit;
}

// ═══════════════════════════════════════════════════════════════════════════
// NOTATION — MIDI notes to written music, MusicXML, and suite handoff links
// (added for the Clip → Score device, devices/clip-score; tests in test/notation.test.js)
// ═══════════════════════════════════════════════════════════════════════════
// notate(notes, opts)         -> a score: staves, voices, bars, written values, ties, spelling
// musicXml(score, opts)       -> MusicXML 4.0 (score-partwise) text of that score
// spellerFor(rootPc, modeId)  -> midi -> {step, alter, octave}, spelled in the key
// splitDuration(at, len, m)   -> the written values (with dots) that make up a length in a bar
// handoffUrl(app, item)       -> a suite link (modriff-site suite/mod-suite.js, v1)
// Times are quarter notes (Live's beats). Tuplets are not written.

var NT_EPS = 1e-6;
// Written values: each note value plain and dotted, longest first. q = length in quarter notes.
var NT_WRITTEN = (function () {
  var out = [];
  [[4, 'whole'], [2, 'half'], [1, 'quarter'], [0.5, 'eighth'], [0.25, '16th'], [0.125, '32nd'], [0.0625, '64th']]
    .forEach(function (v) {
      out.push({ q: v[0] * 1.5, type: v[1], dots: 1, base: v[0] });
      out.push({ q: v[0], type: v[1], dots: 0, base: v[0] });
    });
  return out.sort(function (a, b) { return b.q - a.q; });
})();

function ntNear(a, b) { return Math.abs(a - b) < NT_EPS; }
function ntMultiple(x, unit) { var r = x / unit; return Math.abs(r - Math.round(r)) < NT_EPS; }

// A time signature's bar and beat in quarter notes. 6/8, 9/8, 12/8 (and /16) beat in dotted values.
function meter(num, den) {
  num = num || 4; den = den || 4;
  var unit = 4 / den, compound = den >= 8 && num > 3 && num % 3 === 0;
  return { num: num, den: den, bar: num * unit, beat: compound ? 3 * unit : unit, compound: compound };
}

// May a value v start at offset `at` in the bar? Long values start on a beat and (in 4/4, 2/2 …)
// don't hide the middle of the bar unless they start the bar; short values stay inside their
// beat and sit on their own grid, or end the beat (16th + dotted 8th). Rests are stricter: no
// dotted rests but whole beats of compound time, rests longer than a beat only from the start or the middle
// of the bar, and no syncopated rests inside a beat.
function ntFits(at, v, m, rest) {
  var end = at + v.q;
  if (end > m.bar + NT_EPS) return false;
  var half = m.bar / 2, even = !m.compound && m.num % 2 === 0 && m.num >= 4;
  if (rest && v.dots && !(m.compound && ntMultiple(v.q, m.beat))) return false;
  if (v.q > m.beat - NT_EPS) {
    if (!ntMultiple(at, m.beat)) return false;
    if (rest && v.q > m.beat + NT_EPS && !m.compound && !(at < NT_EPS || (even && ntNear(at, half)))) return false;
    if (even && at > NT_EPS && at < half - NT_EPS && end > half + NT_EPS) return false;
    return true;
  }
  var beatStart = Math.floor((at + NT_EPS) / m.beat) * m.beat;
  if (end > beatStart + m.beat + NT_EPS) return false;
  var inBeat = at - beatStart;
  return ntMultiple(inBeat, v.base) || ntNear(end, beatStart + m.beat) || (!rest && !v.dots && ntMultiple(inBeat, v.base / 2));
}

// The written values, tied together, that fill `len` quarter notes from offset `at` in a bar.
// rest: write it as rests (stricter, see ntFits).
function splitDuration(at, len, m, rest) {
  var out = [], left = len;
  while (left > NT_EPS) {
    var pick = null;
    for (var i = 0; i < NT_WRITTEN.length; i++) {
      var v = NT_WRITTEN[i];
      if (v.q > left + NT_EPS || !ntMultiple(left - v.q, 0.0625)) continue; // what is left stays writable
      if (ntFits(at, v, m, rest)) { pick = v; break; }
    }
    if (!pick) { // off every grid we know (finer than a 64th): the smallest value, so it ends
      pick = NT_WRITTEN[NT_WRITTEN.length - 1];
      if (pick.q > left + NT_EPS) break;
    }
    out.push({ q: pick.q, type: pick.type, dots: pick.dots });
    at += pick.q; left -= pick.q;
  }
  return out;
}

// Each key signature's alteration of a letter: sharps F C G D A E B, flats B E A D G C F.
function sigAlters(sf) {
  var alt = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 }, order = sf >= 0 ? 'FCGDAEB' : 'BEADGCF';
  for (var i = 0; i < Math.abs(sf); i++) alt[order[i]] = sf > 0 ? 1 : -1;
  return alt;
}
var NT_MAJ_DEG = [0, 0, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]; // ♯1 ♭3 ♯4 ♭6 ♭7
var NT_MIN_DEG = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6]; // ♭2 ♮3 ♯4 ♮6 ♮7

// How notes are written in a key. A seven-note scale's own notes are spelled as its degrees
// (spellDegree), so E Hijaz has G♯ and C harmonic minor B♮. Every other note is spelled from the
// tonic: in major-type keys ♯1 ♭3 ♯4 ♭6 ♭7, in minor-type keys ♭2 ♮3 ♯4 ♮6 ♮7. The tonic is the
// root's letter, black roots as flats in a flat key signature (useFlats via keySignature).
function spellerFor(rootPc, modeId, opts) {
  var r = pc(rootPc), steps = scaleSteps(modeId) || (MODES[modeId] && MODES[modeId].steps) || MAJOR_STEPS;
  var sf = opts && opts.sf != null ? opts.sf : keySignature(r, modeId).sf;
  var tonic = (sf < 0 ? NOTE_FLAT : NOTE_SHARP)[r];
  var minorish = steps.indexOf(3) >= 0;
  var seven = steps.length === 7;
  var cache = {};
  function letterAlter(semi) {
    var i = seven ? steps.indexOf(semi) : -1;
    var deg = i >= 0 ? i : (minorish ? NT_MIN_DEG : NT_MAJ_DEG)[semi];
    var s = spellDegree(tonic, deg, semi);
    return { step: s[0], alter: (s.match(/♯/g) || []).length - (s.match(/♭/g) || []).length };
  }
  return function (midi) {
    var semi = pc(midi - r);
    var la = cache[semi] || (cache[semi] = letterAlter(semi));
    return { step: la.step, alter: la.alter, octave: Math.floor((midi - la.alter) / 12) - 1 };
  };
}

// Notes to a score. notes: [{midi, start, dur, vel?, mute?}] in quarter notes, or Live's own note
// dicts ({pitch, start_time, duration, mute}). opts:
//   num, den        time signature (default 4/4)
//   from, to        the part of the clip to write (default: first note's bar to the last note's end)
//   grid            quantize starts and ends to this many quarter notes (default 0.25, a 16th)
//   root, mode      the key (default C major); spelling and key signature follow it
//   key             {sf, mi} to force the key signature
//   clef            'auto' (default), 'treble', 'bass' or 'grand'
//   split           grand staff: notes from here up go on the treble staff (default 60, middle C)
//   muted           include muted notes (default false)
//   tempo           carried into the score for the writer
// Returns {num, den, bar, beat, measures, key: {sf, mi, root, mode, fifths}, tempo, grid,
//   staves: [{clef, number, voices: [{number, measures: [[event…]…]}]}]}. A voice's measures
// array holds, for each bar, its events in order, or null where that voice is silent (the
// first voice of each staff is never null: an empty bar is a whole-bar rest). An event is
//   {at, q, type, dots, rest, measureRest?, notes: [{midi, step, alter, octave, acc, cautionary?, tieStart, tieStop}]}
// with `acc` the accidental to print ('sharp', 'flat', 'natural', 'double-sharp', 'flat-flat')
// or null, worked out per staff and bar against the key signature. A note tied over a barline
// gets its accidental again as a cautionary one (in brackets) when it differs from the key.
function notate(notes, opts) {
  opts = opts || {};
  var m = meter(opts.num, opts.den);
  var grid = opts.grid > 0 ? opts.grid : 0.25;
  var q = function (x) { return Math.round(x / grid) * grid; };
  var root = opts.root != null ? pc(opts.root) : 0, mode = opts.mode || 'major';
  var key = opts.key || keySignature(root, mode);
  var spell = spellerFor(root, mode, { sf: key.sf });

  var list = [];
  (notes || []).forEach(function (n) {
    var midi = n.midi != null ? n.midi : n.pitch;
    var start = n.start != null ? n.start : n.start_time;
    var dur = n.dur != null ? n.dur : n.duration;
    if (midi == null || start == null || !(dur > 0)) return;
    if (n.mute && !opts.muted) return;
    list.push({ midi: Math.round(midi), start: +start, end: +start + +dur });
  });
  var from = opts.from != null ? +opts.from : (list.length ? Math.min.apply(null, list.map(function (n) { return n.start; })) : 0);
  var to = opts.to != null ? +opts.to : (list.length ? Math.max.apply(null, list.map(function (n) { return n.end; })) : from + m.bar);
  var origin = Math.floor((from + NT_EPS) / m.bar) * m.bar; // bar 1 is the bar the region starts in
  var measures = Math.max(1, Math.ceil((to - origin - NT_EPS) / m.bar));
  var stop = origin + measures * m.bar;

  // Quantize into the region; the same pitch struck twice at one time is one note (the longer).
  var byKey = {};
  list.forEach(function (n) {
    if (n.start < from - NT_EPS || n.start >= to - NT_EPS) return;
    var s = Math.max(q(n.start), origin), e = Math.min(q(Math.min(n.end, to)), stop);
    if (s >= stop - NT_EPS) return;
    if (e <= s + NT_EPS) e = Math.min(s + grid, stop);
    var k = n.midi + '@' + s;
    if (!byKey[k] || byKey[k].end < e) byKey[k] = { midi: n.midi, start: s - origin, end: e - origin };
  });
  var qn = Object.keys(byKey).map(function (k) { return byKey[k]; });
  // A pitch struck again before it ends is cut where the new one starts.
  qn.sort(function (a, b) { return a.midi - b.midi || a.start - b.start; });
  for (var i = 0; i + 1 < qn.length; i++) {
    if (qn[i].midi === qn[i + 1].midi && qn[i].end > qn[i + 1].start + NT_EPS) qn[i].end = qn[i + 1].start;
  }

  // Staves: one clef by range, or a grand staff split at `split`.
  var lo = Math.min.apply(null, qn.map(function (n) { return n.midi; }).concat([127]));
  var hi = Math.max.apply(null, qn.map(function (n) { return n.midi; }).concat([0]));
  var clef = opts.clef || 'auto';
  if (clef === 'auto') clef = !qn.length || lo >= 57 ? 'treble' : hi <= 64 ? 'bass' : 'grand';
  var split = opts.split != null ? opts.split : 60;
  var staffDefs = clef === 'grand'
    ? [{ clef: 'treble', has: function (n) { return n.midi >= split; } }, { clef: 'bass', has: function (n) { return n.midi < split; } }]
    : [{ clef: clef, has: function () { return true; } }];

  var voiceNo = 0;
  var staves = staffDefs.map(function (def, si) {
    var mine = qn.filter(def.has);
    // Chords: notes that start and end together. Each chord goes to the first voice free at its
    // start; at one start the higher chord comes first, so voice 1 is the upper line.
    var groups = {};
    mine.forEach(function (n) { var k = n.start + '|' + n.end; (groups[k] = groups[k] || { start: n.start, end: n.end, midis: [] }).midis.push(n.midi); });
    var gl = Object.keys(groups).map(function (k) { var g = groups[k]; g.midis.sort(function (a, b) { return a - b; }); return g; });
    gl.sort(function (a, b) { return a.start - b.start || b.midis[b.midis.length - 1] - a.midis[a.midis.length - 1] || b.end - a.end; });
    var lanes = [];
    gl.forEach(function (g) {
      var lane = null;
      for (var j = 0; j < lanes.length; j++) if (lanes[j].end <= g.start + NT_EPS) { lane = lanes[j]; break; }
      if (!lane) { lane = { end: 0, chords: [] }; lanes.push(lane); }
      lane.chords.push(g); lane.end = g.end;
    });
    if (!lanes.length) lanes.push({ end: 0, chords: [] });
    if (si === 1) voiceNo = Math.max(voiceNo, 4);
    var voices = lanes.map(function (lane, li) {
      return { number: ++voiceNo, measures: voiceMeasures(lane.chords, li === 0) };
    });
    return { clef: def.clef, number: si + 1, voices: voices };
  });

  function voiceMeasures(chords, first) {
    var bars = [];
    for (var b = 0; b < measures; b++) bars.push([]);
    var cursor = 0;
    function place(start, end, midis) {
      // across barlines, then into written values; every piece but the last ties on
      var pieces = [];
      for (var t = start; t < end - NT_EPS;) {
        var bi = Math.floor((t + NT_EPS) / m.bar), barEnd = Math.min((bi + 1) * m.bar, end);
        splitDuration(t - bi * m.bar, barEnd - t, m, !midis).forEach(function (v) {
          pieces.push({ bar: bi, at: t - bi * m.bar, v: v });
          t += v.q;
        });
        t = barEnd;
      }
      pieces.forEach(function (p, k) {
        var ev = { at: p.at, q: p.v.q, type: p.v.type, dots: p.v.dots, rest: !midis, notes: [] };
        if (midis) ev.notes = midis.map(function (x) {
          var s = spell(x);
          return { midi: x, step: s.step, alter: s.alter, octave: s.octave, acc: null,
            tieStart: k < pieces.length - 1, tieStop: k > 0 };
        });
        bars[p.bar].push(ev);
      });
    }
    chords.forEach(function (c) {
      if (c.start > cursor + NT_EPS) gap(cursor, c.start);
      place(c.start, c.end, c.midis);
      cursor = c.end;
    });
    if (cursor < measures * m.bar - NT_EPS) gap(cursor, measures * m.bar);
    function gap(s, e) {
      // rests, bar by bar; a bar this voice doesn't play in stays empty for now
      for (var t = s; t < e - NT_EPS;) {
        var bi = Math.floor((t + NT_EPS) / m.bar), barEnd = Math.min((bi + 1) * m.bar, e);
        if (!(ntNear(t, bi * m.bar) && ntNear(barEnd, (bi + 1) * m.bar))) place(t, barEnd, null);
        t = barEnd;
      }
    }
    return bars.map(function (evs) {
      var sounding = evs.some(function (e) { return !e.rest; });
      if (!sounding) {
        if (!first) return null;
        return [{ at: 0, q: m.bar, type: 'whole', dots: 0, rest: true, measureRest: true, notes: [] }];
      }
      if (!evs.length) return null;
      // a bar that starts with a gap the bar-rest skipped: fill from the bar's start
      var filled = [], t = 0;
      evs.forEach(function (e) {
        if (e.at > t + NT_EPS) splitDuration(t, e.at - t, m, true).forEach(function (v) { filled.push({ at: t, q: v.q, type: v.type, dots: v.dots, rest: true, notes: [] }); t += v.q; });
        filled.push(e); t = e.at + e.q;
      });
      if (t < m.bar - NT_EPS) splitDuration(t, m.bar - t, m, true).forEach(function (v) { filled.push({ at: t, q: v.q, type: v.type, dots: v.dots, rest: true, notes: [] }); t += v.q; });
      return filled;
    });
  }

  // Accidentals: per staff and bar, against the key signature, in time order across voices.
  var sig = sigAlters(key.sf);
  var ACC_NAME = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };
  staves.forEach(function (st) {
    for (var b = 0; b < measures; b++) {
      var seen = {}, evs = [];
      st.voices.forEach(function (v) { (v.measures[b] || []).forEach(function (e) { if (!e.rest) evs.push(e); }); });
      evs.sort(function (a, b2) { return a.at - b2.at; });
      evs.forEach(function (e) {
        e.notes.forEach(function (n) {
          var k = n.step + n.octave, cur = k in seen ? seen[k] : sig[n.step];
          if (n.tieStop) {
            // tied over a barline: a reminder in brackets where the key signature differs (a
            // reader that ignores ties, mõdScore's importer among them, still reads the pitch)
            if (e.at < NT_EPS && n.alter !== sig[n.step]) { n.acc = ACC_NAME[n.alter]; n.cautionary = true; }
            return;
          }
          if (n.alter !== cur) n.acc = ACC_NAME[n.alter];
          seen[k] = n.alter;
        });
      });
    }
  });

  var FIFTHS_PC = { '-7': 11, '-6': 6, '-5': 1, '-4': 8, '-3': 3, '-2': 10, '-1': 5, 0: 0, 1: 7, 2: 2, 3: 9, 4: 4, 5: 11, 6: 6, 7: 1 };
  return {
    num: m.num, den: m.den, bar: m.bar, beat: m.beat, measures: measures, grid: grid, origin: origin,
    key: { sf: key.sf, mi: key.mi ? 1 : 0, root: root, mode: mode, tonic: spell(60 + root).step + ['♭♭', '♭', '', '♯', '♯♯'][spell(60 + root).alter + 2], majorPc: FIFTHS_PC[key.sf] },
    tempo: opts.tempo || null,
    notes: qn.length,
    staves: staves
  };
}

function xmlEsc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// A score from notate() as MusicXML 4.0, score-partwise, one part (two staves for a grand staff).
// opts: title, part (the part's name), software, tempo (overrides score.tempo).
// Each voice fills its bars with rests; voices after the first are written after a <backup> to
// the start of the bar, and only in bars where they play. Ties are written both ways (<tie> for
// sound, <tied> for print). Stems are set only where a staff has two voices in a bar.
function musicXml(score, opts) {
  opts = opts || {};
  var qs = [score.bar];
  score.staves.forEach(function (st) { st.voices.forEach(function (v) { v.measures.forEach(function (bar) { (bar || []).forEach(function (e) { qs.push(e.q); }); }); }); });
  var div = [1, 2, 3, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 192, 480].filter(function (d) {
    return qs.every(function (x) { return ntMultiple(x * d, 1); });
  })[0] || 480;
  var dur = function (x) { return Math.round(x * div); };
  var two = score.staves.length > 1;
  var tempo = opts.tempo != null ? opts.tempo : score.tempo;
  var o = [];
  o.push('<?xml version="1.0" encoding="UTF-8" standalone="no"?>');
  o.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  o.push('<score-partwise version="4.0">');
  if (opts.title) o.push('  <work><work-title>' + xmlEsc(opts.title) + '</work-title></work>');
  o.push('  <identification><encoding><software>' + xmlEsc(opts.software || 'mod-core') + '</software></encoding></identification>');
  o.push('  <part-list><score-part id="P1"><part-name>' + xmlEsc(opts.part || 'Music') + '</part-name></score-part></part-list>');
  o.push('  <part id="P1">');
  for (var b = 0; b < score.measures; b++) {
    o.push('    <measure number="' + (b + 1) + '">');
    if (b === 0) {
      var a = '<attributes><divisions>' + div + '</divisions>' +
        '<key><fifths>' + score.key.sf + '</fifths><mode>' + (score.key.mi ? 'minor' : 'major') + '</mode></key>' +
        '<time><beats>' + score.num + '</beats><beat-type>' + score.den + '</beat-type></time>' +
        (two ? '<staves>2</staves>' : '');
      score.staves.forEach(function (st) {
        a += '<clef' + (two ? ' number="' + st.number + '"' : '') + '>' + (st.clef === 'bass' ? '<sign>F</sign><line>4</line>' : '<sign>G</sign><line>2</line>') + '</clef>';
      });
      o.push('      ' + a + '</attributes>');
      if (tempo) {
        o.push('      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>' +
          Math.round(tempo) + '</per-minute></metronome></direction-type><sound tempo="' + (Math.round(tempo * 100) / 100) + '"/></direction>');
      }
    }
    var wrote = false;
    score.staves.forEach(function (st) {
      var playing = st.voices.filter(function (v) { return v.measures[b]; });
      playing.forEach(function (v, vi) {
        if (wrote) o.push('      <backup><duration>' + dur(score.bar) + '</duration></backup>');
        wrote = true;
        var stem = playing.length > 1 ? (vi === 0 ? 'up' : 'down') : null;
        v.measures[b].forEach(function (e) {
          if (e.rest) {
            o.push('      <note><rest' + (e.measureRest ? ' measure="yes"' : '') + '/><duration>' + dur(e.q) + '</duration><voice>' + v.number + '</voice>' +
              (e.measureRest ? '' : '<type>' + e.type + '</type>' + (e.dots ? '<dot/>' : '')) +
              (two ? '<staff>' + st.number + '</staff>' : '') + '</note>');
            return;
          }
          e.notes.slice().sort(function (x, y) { return x.midi - y.midi; }).forEach(function (n, k) {
            var s = '      <note>' + (k ? '<chord/>' : '') + '<pitch><step>' + n.step + '</step>' + (n.alter ? '<alter>' + n.alter + '</alter>' : '') +
              '<octave>' + n.octave + '</octave></pitch><duration>' + dur(e.q) + '</duration>' +
              (n.tieStop ? '<tie type="stop"/>' : '') + (n.tieStart ? '<tie type="start"/>' : '') +
              '<voice>' + v.number + '</voice><type>' + e.type + '</type>' + (e.dots ? '<dot/>' : '') +
              (n.acc ? '<accidental' + (n.cautionary ? ' parentheses="yes"' : '') + '>' + n.acc + '</accidental>' : '') + (stem ? '<stem>' + stem + '</stem>' : '') +
              (two ? '<staff>' + st.number + '</staff>' : '');
            if (n.tieStop || n.tieStart) s += '<notations>' + (n.tieStop ? '<tied type="stop"/>' : '') + (n.tieStart ? '<tied type="start"/>' : '') + '</notations>';
            o.push(s + '</note>');
          });
        });
      });
    });
    o.push('    </measure>');
  }
  o.push('  </part>');
  o.push('</score-partwise>');
  return o.join('\n') + '\n';
}

// ── Suite handoff links (modriff-site suite/mod-suite.js, v1) ──
// The same link mod-suite.js's url() makes, for hosts with no btoa, TextEncoder or
// URLSearchParams (Max's [v8]): base + app + '/#mod=1&kind=…&from=…&title=…&data=<base64url>'.
// item: {kind: 'midi' | 'musicxml', from, title, data: Uint8Array | number[] | string (UTF-8 text)}.
var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function utf8Bytes(s) {
  var out = [];
  s = String(s);
  for (var i = 0; i < s.length; i++) {
    var c = s.charCodeAt(i);
    if (c >= 0xd800 && c < 0xdc00 && i + 1 < s.length) { var d = s.charCodeAt(i + 1); if (d >= 0xdc00 && d < 0xe000) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; } }
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}
function base64url(bytes) {
  var s = '', i;
  for (i = 0; i + 2 < bytes.length; i += 3) {
    var n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    s += B64[n >> 18] + B64[(n >> 12) & 63] + B64[(n >> 6) & 63] + B64[n & 63];
  }
  if (bytes.length - i === 1) { var x = bytes[i] << 16; s += B64[x >> 18] + B64[(x >> 12) & 63]; }
  else if (bytes.length - i === 2) { var y = (bytes[i] << 16) | (bytes[i + 1] << 8); s += B64[y >> 18] + B64[(y >> 12) & 63] + B64[(y >> 6) & 63]; }
  return s;
}
// application/x-www-form-urlencoded, as URLSearchParams writes it.
function formEncode(s) {
  return utf8Bytes(s).map(function (c) {
    var ch = String.fromCharCode(c);
    if (/[A-Za-z0-9*\-._]/.test(ch)) return ch;
    if (c === 32) return '+';
    return '%' + (c < 16 ? '0' : '') + c.toString(16).toUpperCase();
  }).join('');
}
function handoffUrl(app, item, base) {
  var data = typeof item.data === 'string' ? utf8Bytes(item.data) : Array.prototype.slice.call(item.data);
  var q = 'mod=1&kind=' + formEncode(item.kind);
  if (item.from) q += '&from=' + formEncode(item.from);
  if (item.title) q += '&title=' + formEncode(String(item.title).slice(0, 120));
  return (base || 'https://modriff.com/') + app + '/#' + q + '&data=' + base64url(data);
}

// ═══════════════════════════════════════════════════════════════════════════

return {
  version: VERSION,
  // notes
  LETTERS: LETTERS, pc: pc, noteNumber: noteNumber, noteName: noteName, pcName: pcName,
  midiToHz: midiToHz, hzToMidi: hzToMidi, spellDegree: spellDegree, useFlats: useFlats,
  // scales
  SCALES: SCALES, scale: scale, scaleSteps: scaleSteps, scalePcs: scalePcs,
  scaleFromSteps: scaleFromSteps, inScale: inScale, snapToScale: snapToScale, keySignature: keySignature,
  // chords
  MODES: MODES, TRIAD: TRIAD, SEVENTH: SEVENTH, EXTS: EXTS,
  parseChordSymbol: parseChordSymbol, spellChord: spellChord, nameChord: nameChord, guessChordKey: guessChordKey,
  chordNotePc: chordNotePc, chord: chord, chordNotes: chordNotes, voiceLead: voiceLead,
  transposeChord: transposeChord, diatonicChords: diatonicChords, borrowedChords: borrowedChords,
  secondaryDominants: secondaryDominants, chordModeFor: chordModeFor,
  // tuning
  JI5_CENTS: JI5_CENTS, ratioToCents: ratioToCents, pureOffsetCents: pureOffsetCents,
  PITCH_SETS: PITCH_SETS, PITCH_SET_GROUPS: PITCH_SET_GROUPS, pitchSet: pitchSet,
  pitchSetCents: pitchSetCents, pitchSetHz: pitchSetHz, pitchSetNames: pitchSetNames, toScala: toScala,
  toAscl: toAscl,
  // rhythm
  strikes: strikes, polyrhythm: polyrhythm, polyrhythmNotes: polyrhythmNotes, lcm: lcm,
  pulseHz: pulseHz, bpmForHz: bpmForHz,
  // midi
  midiFile: midiFile,
  // phrases and progressions (mõd MIDI Tools)
  PhraseGen: PhraseGen, PHRASE_STYLES: PHRASE_STYLES, phraseNotes: phraseNotes, rng: rng,
  progression: progression, chordOfNotes: chordOfNotes,
  // added for mõdPulse
  pitchSetFor: pitchSetFor,
  // notation (Clip → Score)
  meter: meter, splitDuration: splitDuration, spellerFor: spellerFor, notate: notate, musicXml: musicXml,
  handoffUrl: handoffUrl, base64url: base64url, utf8Bytes: utf8Bytes
};
});
