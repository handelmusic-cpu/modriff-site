// Every fingering in a 13-page school band chart PDF, checked 2026-12-26 (flute, oboe, clarinets,
// saxophones, brass), typed in our key names. The app must list each one, and the chart's first
// fingering must be ours too. KNOWN holds the places where we differ on purpose.
const test = require('node:test');
const assert = require('node:assert');
const MF = require('../js/load-node.js');

const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const midi = n => NAMES.indexOf(n.slice(0, -1)) + 12 * (+n.slice(-1) + 1);
const name = m => NAMES[m % 12] + (Math.floor(m / 12) - 1);
// One entry per semitone going up from `from`; "/" separates alternates.
const run = (from, list) => Object.fromEntries(list.map((s, i) => [name(midi(from) + i), s.split('/').map(x => x.trim())]));

const FL_BB = 'T 1 4 Eb/Bb 1 Eb';
const flute = run('C4', ['T 1 2 3 4 5 6 C', 'T 1 2 3 4 5 6 C#', 'T 1 2 3 4 5 6', 'T 1 2 3 4 5 6 Eb', 'T 1 2 3 4 5 Eb', 'T 1 2 3 4 Eb',
  'T 1 2 3 6 Eb', 'T 1 2 3 Eb', 'T 1 2 3 G# Eb', 'T 1 2 Eb', FL_BB, 'T 1 Eb', '1 Eb', 'Eb', 'T 2 3 4 5 6', 'T 2 3 4 5 6 Eb',
  'T 1 2 3 4 5 Eb', 'T 1 2 3 4 Eb', 'T 1 2 3 6 Eb', 'T 1 2 3 Eb', 'T 1 2 3 G# Eb', 'T 1 2 Eb', FL_BB, 'T 1 Eb', '1 Eb', 'Eb',
  'T 2 3 Eb', 'T 1 2 3 G# 4 5 6 Eb', 'T 1 2 4 5 Eb', 'T 1 3 4 Eb']);

const oboe = run('A#3', ['1 2 3 LBb 4 5 6 RC', '1 2 3 LB 4 5 6 RC', '1 2 3 4 5 6 RC', '1 2 3 4 5 6 RCs', '1 2 3 4 5 6',
  '1 2 3 4 5 6 REb/1 2 3 LEb 4 5 6', '1 2 3 4 5', '1 2 3 4 5 FR/1 2 3 4 6 REb', '1 2 3 4', '1 2 3', '1 2 3 G#', '1 2', '1 2 4', '1', '1 4',
  'H 2 3 4 5 6 RCs', 'H 2 3 4 5 6', 'H 2 3 4 5 6 REb', 'O1 1 2 3 4 5', 'O1 1 2 3 4 5 FR/O1 1 2 3 4 6 REb', 'O1 1 2 3 4', 'O1 1 2 3',
  'O1 1 2 3 G#', 'O2 1 2', 'O2 1 2 4', 'O2 1', 'O2 1 4']);

const LOW = ['1 2 3 LE 4 5 6 RF/1 2 3 LE 4 5 6/1 2 3 4 5 6 RE', '1 2 3 4 5 6 RF/1 2 3 LF 4 5 6'];
const FS = '1 2 3 LFs 4 5 6 RF/1 2 3 LFs 4 5 6/1 2 3 4 5 6 RFs', FS_BASS = '1 2 3 4 5 6 RFs/1 2 3 LFs 4 5 6';
const MID = ['1 2 3 4 5 6', '1 2 3 4 5 6 RAb', '1 2 3 4 5', '1 2 3 4', '1 2 3 5/1 2 3 4 Bs', '1 2 3', '1 2 3 LCs', '1 2', '1 2 S4/1 2 Ebs/1 4', '1'];
const reg = (p, l) => l.map(s => s.split('/').map(x => (p + ' ' + x).trim()).join('/'));
const cl = fs => reg('T', LOW.concat(fs, MID)).concat(['T', '1/T S3 S4', '', 'Ab', 'A', 'R A'], reg('R T', LOW.concat(fs, MID)), ['R T']);
const clarinet = run('E3', cl(FS).concat(['R T 2 3 4 5', 'R T 2 3 4 RAb']));
const bass = run('D#3', ['T 1 2 3 LE 4 5 6 LowEb'].concat(cl(FS_BASS), reg('R T', ['2 3 4 5/S3 S4', '2 3 4 RAb/Ab RAb',
  '2 3 4 Bs RAb/2 3 5 RAb', '2 3 RAb', '2 3 LCs RAb', '2 RAb', '2H 4 5 RAb/2 4 5 RAb', '2 3 4 Bs RAb/2 3 5 RAb', '2 3 RFs/2 3 RAb',
  '1 2 3 4 5 6 RF/Ab 2 3 LCs RFs', '1 2 4 5 RFs', '1 4 RFs'])));
bass['A#4'] = ['R A', 'R A S2'];

const SX_BB = '1 2 Sb/1 4/1 Bis';
const sax = run('A#3', ['1 2 3 LowBb 4 5 6 LowC', '1 2 3 LowB 4 5 6 LowC', '1 2 3 4 5 6 LowC', '1 2 3 LowCs 4 5 6 LowC', '1 2 3 4 5 6',
  '1 2 3 4 5 6 Eb', '1 2 3 4 5', '1 2 3 4', '1 2 3 5/1 2 3 4 Fsalt', '1 2 3', '1 2 3 G#', '1 2', SX_BB, '1', '2/1 Se', '']
  .concat(reg('O', ['1 2 3 4 5 6', '1 2 3 4 5 6 Eb', '1 2 3 4 5', '1 2 3 4', '1 2 3 5/1 2 3 4 Fsalt', '1 2 3', '1 2 3 G#', '1 2', SX_BB, '1',
    '2/1 Se', '', 'Pd', 'Pd Pe', 'Pd Pe Shi', 'Pd Pe Pf Shi/Ff 2'])));

const TPT = '123 13 23 12 1 2 0 123 13 23 12 1 2 0 23 12 1 2 0 12 1 2 0 1 2 0'.split(' ');
const horn = run('F3', '1 2 0 23 12 1 2 0 12 1 2 0 1 2 0 23 12 1 2 0 2/12 0/1 2 0 1 2 0'.split(' '));
const hornBb = run('F3', '0 123 13 23 12 1 2 0 23 12 1 2 0 12 1 23 12 1 2 0 23 12 1 2 0 2 0'.split(' '));
const bone = run('E2', '7 6 5 4 3 2 1 7 6 5 4 3 2 1/6 5 4 3 2/6 1 4 3 2 1/4 3 2 1'.split(' '));

// Places where our first fingering is not the chart's first one (theirs is still listed).
const E_ = 'we show the left pinky alone first; the chart adds the right pinky F key';
const KNOWN = { clarinet: { E3: E_, B4: E_, 'F#3': E_, 'C#5': E_ },
  'bass-clarinet': { E3: E_, B4: E_, 'F#3': 'same as B♭ clarinet', 'C#5': 'same as B♭ clarinet' },
  horn: { 'C#5': 'chart: 2 or 12', D5: 'chart: 0 or 1' } };
const sort = s => s.split(' ').filter(Boolean).sort().join(' ');

function check(id, chart, read) {
  test('band chart: ' + id, () => {
    const bad = [];
    Object.entries(chart).forEach(([n, want]) => {
      const got = MF.fingerings(MF.byId(id), n).map(read).filter(x => x != null);
      want.map(sort).forEach((w, i) => {
        if (!got.includes(w)) bad.push(n + ' lacks "' + w + '"');
        else if (i === 0 && got[0] !== w && !(KNOWN[id] || {})[n]) bad.push(n + ' first is "' + got[0] + '", chart "' + w + '"');
      });
    });
    assert.deepStrictEqual(bad, []);
  });
}
const keys = f => sort(f.keys.join(' ')), valves = f => f.thumb ? null : f.valves;
check('flute', flute, keys); check('oboe', oboe, keys); check('clarinet', clarinet, keys); check('bass-clarinet', bass, keys);
['alto-sax', 'tenor-sax', 'bari-sax'].forEach(i => check(i, sax, keys));
check('horn', horn, valves); check('horn', hornBb, f => f.thumb ? f.valves : null);
check('trumpet', run('F#3', TPT), valves); check('euphonium-tc-3v', run('F#3', TPT), valves);
check('euphonium-bc-3v', run('E2', TPT), valves); check('tuba-3v', run('E1', TPT), valves);
check('trombone', bone, f => f.position);
