// Every kit, in the packs they are sold in. A pack is one App Store product (Handel.modKit.<id>, listed in the
// app's AppDelegate.swift); `free` comes with the app. Prices are read from the store, never written here.
import { KITS as FIRST, BANK_B, byFile } from './library.js';

// ── mõdRïff's code-made machines, on the same pads as every other drum kit (library.js ROLES) ──
// `has` names the drum on each pad. A machine with fewer than sixteen drums fills the rest from its own: a second
// snare is the snare tuned up, a crash the open hat tuned down.
const FROM = [[0, {}], [0, { pitch: -5 }], [2, {}], [2, { pitch: 5, decay: 0.5 }], [2, { pitch: 9, decay: 0.3 }], [2, { pitch: 4, decay: 0.6 }],
  [6, {}], [7, {}], [8, {}], [8, { pitch: 3 }], [8, { pitch: 7 }], [7, { pitch: -6 }], [8, { pitch: 12, decay: 0.5 }], [6, { pitch: 7, decay: 0.5, choke: 0, gain: 0.5 }], [8, { pitch: 14, decay: 0.4 }], [0, { pitch: 9, decay: 0.5 }]];
function machine(dir, has) {
  const file = i => 'machines/' + dir + '/' + (Array.isArray(has[i]) ? has[i][0] : has[i]) + '.mp3';
  return FROM.map(([from, x], i) => (has[i] ? [file(i), Array.isArray(has[i]) ? has[i][1] : {}] : [file(from), x]));
}

const MACHINES = [
  { id: 'riff', name: 'mõdRïff', bpm: 96, swing: 0.1,
    pads: machine('modkit', { 0: 'kick', 2: 'snare', 3: 'clap', 6: 'cl-hat', 7: 'op-hat', 8: 'lo-tom', 10: 'hi-tom', 11: 'crash' }),
    beat: { 0: 'x-----x-x-----x-x-----x-x-------', 2: '----x-------x-------x-------x---', 6: 'x-o-x-o-x-o-x-o-x-o-x-o-x-o-x---', 7: '------------------------------x-', 10: '-----------------------------o--' } },
  { id: 'analog1', name: 'Analog 1', bpm: 72, swing: 0,
    pads: machine('analog-1', { 0: 'kick', 2: 'snare', 3: 'clap', 6: 'cl-hat', 7: 'op-hat', 8: 'lo-tom', 10: 'hi-tom', 12: ['cowbell', { gain: 0.6 }] }),
    beat: { 0: 'x------x--x-----x-x-------x-----', 3: '--------x---------------x-------', 6: 'xxxxxxxxx-x-xxxxxxxxxxxxxxx-x-x-', 7: '-----------------------------x--', 12: '---o--o-------------------------' } },
  { id: 'analog2', name: 'Analog 2', bpm: 126, swing: 0,
    pads: machine('analog-2', { 0: 'kick', 2: 'snare', 3: 'clap', 4: 'rimshot', 6: 'cl-hat', 7: 'op-hat', 8: 'lo-tom', 10: 'hi-tom' }),
    beat: { 0: 'x---x---x---x---x---x---x---x---', 3: '----x-------x-------x-------x---', 7: '--x---x---x---x---x---x---x---x-', 6: 'x--ox--ox--ox--ox--ox--ox--ox-oo', 4: '---o--o----o--o----o--o----o--o-' } },
  { id: 'analog3', name: 'Analog 3', bpm: 132, swing: 0,
    pads: machine('analog-3', { 0: 'kick', 2: 'snare', 6: 'cl-hat', 7: 'op-hat', 8: 'tom-1', 10: 'tom-2', 11: 'cymbal' }),
    beat: { 0: 'x-----x-x---x---x-----x-x--x----', 2: '----x-------x-------x-------x-x-', 6: 'x-x-xxx-x-x-x-xxx-x-xxx-x-x-----', 7: '----------------------------x---', 8: '--------------x---------------x-' } },
  { id: 'analog4', name: 'Analog 4', bpm: 98, swing: 0,
    pads: machine('analog-4', { 0: 'kick', 2: 'snare', 4: 'rimshot', 6: 'cl-hat', 7: 'op-hat', 8: 'lo-bongo', 10: 'hi-bongo', 13: ['guiro', { gain: 0.6 }] }),
    beat: { 0: 'x-----x---x-----x-----x---x-----', 4: 'x--x--x---x--x--x--x--x---x--x--', 6: 'x-x-x-x-x-x-x-x-x-x-x-x-x-x-x-x-', 13: '--------x---o-----------x---o---', 10: '--o---------oo----o---------oo--', 8: '------o---------------o-------x-' } },
  { id: 'digital1', name: 'Digital 1', bpm: 112, swing: 0.08,
    pads: machine('digital-1', { 0: 'kick', 2: 'snare', 6: 'cl-hat', 7: 'op-hat', 8: ['conga', { pitch: -9 }], 12: 'perc', 14: 'conga' }),
    beat: { 0: 'x--x----x-x-----x--x----x-x---x-', 2: '----x-------x-------x-------x---', 6: 'x-xxx-x-x-xxx-x-x-xxx-x-x-xxx-xx', 14: '------o--o----oo------o--o----oo', 12: '--------------------------x-----' } },
  { id: 'idm', name: 'IDM', bpm: 150, swing: 0,
    pads: machine('idm', { 0: 'kick', 2: 'snare', 6: 'hh', 7: ['hh', { pitch: -5 }], 8: ['kick', { pitch: 5 }], 12: 'glitch', 14: 'metal', 15: 'zapp' }),
    beat: { 0: 'x--x------x-----x-----x--x------', 2: '----x--o----x-------x----o-ox-oo', 6: 'x-xxx-x-xx-x-xxxx-x-xxxx-x-xx-x-', 12: '--o------o---o----o---------o---', 14: '-------------------------------x', 15: '----------------------x---------' } },
  { id: 'acoustic', name: 'Acoustic', bpm: 100, swing: 0,
    pads: machine('acoustic', { 0: 'kick', 2: 'snare', 6: 'cl-hat', 7: 'op-hat', 8: 'lo-tom', 10: 'hi-tom', 11: 'crash', 15: 'ride' }),
    beat: { 0: 'x-------x-x-----x-------x-x-----', 2: '----x-------x--.----x-------x-xx', 6: 'x-o-x-o-x-o-x-o-x-o-x-o-x-o-----', 8: '-------------------------------x', 11: 'x-------------------------------' } },
  { id: 'jazz', name: 'Jazz', bpm: 140, swing: 0.33,
    pads: machine('jazz', { 0: 'kick', 2: 'snare', 3: 'brush', 4: 'rim', 5: 'swirl', 6: 'cl-hat', 7: 'op-hat', 8: ['tom', { pitch: -4 }], 9: 'tom', 10: ['tom', { pitch: 5 }], 11: ['ride', { pitch: -5 }], 12: 'foot', 15: 'ride', 14: 'bell' }),
    beat: { 15: 'x---x--ox---x--ox---x--ox---x--o', 12: '----x-------x-------x-------x---', 0: 'o-------.-------o---------.-----', 2: '-------.------o----.-------.--o-' } },
  { id: 'brush', name: 'Brush', bpm: 84, swing: 0.3,
    pads: machine('brush', { 0: 'kick', 2: 'snare', 6: 'cl-hat', 7: 'op-hat', 8: ['tom', { pitch: -4 }], 9: 'tom', 10: ['tom', { pitch: 5 }], 11: ['ride', { pitch: -5 }], 15: 'ride' }),
    beat: { 0: 'x-------o-o-----x-------o-------', 2: '.-..x-..-...x-...-..x-..-...x-o-', 15: 'x---o--ox---o--ox---o--ox---o---', 6: '----o-------o-------o-------o---' } },
];

// ── Percussion, made for the Aux bank ──
// `drums` is [file, name] from pad 1 up. What is left of the sixteen is the same drums again, tuned up and then
// down. A shaker as loud as a drum buries it, so the light ones start lower.
const LIGHT = { Shakers: 0.55, Bells: 0.6 };
function percussion({ drums, ...kit }) {
  const pads = Array.from({ length: 16 }, (_, i) => {
    const [file, name] = drums[i % drums.length], round = Math.floor(i / drums.length);
    const pitch = [0, 4, -4, 7][round], c = { Shakers: 2, Bells: 6, Extras: 5 }[byFile(file).cat] ?? [4, 3, 0, 1][i % drums.length % 4];
    return [file + '', { name: name + ['', ' up', ' down', ' high'][round], c, pitch, gain: LIGHT[byFile(file).cat] || 0.8, choke: 0 }];
  });
  return { ...kit, aux: true, pads };
}
const at = (dir, list) => list.split(', ').map(s => { const [f, name] = s.split('='); return [(f.includes('/') ? f : dir + '/' + f) + '.mp3', name]; });

// The parts are the ones mõdRïff's percussion layer plays. `per` is steps to a bar: 12 for the grooves in twelve.
const PERCUSSION = [
  { id: 'perc', name: 'Perc', bpm: 104, swing: 0.1, drums: at('machines/perc', 'machines/perc/shaker=Shaker, machines/perc/tamb=Tambourine, machines/perc/lo-conga=Low conga, machines/perc/hi-conga=High conga, machines/perc/clave=Clave, machines/perc/cowbell=Cowbell, machines/perc/woodblk=Wood block, machines/perc/triangle=Triangle'),
    beat: { 0: 'x.o.x.o.x.o.x.o.', 1: '----x-------x---', 3: '--o---o---o---oo', 2: '------------x---' } },
  { id: 'handdrums', name: 'Hand Drums', bpm: 96, swing: 0.1, drums: at('hand', 'kick2a=Cajon low, snare2a=Cajon slap, doum1a=Doum, tek1a=Tek, frame1a=Frame drum, clap0a=Clap, tamb0a=Tambourine, shaker0a=Shaker, wood0a=Wood block'),
    beat: { 0: 'x-----x---x-----', 1: '----x-------x---', 3: '--.----o-.----oo', 7: 'x.o.x.o.x.o.x.o.' } },

  { id: 'latin', name: 'Latin', bpm: 110, swing: 0, drums: at('latin', 'tumba1a=Low conga, conga1a=High conga, quinto1a=Quinto, bongolo0a=Low bongo, bongohi0a=High bongo, cowbell0a=Cowbell, clave0a=Clave, guiro0a=Guiro, agogohi0a=High agogo, agogolo1a=Low agogo, shaker0a=Shaker, cabasa0a=Cabasa'),
    beat: { 6: 'x--x--x---x---x-', 10: 'x.o.x.o.x.o.x.o.', 1: '----x-------x-x-', 0: '--------------x-', 4: 'x-ooo-o-x-ooo-o-' } },
  { id: 'salsa', name: 'Salsa', bpm: 96, swing: 0, drums: at('salsa', 'tumba0a=Tumba, conga0a=Conga, congaslap0a=Conga slap, quinto0a=Quinto, quintoslap0a=Quinto slap, tumbaslap0a=Tumba slap, timblo0a=Low timbale, timbhi0a=High timbale, timbrim0a=Timbale rim, mambo1a=Mambo bell, chacha0a=Cha-cha bell, block0a=Block'),
    beat: { 11: 'x--x--x---x-x---', 2: '----x-----------', 1: '------------x-x-', 9: 'x---x---x---x---', 0: '-------------oo-' } },
  { id: 'samba', name: 'Samba', bpm: 104, swing: 0.08, drums: at('samba', 'bass2a=Surdo, snare2a=Caixa, rimtom1a=Rim tom, agogohi1a=High agogo, agogolo1a=Low agogo, tamb1a=Tambourine, shaker0a=Shaker, whistle0a=Whistle, whistlelong0a=Long whistle'),
    beat: { 0: '----x-------x--x', 1: 'x-oox-oox-oox-oo', 3: 'x-x---x-x-x-----', 4: '----x-------x---', 6: 'xo.oxo.oxo.oxo.o' } },
  { id: 'maracatu', name: 'Maracatu', bpm: 92, swing: 0.08, drums: at('maracatu', 'alfaia1a=Alfaia, alfaiarim0a=Alfaia rim, caixa1a=Caixa, caixarim1a=Caixa rim, gongue0a=Gonguê, shekere0a=Shekere'),
    beat: { 0: '----x-------x--x', 2: 'x-oox-oox-oox-oo', 4: 'x-x---x-x-x-----', 5: 'x-o-x-o-x-o-x-o-' } },

  { id: 'africa', name: 'West Africa', bpm: 108, swing: 0, drums: at('africa', 'loglo2a=Low log drum, loghi2a=High log drum, dbell1a=Double bell, bell1a=Iron bell, agogo1a=Agogo, shaker0a=Big shaker, clap3a=Clap, balalo2a=Low balafon, balahi2a=High balafon'),
    beat: { 3: 'x-x-xx-x-xx-x-x-', 0: 'x-----x---x-----', 1: '---x-----x---x--', 5: 'x-o-x-o-x-o-x-o-' } },
  { id: 'djembe', name: 'Djembe', bpm: 118, swing: 0.05, drums: at('djembe', 'bass0a=Bass, tone0a=Tone, slap0a=Slap, mute0a=Muted, flam0a=Flam, roll0a=Roll'),
    beat: { 0: 'x-------x-------', 1: '--xx------xx----', 2: '------x-------x-' } },
  { id: 'bata', name: 'Batá', bpm: 104, swing: 0, per: 12, drums: at('bata', 'iyaopen0a=Iyá, iyaslap0a=Iyá slap, itoopen0a=Itótele, itoslap0a=Itótele slap, okoopen0a=Okónkolo, okoslap0a=Okónkolo slap'),
    beat: { 0: 'x-----x-----', 1: '---x-----x--', 2: '-x-----x----', 3: '----x-----x-', 5: 'x--x--x--x--', 4: '--x--x--x--x' } },

  { id: 'tabla', name: 'Tabla', bpm: 92, swing: 0, drums: at('tabla', 'na1a=Na, tin1a=Tin, tun0a=Tun, te1a=Te, re0a=Re, ke0a=Ke, ge1a=Ge, geopen0a=Ge open'),
    beat: { 0: 'x--xx--xx--xx--x', 1: '-xx--xx--xx--xx-', 6: 'xxxxxxxxx----xxx' } },
  { id: 'mideast', name: 'Middle East', bpm: 100, swing: 0, drums: at('mideast', 'doum1a=Doum, tek1a=Tek, ka1a=Ka, tek21a=Tek 2, framelo1a=Low frame, framemute1a=Muted frame, framehi1a=High frame, riq1a=Riq, zills0a=Zills, shaker0a=Shaker'),
    beat: { 0: 'x-------x-------', 1: '--x---x-----x---', 2: '-------o------o-', 7: 'x-o-x-o-x-o-x-o-' } },
  { id: 'clay', name: 'Clay', bpm: 90, swing: 0.1, drums: at('clay', 'udubass0a=Udu bass, udumid0a=Udu, udutap1a=Udu tap, mideast/doum1a=Doum, mideast/tek1a=Tek, mideast/ka1a=Ka'),
    beat: { 0: 'x-------x-------', 3: 'x-------x-------', 4: '--x---x-----x---', 5: '-------o------o-', 2: '---o--o--o-o---o' } },

  { id: 'orch', name: 'Orchestral', bpm: 84, swing: 0, drums: at('orch', 'kick3a=Bass drum, snare3a=Field snare, timplo2a=Low timpani, timphi2a=High timpani, crash2a=Clash cymbals, gong2a=Gong, triangle2a=Triangle'),
    beat: { 0: 'x-------x-----x-', 1: '--o-x-oo--o-x-oo', 2: 'x-----------x---', 3: '--------------xx', 6: '----o-------o---' } },
  { id: 'medieval', name: 'Medieval', bpm: 100, swing: 0, per: 12, drums: at('medieval', 'drum1a=Tabor, drumopen0a=Tabor open, hand0a=Hand drum, handslap0a=Hand slap, tambbass0a=Skin, tamb1a=Tambourine, clappers1a=Clappers, seeds0a=Seeds, seedpod0a=Seed pod, shaker1a=Shaker, rattle1a=Rattle'),
    beat: { 0: 'x-----x-----', 2: '---x-----x-x', 5: 'x-o-x-x-o-x-', 6: '------x-----' } },
  { id: 'bellsfx', name: 'Bells & FX', bpm: 100, swing: 0, drums: at('bellsfx', 'sleigh2a=Sleigh bells, marktree0a=Mark tree, belltree0a=Bell tree, nepal0a=Nepal bell, zills0a=Zills, vibraslap0a=Vibraslap, ratchet0a=Ratchet, slapstick1a=Slapstick, anvil0a=Anvil, brake2a=Brake drum, ocean0a=Ocean drum'),
    beat: { 0: 'x-o-x-o-x-o-x-o-', 9: '------x-------x-', 8: '----x-------x---', 4: '--o-------o-----' } },
  { id: 'garage', name: 'Garage', bpm: 130, swing: 0.3, drums: at('garage', 'perc1=Hit 1, perc2=Hit 2, perc3=Hit 3, perc4=Hit 4, perc5=Hit 5, perc6=Hit 6, perc7=Hit 7, perc8=Hit 8'),
    beat: { 0: '--x----x--x-----', 2: '------x------x--', 5: '---o-------o--o-', 7: '-------------x--' } },
].map(percussion);

const every = new Map([...FIRST, ...MACHINES, ...PERCUSSION].map(k => [k.id, k]));
export const PACKS = [
  { id: 'free', name: 'With the app', kits: ['analog', 'hiphop', 'studio', 'riff', 'hands', 'perc', 'handdrums'] },
  { id: 'machines', name: 'Drum Machines', kits: ['analog1', 'analog2', 'analog3', 'analog4', 'digital1', 'idm'] },
  { id: 'band', name: 'Live Drums', kits: ['rock', 'acoustic', 'jazz', 'brush'] },
  { id: 'street', name: 'Street', kits: ['dust', 'mouth', 'broken', 'garage'] },
  { id: 'latin', name: 'Latin & Brazil', kits: ['latin', 'salsa', 'samba', 'maracatu'] },
  { id: 'africa', name: 'West Africa', kits: ['africa', 'djembe', 'bata'] },
  { id: 'east', name: 'Tabla & Darbuka', kits: ['tabla', 'mideast', 'clay'] },
  { id: 'screen', name: 'Film', kits: ['orch', 'medieval', 'bellsfx'] },
];
export const KITS = PACKS.flatMap(p => p.kits.map(id => ({ ...every.get(id), pack: p.id })));
export const kitById = id => KITS.find(k => k.id === id);
export const packById = id => PACKS.find(p => p.id === id);
export const fileOf = e => (Array.isArray(e) ? e[0] : e);

// A sound belongs to the pack whose kit brings it, unless something free uses it as well.
const owner = new Map();
for (const e of BANK_B) owner.set(fileOf(e), 'free');
for (const k of KITS) for (const e of k.pads) if (!owner.has(fileOf(e))) owner.set(fileOf(e), k.pack);
// Single sounds outside any kit that belong with a pack's.
for (const [id, files] of [['east', 'tabla/ge0a tabla/na0a tabla/te0a tabla/tin0a clay/udutap0a'], ['latin', 'latin/conga0a'], ['screen', 'bellsfx/sleigh0a']]) for (const f of files.split(' ')) owner.set(f + '.mp3', id);
export const packOf = file => owner.get(file) || 'free';
