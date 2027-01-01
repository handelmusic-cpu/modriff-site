// node --test modkit/test/modkit.test.mjs : clips, the tempo guess, kits and the project file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as N from '../notes.js';
import { BANK_B, LIBRARY, byFile } from '../library.js';
import { KITS, PACKS, kitById, packOf } from '../packs.js';
import { newProject, upgrade, pack, unpack, kitBeat, kitPads, layBeat, putKit, removeKit, PADS } from '../project.js';
import { grooveFrom, tidyGroove, seats, layGroove } from '../grooves.js';
import * as L from '../lanes.js';
import { packPads, packSeq, stepOf, PAD_FIELDS } from '../wire.js';

test('swing maps ticks to beats and back', () => {
  for (const s of [0, 0.2, 0.55]) for (let t = 0; t < 400; t += 5) assert.ok(Math.abs(N.beatToTick(N.tickToBeat(t, s), s) - t) < 1e-9);
});
test('a hit just ahead of the loop lands on beat 1 of the next time round', () => {
  assert.deepEqual(N.placeHit(3.98, N.emptyClip(1), 0, 24), { at: 0, pass: 1 });
  assert.deepEqual(N.placeHit(-0.01, N.emptyClip(1), 0, 0), { at: 383, pass: -1 });
});
test('a block of notes stops at the edge and keeps its shape', () => {
  const c = N.emptyClip(1), a = N.add(c, { pad: 0, at: 24 }), b = N.add(c, { pad: 1, at: 96 });
  N.moveBy(c, [a, b], -200);
  assert.deepEqual([a.at, b.at], [0, 72]);
});
test('repeat grows the clip', () => {
  const c = N.emptyClip(1);
  for (let i = 0; i < 4; i++) N.add(c, { pad: 0, at: i * 96 });
  assert.equal(N.duplicate(c, [...c.notes]).length, 4);
  assert.equal(c.bars, 2);
});
test('the tempo of loose playing is found', () => {
  for (const bpm of [78, 96, 124]) {
    const jitter = [0.004, -0.006, 0.003, -0.002, 0.005, -0.004, 0.002, 0];
    const hits = [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => ({ pad: i % 2 ? 2 : 0, note: 0, vel: 1, len: 0.1, time: s * 15 / bpm + jitter[i] }));
    const r = N.clipFromHits(hits, { prefer: 95, grid: 24 });
    assert.ok(Math.abs(r.bpm - bpm) <= 1.5, bpm + ' heard as ' + r.bpm);
    assert.deepEqual(r.clip.notes.map(n => n.at), hits.map((_, i) => i * 48));
  }
});
test('every kit is whole and its files are here', () => {
  const file = e => (Array.isArray(e) ? e[0] : e);
  for (const k of KITS) { assert.equal(k.pads.length, 16, k.id); for (const e of k.pads) assert.ok(byFile(file(e)), k.id + ' ' + file(e)); assert.ok(kitBeat(k).notes.length > 7, k.id); }
  for (const e of BANK_B) assert.ok(byFile(file(e)));
  for (const s of LIBRARY) assert.ok(fs.existsSync(new URL((s.file.startsWith('machines/') ? '../' : '../sounds/') + s.file, import.meta.url)), s.file);
});
test('a hit splits every way, splits again, and comes back as one', () => {
  for (const [hits, over] of N.SPLITS) {
    const c = N.emptyClip(1), n = N.add(c, { pad: 6, at: 48, vel: 0.8 }), k = N.add(c, { pad: 0, at: 60 });
    N.add(c, { pad: 6, at: 48 + 24 });
    const got = N.split(c, n, hits, over);
    assert.equal(got.length, hits);
    got.forEach((x, i) => assert.ok(Math.abs(x.at - (48 + i * over * 24 / hits)) < 0.001));
    assert.ok(c.notes.includes(k));
    if (hits > 1) { assert.equal(N.groupOf(c, got[1]).length, hits); assert.equal(N.split(c, got[hits - 1], 5, 4).length, 5); }
    assert.equal(N.split(c, c.notes.find(x => x.pad === 6 && x.at === 48), 1, 1)[0].at, 48);
  }
  const c = N.emptyClip(1);
  assert.equal(N.split(c, N.add(c, { pad: 0, at: 360 }), 3, 4), null);
});
test('a split quantizes as one, and what a note carries survives saving', () => {
  const p = newProject('analog', { beat: false }), c = p.clips[0], got = N.split(c, N.add(c, { pad: 2, at: 50, note: 0 }), 7, 4);
  got[2].note = 5; got[3].chance = 0.4; got[4].orn = 2;
  N.quantize(c, [got[3]], 24);
  assert.equal(got[0].at, 48);
  const same = upgrade(JSON.parse(JSON.stringify(p))).clips[0].notes;
  assert.deepEqual(same, c.notes);
});
test('the player gets grace hits on the same dice as their note', () => {
  const p = newProject('analog', { beat: false });
  N.add(p.clips[0], { pad: 2, at: 0, orn: 2, chance: 0.5 });
  const d = [...packSeq({ ...p, click: false })].slice(7 + 1 + 1), notes = d.slice(2, 2 + 7 * d[1]);
  assert.equal(d[1], 4);
  for (let i = 0; i < 4; i++) { assert.equal(notes[i * 7 + 5], 0.5); assert.equal(notes[i * 7 + 6], 0); assert.ok(notes[i * 7 + 1] < 1920); }
  assert.equal(stepOf(96 / 7), 69);
});
test('the Aux kit and its beat leave the drums alone', () => {
  const p = newProject('analog'), was = p.clips[0].notes.length, c = layBeat(p.clips[0], kitById('latin'), 2);
  assert.equal(c.notes.filter(n => n.pad < 32).length, was);
  assert.ok(c.notes.some(n => n.pad >= 32 && n.at >= 384));
  // A project from before kits were a list: two banks, or three.
  const { kits, ...one } = p, old = upgrade({ ...one, kit: 'jazz', pads: p.pads.slice(0, 32) });
  assert.equal(old.pads[32].name, 'Shaker');
  assert.deepEqual(old.kits.map(k => k.id), ['jazz', 'extras', 'perc']);
});
test('six kits: each keeps to its own pads, hits, choke and level', () => {
  const p = newProject('analog');
  for (const id of ['studio', 'hiphop', 'latin']) { putKit(p, id, p.kits.length); p.clips[0] = layBeat(p.clips[0], kitById(id), p.kits.length - 1); }
  assert.equal(p.kits.length, 6); assert.equal(p.pads.length, PADS);
  p.kits[3].vol = 0.4; p.kits[4].mute = true;
  const d = packPads(p, () => 1), f = (pad, field) => d[pad * PAD_FIELDS + field];
  assert.ok(Math.abs(f(48, 7) - p.pads[48].gain ** 2 * 1.25 / 4) < 1e-9);
  assert.equal(f(64, 18), 1); assert.equal(f(48, 18), 0);
  assert.notEqual(f(6, 23), f(54, 23)); assert.equal(f(54, 23), f(55, 23));
  const hits = k => p.clips[0].notes.filter(n => n.pad >> 4 === k).length, was = [hits(0), hits(4), hits(5)], name = p.pads[64].name;
  removeKit(p, 3);
  assert.deepEqual([hits(0), hits(3), hits(4)], was); assert.equal(p.pads[48].name, name); assert.equal(p.pads.length, PADS); assert.equal(hits(5), 0);
});
test('packs: every kit is in one, free kits use only free sounds, paid pads say whose they are', () => {
  assert.equal(new Set(PACKS.flatMap(p => p.kits)).size, KITS.length);
  for (const k of KITS) for (const pad of kitPads(k)) {
    if (k.pack === 'free') assert.equal(packOf(pad.src.lib), 'free'), assert.equal(pad.pack, '');
    else assert.equal(pad.pack, k.pack);
  }
});
test('a project survives its file, and a damaged one is made safe', () => {
  const p = newProject('jazz');
  p.pads[3].src = { user: 'x' };
  const got = unpack(pack(p, { x: { rate: 44100, channels: [Float32Array.of(0.5, -0.5)] } }));
  assert.deepEqual(got.project, upgrade(p));
  assert.deepEqual([...got.audio.x.channels[0]], [0.5, -0.5]);
  assert.throws(() => unpack(new ArrayBuffer(40)));
  const bad = upgrade({ pads: [{ gain: 'x', pitch: 900 }], clips: [{ bars: 99, notes: [{ pad: 99, at: 0 }, null] }] });
  assert.equal(bad.pads.length, PADS); assert.equal(bad.pads[0].pitch, 24); assert.equal(bad.clips[0].notes.length, 0);
  assert.equal(packPads(bad, () => 1).length, PADS * PAD_FIELDS);
  assert.ok(packSeq({ ...bad, click: false }).every(Number.isFinite));
});
test('a groove goes from one project to another whole', () => {
  const p = newProject('jazz'), c = p.clips[0];
  N.split(c, c.notes.find(n => n.pad === 15 && n.at === 0), 3, 4);
  c.notes.push({ pad: 2, at: 30.5, note: 0, vel: 0.3, len: 24, chance: 0.5, orn: 1 }, { pad: 33, at: 48, note: 0, vel: 0.8, len: 24 }, { pad: 17, at: 0, note: 0, vel: 1, len: 24 });
  const g = tidyGroove(JSON.parse(JSON.stringify(grooveFrom(p, 'Mine', 'Jazz'))));
  assert.deepEqual(g.parts.map(q => q.kit), ['jazz', 'perc']);   // Keys & extras stays behind
  // Onto a project with another drum kit and no percussion: the drums keep the kit that is there, percussion brings its own.
  const q = newProject('analog'); q.kits.length = 2;
  const s = seats(q, g);
  assert.deepEqual(s, [{ at: 0, load: null }, { at: 2, load: 'perc' }]);
  q.clips[0].notes.push({ pad: 16, at: 0, note: 0, vel: 1, len: 24 });
  const out = layGroove({ ...q.clips[0], bars: 4 }, g, s.map(x => x.at));
  assert.equal(out.bars, 4);
  assert.equal(out.notes.filter(n => n.pad === 16).length, 1);
  assert.deepEqual(out.notes.find(n => n.pad === 2 && n.at === 30.5), { pad: 2, at: 30.5, note: 0, vel: 0.3, len: 24, chance: 0.5, orn: 1 });
  assert.equal(out.notes.filter(n => n.pad < 16).length, 2 * g.parts[0].notes.length);
  assert.equal(tidyGroove({ name: 'x', parts: [{ kit: 'gone', notes: [{}] }] }), null);
  assert.equal(seats({ ...q, kits: Array(6).fill({ id: 'extras' }) }, g)[0].at, -1);
});
const lane = (steps, over = {}, notes = []) => ({ bars: steps / 16, rate: '1/16', dir: 0, swing: null, notes: notes.map(n => ({ pad: 3, note: 0, vel: 1, len: 24, ...(typeof n === 'number' ? { at: n * 24 } : n) })), ...over });
const ats = l => L.playLane(l).notes.map(n => N.tidyTick(n.at)).sort((a, b) => a - b);
test('a lane plays its steps at its own speed, both ways, and there and back', () => {
  assert.deepEqual(ats(lane(5, {}, [0, 3, 7])), [0, 72]);                        // step 8 is past the end
  assert.deepEqual(ats(lane(4, { rate: '1/8' }, [1])), [48]);
  assert.deepEqual(ats(lane(4, { dir: 1 }, [0, 1])), [48, 72]);
  assert.deepEqual(ats(lane(4, { dir: 2 }, [0, 1])), [0, 24, 120]);              // 1 2 3 4 3 2
  assert.deepEqual(ats(lane(4, { dir: 3 }, [0, 1])), [48, 72, 96]);              // 4 3 2 1 2 3
  for (const dir of [0, 1, 2, 3]) for (const n of [1, 2, 5]) for (let k = 0; k < 12; k++) {
    const l = lane(n, { dir }, [L.stepAt(lane(n, { dir }), k)]), p = L.playLane(l);
    assert.ok(p.notes.some(x => Math.abs(x.at - (k * 24) % p.period) < 1e-6), dir + ' ' + n + ' ' + k);
  }
});
test('a tuplet in a lane played backwards runs from its last hit, evenly', () => {
  const l = lane(4, { dir: 1 });
  N.split(l, N.add(l, { pad: 3, at: 0 }), 3, 4);
  const p = L.playLane(l).notes.sort((a, b) => a.at - b.at);
  assert.deepEqual(p.map(n => n.t[2]), [2, 1, 0]);
  assert.deepEqual(p.map(n => Math.round(n.at)), [0, 32, 64]);
});
test('its own swing holds over an odd number of steps', () => {
  const p = L.playLane(lane(3, { swing: 0.5 }, [0, 1, 2]));
  assert.equal(p.period, 144); assert.equal(p.straight, true);
  assert.deepEqual(p.notes.map(n => N.tidyTick(n.at)), [0, 36, 48, 84, 96, 132]);
});
test('a pad gets steps of its own and gives them back unchanged', () => {
  const p = newProject('analog'), c = p.clips[0], before = JSON.stringify([...c.notes].sort((a, b) => a.pad - b.pad || a.at - b.at));
  N.split(c, c.notes.find(n => n.pad === 0), 3, 4);
  const was = c.notes.filter(n => n.pad === 0).length, l = L.makeLane(c, 0);
  assert.equal(l.notes.length, was); assert.ok(!c.notes.some(n => n.pad === 0));
  assert.equal(L.flat(c).notes.filter(n => n.pad === 0 && n.t).length, 3);
  const q = upgrade(JSON.parse(JSON.stringify(p)));
  assert.deepEqual(q.clips[0].lanes[0], l);
  l.bars = 5 / 16;
  const d = new Float64Array(packSeq(q)); assert.ok(d.every(Number.isFinite));
  removeKit(q, 0); assert.deepEqual(q.clips[0].lanes, {});
  l.bars = c.bars; L.dropLane(c, 0, 0);
  assert.equal(c.notes.filter(n => n.pad === 0).length, was); assert.ok(before);
});
test('a played hit finds its step in any lane', () => {
  for (const dir of [0, 1, 2, 3]) for (const swing of [null, 0, 0.4]) for (const rate of ['1/16', '1/8T', '1/4']) for (let k = 0; k < 14; k++) {
    const l = lane(5, { dir, swing, rate }, [L.stepAt(lane(5, { dir }), k)]), p = L.playLane(l), t = L.timeOf(l, k);
    assert.ok(p.notes.some(n => Math.abs(n.at - t) < 1e-6));
    const beat = p.straight ? Math.floor(k * 24 * L.RATES[rate] / 24 / p.period) * p.period / 96 + t / 96 : N.tickToBeat(k * L.RATES[rate], 0.3);
    if (!p.straight || t > 0) assert.equal(L.placeIn(l, beat, 0.3, true).k, k, [dir, swing, rate, k].join(' '));
  }
});
test('a mõdSämpler project opens as two kits with its patterns as clips', async () => {
  const S = await import('../../modsampler/project.js'), theirs = S.defaultProject();
  Object.assign(theirs.pads[20], { src: { user: 'u1' }, name: 'Mine', filter: 'bandpass', cutoff: 0.25, mono: true, gain: 1.25, attack: 0.25, mode: 'hold' });
  theirs.pads[1].filter = 'lowpass'; theirs.pads[1].cutoff = 0.5; theirs.pads[20].root = 48;
  theirs.patterns[2] = { bars: 4, notes: [{ pad: 20, step: 63, note: -5, vel: 0.5, len: 2 }] };
  const sound = { rate: 44100, channels: [Float32Array.of(0.1, -0.2, 0.3)] }, { project: p, audio, sampler } = unpack(S.pack(theirs, { u1: sound }), 'Tune');
  assert.ok(sampler && p.name === 'Tune' && p.kits.length === 2);
  assert.deepEqual([...audio.u1.channels[0]], [...sound.channels[0]]);
  // Every sound it came with is in this library too, and none of it asks to be bought.
  theirs.pads.forEach((q, i) => { assert.equal(p.pads[i].src?.lib, q.src?.lib); assert.equal(p.pads[i].pack, ''); assert.equal(p.pads[i].root, q.root); });
  for (const s of (await import('../../modsampler/library.js')).LIBRARY) assert.ok(byFile(s.file), s.file);
  assert.equal(p.clips[0].notes.length, theirs.patterns[0].notes.length);
  assert.deepEqual(p.clips[2], { bars: 4, notes: [{ pad: 20, at: 1512, note: -5, vel: 0.5, len: 48 }], lanes: {} });
  // What the player is told is what mõdSämpler's would have been.
  const d = packPads(p, () => 1), at = (i, k) => d[i * PAD_FIELDS + k], near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' ' + b);
  near(at(20, 7), 1.25); near(at(20, 9), 0.25); assert.equal(at(20, 11), 3); near(at(20, 12), 0.25); assert.equal(at(20, 14) + at(20, 15), 2);
  assert.equal(at(1, 11), 1); near(at(1, 12), 0.5); near(at(0, 7), theirs.pads[0].gain);
  assert.equal(p.mix.delayTime, '1/8.');
});
