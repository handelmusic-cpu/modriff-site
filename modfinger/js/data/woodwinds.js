/* woodwinds.js — woodwind fingering tables (WRITTEN pitch, sharp spelling).

   How to read a row:   'F#4': ['T 1 2 3 6 Eb', 'T 1 2 3 4 Tr1 | label of an alternate']
   The first entry is the fingering the method books teach; the rest are alternates
   (shown only in Full range). Each entry lists the keys that are CLOSED / PRESSED;
   anything not listed is open. An empty entry means every key is open.

   Source: The Woodwind Fingering Guide (wfg.woodwind.org), "Basic" charts for each
   instrument, alternates from its Alternate charts; where the Basic chart ends, the
   first-listed fingering of the Alternate chart is used (marked "check" in comments).
   Bassoon was cross-checked against the IDRS "Heckel-System Bassoon Standard Fingerings"
   (Lisa Hoyt) up to D5. Chalumeau clarinet, sax low B-flat/A and a few others were filled
   in by the builder where the transcription was incomplete (marked "builder").
   Re-checked against the same charts on 2026-12-25 (every row of the Basic charts).
   Checked against a 13-page school band chart PDF on 2026-12-26 (test/bandchart.test.js holds it).
   Every row needs a player's check: verifiedBy stays empty until then. */
(function (root) {
  var MF = root.MF || (root.MF = {});

  // ---- Key names per chart (the diagram in charts.js draws each one) ------------
  MF.KEYSETS.flute = {
    T: 'Left thumb (B key)', Bb: 'Left thumb B♭ lever', 1: 'Left index', 2: 'Left middle', 3: 'Left ring',
    'G#': 'Left pinky G♯ key', 4: 'Right index', 5: 'Right middle', 6: 'Right ring', Eb: 'Right pinky E♭ key',
    'C#': 'Right pinky low C♯ roller', C: 'Right pinky low C key', Tr1: 'Lower trill key (D trill)',
    Tr2: 'Upper trill key (D♯ trill)', Bbs: 'Right-hand side B♭ lever'
  };
  MF.KEYSETS.clarinet = {
    R: 'Register key (thumb)', T: 'Left thumb hole', A: 'A key (left index)', Ab: 'G♯ key (left index side)',
    1: 'Left index hole', 2: 'Left middle hole', '2H': 'Left middle half-covered', 3: 'Left ring hole', Ebs: 'E♭/B♭ sliver key (left)',
    LCs: 'Left pinky C♯/G♯', LE: 'Left pinky E/B', LF: 'Left pinky F/C', LFs: 'Left pinky F♯/C♯', LAb: 'Left pinky A♭/E♭',
    S1: 'Side key 1 (top)', S2: 'Side key 2', S3: 'Side key 3', S4: 'Side key 4 (E♭/B♭)',
    4: 'Right index hole', 5: 'Right middle hole', 6: 'Right ring hole', Bs: 'B/F♯ sliver key (right)',
    RE: 'Right pinky E/B', RF: 'Right pinky F/C', RFs: 'Right pinky F♯/C♯', RAb: 'Right pinky A♭/E♭',
    LowEb: 'Low E♭ key (bass clarinet)'
  };
  MF.KEYSETS.sax = {
    O: 'Octave key (left thumb)', LowA: 'Low A key (baritone, left thumb)', Ff: 'Front F key (left index)',
    Pd: 'Palm key D', Pe: 'Palm key E♭', Pf: 'Palm key F', 1: 'Left index (B)', Bis: 'Bis B♭ key', 2: 'Left middle (A)',
    3: 'Left ring (G)', 'G#': 'Left pinky G♯', LowCs: 'Left pinky low C♯', LowB: 'Left pinky low B', LowBb: 'Left pinky low B♭',
    Shi: 'Side key high E', Se: 'Side key C', Sb: 'Side key B♭', Fsh: 'High F♯ key', 4: 'Right index (F)', 5: 'Right middle (E)',
    6: 'Right ring (D)', Fsalt: 'Alternate F♯ key', Eb: 'Right pinky E♭', LowC: 'Right pinky low C'
  };
  MF.KEYSETS.oboe = {
    O1: 'Thumb octave key', O2: 'Side octave key', H: 'Half-hole (left index rolled)', 1: 'Left index', SB: 'B trill key',
    2: 'Left middle', 3: 'Left ring', 'G#': 'Left pinky G♯', LBb: 'Left pinky low B♭', LB: 'Left pinky low B',
    LEb: 'Left pinky E♭', LF: 'Left F key', SA: 'Side key (A trill)', 'SG#': 'Side key (G♯ trill)',
    4: 'Right index', 5: 'Right middle', FR: 'F resonance key', 6: 'Right ring', Ban: 'Banana key',
    RC: 'Right pinky low C', RCs: 'Right pinky low C♯', REb: 'Right pinky E♭'
  };
  MF.KEYSETS.bassoon = {
    Vd: 'Flick key D (left thumb)', Vb: 'Flick key B (left thumb)', Va: 'Flick key A (left thumb)', W: 'Whisper key (left thumb)',
    LTcs: 'Left thumb C♯ key', LTbb: 'Left thumb low B♭', LTb: 'Left thumb low B', LTc: 'Left thumb low C', LTd: 'Left thumb low D',
    1: 'Left index (E hole)', H: 'Left index half-hole', Hq: 'Left index hole ¾ open (¼ covered)', Ht: 'Left index hole ¼ open (¾ covered)',
    LEbS: 'E♭ sliver (between left 1 and 2)', 2: 'Left middle (D hole)', '2H': 'Left middle half-covered', 3: 'Left ring key (C)',
    LEb: 'Left pinky E♭', LCs: 'Left pinky C♯', RTe: 'Right thumb E key', RTfs: 'Right thumb F♯ key', RTgs: 'Right thumb G♯ key',
    RTbb: 'Right thumb B♭ key', 4: 'Right index (B hole)', 5: 'Right middle (A hole)', RBbS: 'B♭ sliver (right)', 6: 'Right ring key (G)',
    RF: 'Right pinky low F', RFs: 'Right pinky F♯', RGs: 'Right pinky G♯ (A♭)'
  };

  // ---- Flute (Boehm, C foot) — also piccolo (written pitch, no low C/C♯) ----------
  var FLUTE = {
    'C4': ['T 1 2 3 4 5 6 C'],
    'C#4': ['T 1 2 3 4 5 6 C#'],
    'D4': ['T 1 2 3 4 5 6'],
    'D#4': ['T 1 2 3 4 5 6 Eb'],
    'E4': ['T 1 2 3 4 5 Eb'],
    'F4': ['T 1 2 3 4 Eb'],
    'F#4': ['T 1 2 3 6 Eb'],
    'G4': ['T 1 2 3 Eb'],
    'G#4': ['T 1 2 3 G# Eb'],
    'A4': ['T 1 2 Eb'],
    'A#4': ['T 1 4 Eb | One-and-one B♭', 'Bb 1 Eb | Thumb B♭', 'T 1 Bbs Eb | Side-lever B♭'],
    'B4': ['T 1 Eb'],
    'C5': ['1 Eb'],
    'C#5': ['Eb'],
    'D5': ['T 2 3 4 5 6'],
    'D#5': ['T 2 3 4 5 6 Eb'],
    'E5': ['T 1 2 3 4 5 Eb'],
    'F5': ['T 1 2 3 4 Eb'],
    'F#5': ['T 1 2 3 6 Eb'],
    'G5': ['T 1 2 3 Eb'],
    'G#5': ['T 1 2 3 G# Eb'],
    'A5': ['T 1 2 Eb'],
    'A#5': ['T 1 4 Eb | One-and-one B♭', 'Bb 1 Eb | Thumb B♭', 'T 1 Bbs Eb | Side-lever B♭'],
    'B5': ['T 1 Eb'],
    'C6': ['1 Eb'],
    'C#6': ['Eb'],                       // check: WFG Basic shows only E♭ closed
    'D6': ['T 2 3 Eb'],
    'D#6': ['T 1 2 3 G# 4 5 6 Eb'],
    'E6': ['T 1 2 4 5 Eb'],
    'F6': ['T 1 3 4 Eb'],
    'F#6': ['T 1 3 6 Eb'],
    'G6': ['1 2 3 Eb'],
    'G#6': ['2 3 G# Eb'],
    'A6': ['T 2 4 Eb'],
    'A#6': ['T 4 Tr1', 'T 4 Tr2 | Sharper'],   // WFG 'T ---|1D--': index finger + D trill key
    'B6': ['T 1 3 Tr2'],
    'C7': ['1 2 3 G# 4']
  };

  // ---- B♭ / E♭ / bass clarinet (Boehm) --------------------------------------------
  var CLARINET = {
    'D#3': ['T 1 2 3 LE 4 5 6 LowEb | Low E♭ key (bass clarinet)'],
    'E3': ['T 1 2 3 LE 4 5 6', 'T 1 2 3 4 5 6 RE | Right pinky E', 'T 1 2 3 LE 4 5 6 RF | Left pinky E with right pinky F'],
    'F3': ['T 1 2 3 4 5 6 RF', 'T 1 2 3 LF 4 5 6 | Left pinky F'],
    'F#3': ['T 1 2 3 LFs 4 5 6', 'T 1 2 3 4 5 6 RFs | Right pinky F♯', 'T 1 2 3 LFs 4 5 6 RF | Left pinky F♯ with right pinky F'],
    'G3': ['T 1 2 3 4 5 6'],
    'G#3': ['T 1 2 3 4 5 6 RAb', 'T 1 2 3 LAb 4 5 6 | Left pinky A♭ (some clarinets)'],
    'A3': ['T 1 2 3 4 5'],
    'A#3': ['T 1 2 3 4'],
    'B3': ['T 1 2 3 5', 'T 1 2 3 4 Bs | Chromatic B (with B♭3 or F4)'],
    'C4': ['T 1 2 3'],
    'C#4': ['T 1 2 3 LCs'],
    'D4': ['T 1 2'],
    'D#4': ['T 1 2 S4', 'T 1 2 Ebs | Sliver E♭ (chromatic)', 'T 1 4 | One-and-one E♭'],
    'E4': ['T 1'],
    'F4': ['T'],
    'F#4': ['1', 'T S3 S4 | Chromatic F♯ (with F4)'],
    'G4': [''],
    'G#4': ['Ab', 'T Ab S3 S4 | With F♯4'],
    'A4': ['A', 'A 5 6 RF | Fuller sound'],
    'A#4': ['R A', 'R A 3 6 RF | In tune, fuller'],
    'B4': ['R T 1 2 3 LE 4 5 6', 'R T 1 2 3 4 5 6 RE | Right pinky B', 'R T 1 2 3 LE 4 5 6 RF | Left pinky B with right pinky C'],
    'C5': ['R T 1 2 3 4 5 6 RF', 'R T 1 2 3 LF 4 5 6 | Left pinky C'],
    'C#5': ['R T 1 2 3 LFs 4 5 6', 'R T 1 2 3 4 5 6 RFs | Right pinky C♯', 'R T 1 2 3 LFs 4 5 6 RF | Left pinky C♯ with right pinky C'],
    'D5': ['R T 1 2 3 4 5 6'],
    'D#5': ['R T 1 2 3 4 5 6 RAb', 'R T 1 2 3 LAb 4 5 6 | Left pinky E♭ (some clarinets)'],
    'E5': ['R T 1 2 3 4 5'],
    'F5': ['R T 1 2 3 4'],
    'F#5': ['R T 1 2 3 5', 'R T 1 2 3 4 Bs | Chromatic F♯', 'R T 1 2 3 6 | With D5'],
    'G5': ['R T 1 2 3'],
    'G#5': ['R T 1 2 3 LCs', 'R T 1 2 4 5 | With right-hand fingers'],
    'A5': ['R T 1 2'],
    'A#5': ['R T 1 2 S4', 'R T 1 2 Ebs | Sliver B♭ (chromatic)', 'R T 1 4 | One-and-one B♭'],
    'B5': ['R T 1'],
    'C6': ['R T', 'R T 4 5 6 | Large skips, soft'],
    'C#6': ['R T 2 3 4 5', 'R T S3 S4 | Trill with C6'],
    'D6': ['R T 2 3 4 RAb', 'R T Ab 2 3 4 5 | Full tone, soft'],
    'D#6': ['R T 2 3 4 Bs RAb', 'R T 2 3 6 RAb | From the clarion'],
    'E6': ['R T 2 3 RAb', 'R T Ab 2 3'],
    'F6': ['R T 2 3 LCs RAb', 'R T 1 2 3 LCs 4 5 6 | Soft, slurs'],
    'F#6': ['R T 2 RAb', 'R T 1 2 4 5 6 RAb | Slurs'],
    'G6': ['R T 2 4 5 RAb', 'R T 1 4 5 RAb | Slurs from the clarion'],
    'G#6': ['R T 2 3 LFs 4 6', 'R T 2 3 4 6 RFs'],        // check: altissimo, first-listed
    'A6': ['R T 2 3 RF', 'R T 2 3 LF'],                    // check
    'A#6': ['R T Ab 2 3 LCs RAb', 'R T Ab 2 3 LCs RFs'], // check
    'B6': ['R T Ab 1 2 4 5', 'R T 1 2 4 5 RFs'],           // check
    'C7': ['R T Ab 1 4 RFs', 'R T 1 4 RAb']                // check
  };

  // Bass clarinet: same as B♭ clarinet up to C♯6 except for one alternate. The top octave comes from a
  // 13-page school band chart PDF (single source); E♭6 and A♭6 have the same fingering there.
  var BASS_CLARINET = Object.assign({}, CLARINET, {
    'A#4': ['R A', 'R A S2 | With side key 2', 'R A 3 6 RF | In tune, fuller'],
    'D6': ['R T 2 3 4 RAb', 'R T Ab RAb | G♯ key'],
    'D#6': ['R T 2 3 4 Bs RAb', 'R T 2 3 5 RAb'],
    'E6': ['R T 2 3 RAb'],
    'F6': ['R T 2 3 LCs RAb'],
    'F#6': ['R T 2 RAb'],
    'G6': ['R T 2H 4 5 RAb | Left middle finger covers half', 'R T 2 4 5 RAb'],
    'G#6': ['R T 2 3 4 Bs RAb', 'R T 2 3 5 RAb'],
    'A6': ['R T 2 3 RFs', 'R T 2 3 RAb'],
    'A#6': ['R T 1 2 3 4 5 6 RF', 'R T Ab 2 3 LCs RFs'],
    'B6': ['R T 1 2 4 5 RFs'],
    'C7': ['R T 1 4 RFs']
  });

  // ---- Saxophone (soprano, alto, tenor, baritone share written fingerings) --------
  var SAX = {
    'A3': ['1 2 3 LowBb 4 5 6 LowC LowA | Baritone low A key'],   // builder: low B♭ + low A
    'A#3': ['1 2 3 LowBb 4 5 6 LowC'],
    'B3': ['1 2 3 LowB 4 5 6 LowC'],
    'C4': ['1 2 3 4 5 6 LowC'],
    'C#4': ['1 2 3 LowCs 4 5 6 LowC'],
    'D4': ['1 2 3 4 5 6'],
    'D#4': ['1 2 3 4 5 6 Eb'],
    'E4': ['1 2 3 4 5'],
    'F4': ['1 2 3 4'],
    'F#4': ['1 2 3 5', '1 2 3 4 Fsalt | Chromatic F♯'],
    'G4': ['1 2 3'],
    'G#4': ['1 2 3 G#'],
    'A4': ['1 2'],
    'A#4': ['1 2 Sb | Side B♭', '1 4 | One-and-one B♭', '1 Bis | Bis B♭'],
    'B4': ['1'],
    'C5': ['2', '1 Se | Side C (chromatic)'],
    'C#5': [' | All keys open', 'O 3 4 5 6 | In tune, leading to D'],
    'D5': ['O 1 2 3 4 5 6'],
    'D#5': ['O 1 2 3 4 5 6 Eb'],
    'E5': ['O 1 2 3 4 5'],
    'F5': ['O 1 2 3 4'],
    'F#5': ['O 1 2 3 5', 'O 1 2 3 6', 'O 1 2 3 4 Fsalt | Chromatic F♯'],
    'G5': ['O 1 2 3'],
    'G#5': ['O 1 2 3 G#'],
    'A5': ['O 1 2'],
    'A#5': ['O 1 2 Sb | Side B♭', 'O 1 4 | One-and-one B♭', 'O 1 Bis | Bis B♭'],
    'B5': ['O 1'],
    'C6': ['O 2', 'O 1 Se | Side C (chromatic)'],
    'C#6': ['O', 'O 4 5 6 | Steadier tone'],
    'D6': ['O Pd', 'O Pe 2 | With C6'],
    'D#6': ['O Pd Pe'],
    'E6': ['O Pd Pe Shi', 'O Ff 2 3 | Front F E'],
    'F6': ['O Pd Pe Pf Shi', 'O Ff 2 | Front F'],
    'F#6': ['O Pd Pe Pf Shi Fsh | High F♯ key', 'O Ff 2 Sb | Front F F♯']   // builder/check
  };

  // ---- Oboe / English horn (conservatory system, thumbplate) -----------------------
  var OBOE = {
    'A#3': ['1 2 3 LBb 4 5 6 RC'],
    'B3': ['1 2 3 LB 4 5 6 RC'],
    'C4': ['1 2 3 4 5 6 RC'],
    'C#4': ['1 2 3 4 5 6 RCs'],
    'D4': ['1 2 3 4 5 6'],
    'D#4': ['1 2 3 4 5 6 REb', '1 2 3 LEb 4 5 6 | Left E♭ (with C or C♯)'],
    'E4': ['1 2 3 4 5'],
    'F4': ['1 2 3 4 5 FR | Regular F', '1 2 3 4 6 | Forked F', '1 2 3 4 6 REb | Forked F with E♭ key', '1 2 3 LF 4 5 | Left F'],
    'F#4': ['1 2 3 4'],
    'G4': ['1 2 3'],
    'G#4': ['1 2 3 G#', '1 2 3 SG# | Side G♯ (trill)'],
    'A4': ['1 2'],
    'A#4': ['1 2 4', '1 SB 2 4 | Trill with B'],
    'B4': ['1'],
    'C5': ['1 4'],
    'C#5': ['H 2 3 4 5 6 RCs'],
    'D5': ['H 2 3 4 5 6'],
    'D#5': ['H 2 3 4 5 6 REb'],
    'E5': ['O1 1 2 3 4 5'],
    'F5': ['O1 1 2 3 4 5 FR | Regular F', 'O1 1 2 3 4 6 | Forked F', 'O1 1 2 3 4 6 REb | Forked F with E♭ key', 'O1 1 2 3 LF 4 5 | Left F'],
    'F#5': ['O1 1 2 3 4'],
    'G5': ['O1 1 2 3'],
    'G#5': ['O1 1 2 3 G#', 'O1 1 2 3 SG# | Side G♯ (trill)'],
    'A5': ['O2 1 2'],
    'A#5': ['O2 1 2 4'],
    'B5': ['O2 1'],
    'C6': ['O2 1 4'],
    'C#6': ['2 3 4 RC', '2 3 4 5 RC'],
    'D6': ['H 2 3 RC', 'H 2 3 5 RC | Better intonation'],
    'D#6': ['H 2 3 LB 5 6', 'H 2 3 5 6 REb'],
    'E6': ['O1 H 2 3 G# LEb 5 6', 'O1 H 2 3 SG# 5 6 REb'],
    'F6': ['O1 H 2 G# LEb 5 6', 'O1 H 2 SG# 5 6 REb'],
    'F#6': ['O1 1 2 4 5 FR', 'O1 1 2 LF 4 5'],     // check: WFG alternate chart, first-listed
    'G6': ['O1 1 3 4', 'O1 1 4']                    // check
  };

  // ---- Bassoon (Heckel system) -----------------------------------------------------
  var BASSOON = {
    'A#1': ['LTbb LTb LTc LTd 1 2 3 RTe 4 5 6 RF'],
    'B1': ['LTb LTc LTd 1 2 3 RTe 4 5 6 RF'],
    'C2': ['LTc LTd 1 2 3 RTe 4 5 6 RF'],
    'C#2': ['LTc LTd 1 2 3 LCs RTe 4 5 6 RF'],
    'D2': ['LTd 1 2 3 RTe 4 5 6 RF'],
    'D#2': ['LTd 1 2 3 LEb RTe 4 5 6 RF'],
    'E2': ['W 1 2 3 RTe 4 5 6 RF', 'W 1 2 3 LCs RTe 4 5 6 RF | Lower, matches D and F'],
    'F2': ['W 1 2 3 4 5 6 RF'],
    'F#2': ['W 1 2 3 RTfs 4 5 6 RF', 'W 1 2 3 4 5 6 RFs | Pinky F♯'],
    'G2': ['W 1 2 3 4 5 6'],
    'G#2': ['W 1 2 3 4 5 6 RGs', 'W 1 2 3 RTgs 4 5 6 | Thumb G♯'],
    'A2': ['W 1 2 3 4 5'],
    'A#2': ['W 1 2 3 RTbb 4 5', 'W 1 2 3 4 5 RBbS | Sliver B♭'],
    'B2': ['W 1 2 3 4'],
    'C3': ['W 1 2 3'],
    'C#3': ['LTd LTcs W 1 2 3'],
    'D3': ['W 1 2'],
    'D#3': ['W 1 3', 'W 1 3 RTbb 5 | Soft'],
    'E3': ['W 1', 'W 1 RTe 6 RF | Soft'],
    'F3': ['W', 'LTbb RTe 4 6 | Soft'],
    'F#3': ['W Hq 2 3 RTfs 4 5 6 RF', 'W Hq 2 3 4 5 6 RF RFs | Pinky F♯'],
    'G3': ['W H 2 3 LEb 4 5 6', 'W H 2 3 4 5 6 RGs | Pinky G♯ key instead of E♭'],
    'G#3': ['W Ht 2 3 4 5 6 RGs', 'W Ht 2 3 RTgs 4 5 6 | Thumb G♯'],
    'A3': ['1 2 3 4 5', 'Va 1 2 3 4 5 | Flick A key on the slur'],
    'A#3': ['1 2 3 RTbb 4 5', 'Va 1 2 3 RTbb 4 5 | Flick on the slur', '1 2 3 4 5 RBbS | Sliver B♭'],
    'B3': ['1 2 3 4', 'Vb 1 2 3 4 | Flick on the slur'],
    'C4': ['1 2 3', 'Vb 1 2 3 | Flick on the slur'],
    'C#4': ['LTd LTcs 1 2 3', 'LTcs 1 2 3 5 6 RF | For slurs'],
    'D4': ['1 2', 'Vd 1 2 | Flick on the slur', '1 2 5 6 RF | Soft'],
    'D#4': ['1 2 4 5 6', '1 2 4 6'],
    'E4': ['1 3 LEb 4 5 6', '1 3 LEb 5 6'],
    'F4': ['1 3 LEb 4 5', '1 3 4 5 | Without E♭ key'],
    'F#4': ['2 3 LEb RTbb 4 5', '2 3 LEb 4 5 RF | Pinky F (IDRS lists this first)'],
    'G4': ['W H 2 3 LEb 4 RF', 'W H 2 3 4 RF | Without E♭ key'],
    'G#4': ['W Ht 2 3 LEb 6', 'W H 2 3 LEb 6'],
    'A4': ['Va LTcs 1 2 3 LEb 6', 'Va LTcs 1 2 3 LEb RF'],
    'A#4': ['Va LTcs 1 2 3 LEb 4 5 RF', 'Va LTcs 1 2 3 4 5 RF'],
    'B4': ['Vb 1 2 LEb RTbb 4 5 RF', 'Vb 1 2 LEb RTbb 4 RF'],           // check: above WFG Basic
    'C5': ['Vb 1 LEb RTbb 4 5 RF', 'Vb 1 LEb RTbb 4 RF'],               // check
    'C#5': ['Vd Vb 1 3 LEb 4 6', 'Vd 1 3 LEb 4 6'],                     // check
    'D5': ['Vd 2H 3 LEb RTbb 6 RF', 'Vd 2 3 LEb RTbb 6 RGs'],           // check
    'D#5': ['Vd LEbS 3 LEb RTbb 6 RGs'],                                // check: no second source
    'E5': ['LTcs H 2 3 RTgs 4 5 6 RF']                                  // check: no second source
  };

  var WFG = 'The Woodwind Fingering Guide (wfg.woodwind.org), Basic chart';

  function ww(def, table) { def.family = 'woodwinds'; def.table = table; return MF.register(def); }

  ww({ id: 'piccolo', name: 'Piccolo', chart: 'flute', transpose: 12, clefs: [{ clef: 'treble' }],
    range: { beginner: ['D4', 'A5'], full: ['D4', 'C7'] },
    source: WFG + ' for flute (piccolo uses the flute fingerings; third octave may differ slightly)' }, FLUTE);
  ww({ id: 'flute', name: 'Flute', chart: 'flute', clefs: [{ clef: 'treble' }],
    range: { beginner: ['C4', 'F6'], full: ['C4', 'C7'] }, source: WFG + ' for flute' }, FLUTE);
  ww({ id: 'oboe', name: 'Oboe', chart: 'oboe', clefs: [{ clef: 'treble' }],
    range: { beginner: ['C4', 'C6'], full: ['Bb3', 'G6'] }, source: WFG + ' for oboe' }, OBOE);
  ww({ id: 'english-horn', name: 'English Horn', chart: 'oboe', transpose: -7, clefs: [{ clef: 'treble' }],
    range: { beginner: ['C4', 'C6'], full: ['B3', 'F6'] },
    source: WFG + ' for oboe (English horn reads the same written fingerings)' }, OBOE);
  ww({ id: 'bassoon', name: 'Bassoon', chart: 'bassoon', clefs: [{ clef: 'bass', to: 'C#4' }, { clef: 'tenor', from: 'D4' }],
    range: { beginner: ['E2', 'F4'], full: ['Bb1', 'E5'] },
    source: WFG + ' for bassoon, cross-checked with the IDRS Heckel-System Bassoon Standard Fingerings (Lisa Hoyt)' }, BASSOON);
  ww({ id: 'eb-clarinet', name: 'E♭ Clarinet', chart: 'clarinet', transpose: 3, clefs: [{ clef: 'treble' }],
    range: { beginner: ['E3', 'C6'], full: ['E3', 'G6'] }, source: WFG + ' for clarinet' }, CLARINET);
  ww({ id: 'clarinet', name: 'B♭ Clarinet', chart: 'clarinet', transpose: -2, clefs: [{ clef: 'treble' }],
    range: { beginner: ['E3', 'C6'], full: ['E3', 'C7'] }, source: WFG + ' for clarinet (altissimo above G6 from its Alternate chart)' }, CLARINET);
  ww({ id: 'bass-clarinet', name: 'Bass Clarinet', chart: 'clarinet', transpose: -14, clefs: [{ clef: 'treble' }],
    range: { beginner: ['E3', 'G5'], full: ['Eb3', 'C7'] },
    source: WFG + ' for clarinet (bass clarinet with low E♭ key, treble-clef written pitch); low E♭ and D6 to C7 from a school band chart' }, BASS_CLARINET);
  ww({ id: 'soprano-sax', name: 'Soprano Saxophone', chart: 'sax', transpose: -2, clefs: [{ clef: 'treble' }],
    range: { beginner: ['Bb3', 'C6'], full: ['Bb3', 'F6'] }, source: WFG + ' for saxophone' }, SAX);
  ww({ id: 'alto-sax', name: 'Alto Saxophone', chart: 'sax', transpose: -9, clefs: [{ clef: 'treble' }],
    range: { beginner: ['Bb3', 'C6'], full: ['Bb3', 'F#6'] }, source: WFG + ' for saxophone (high F♯ key)' }, SAX);
  ww({ id: 'tenor-sax', name: 'Tenor Saxophone', chart: 'sax', transpose: -14, clefs: [{ clef: 'treble' }],
    range: { beginner: ['Bb3', 'C6'], full: ['Bb3', 'F#6'] }, source: WFG + ' for saxophone (high F♯ key)' }, SAX);
  ww({ id: 'bari-sax', name: 'Baritone Saxophone', chart: 'sax', transpose: -21, clefs: [{ clef: 'treble' }],
    range: { beginner: ['Bb3', 'C6'], full: ['A3', 'F#6'] }, source: WFG + ' for saxophone (low A key; high F♯ key)' }, SAX);

  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
