// The panel under the roll for the chosen hits: split them (ratchets and tuplets), tune them, how often they play,
// flam and ruff, and the shape of a run's loudness. The roll stays in view and in use while it is open.
import { SPLITS, split, groupOf, remove } from './notes.js';

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const SHAPES = { Flat: () => 0.8, Rise: x => 0.35 + 0.65 * x, Fall: x => 1 - 0.65 * x, Accent: (x, i) => (i ? 0.55 : 1) };

export function makeHitPanel($, { roll, edit, clip, preview, playing, say, done }) {
  const el = $('hitPanel'), buttons = [];
  let saved = null, shape = 0;
  const hear = list => { if (list.length && !playing()) preview(list[0].pad, list[0].note, list[0].vel); };
  const change = (fn, tag) => { const list = roll.selection(); if (list.length) { edit(() => list.forEach(fn), tag && 'hit' + tag); hear(list); } };

  function splitAll(hits, sixteenths) {
    const made = [];
    let full = false;
    edit(c => {
      const list = roll.selection().sort((a, b) => a.at - b.at), over = new Set();
      for (const n of list) {
        if (over.has(n) || !c.notes.includes(n)) continue;   // its group, or a neighbour's split, has taken it already
        groupOf(c, n).forEach(x => over.add(x));
        const got = split(c, n, hits, sixteenths);
        if (got) made.push(...got); else { full = true; made.push(...groupOf(c, n)); }
      }
    });
    if (full) say('There is no room for that before the end of the clip.');
    roll.sel = new Set(made.filter(n => clip().notes.includes(n)));
    roll.show(made);
    hear(made);
    done();
  }
  for (const [hits, over] of SPLITS) {
    const b = document.createElement('button');
    b.textContent = over > 1 ? hits + ':' + over : hits > 1 ? '×' + hits : '1';
    b.title = hits === 1 ? 'One hit' : over > 1 ? hits + ' hits in the time of ' + over + ' sixteenths' : hits + ' hits inside one sixteenth';
    b.setAttribute('aria-label', b.title);
    b.onclick = () => splitAll(hits, over);
    b.split = [hits, over];
    buttons.push(b);
    $('splits').append(b);
  }
  const step = (id, fn) => { $(id).onclick = () => change(fn, id); };
  step('hitDown', n => { n.note = clamp(n.note - 1, -24, 47); });
  step('hitUp', n => { n.note = clamp(n.note + 1, -24, 47); });
  const chance = d => n => { const v = clamp(Math.round(((n.chance ?? 1) + d) * 10) / 10, 0.1, 1); if (v < 1) n.chance = v; else delete n.chance; };
  step('rarer', chance(-0.1));
  step('oftener', chance(0.1));
  const ornament = k => () => { const on = roll.selection().every(n => n.orn === k); change(n => { if (on) delete n.orn; else n.orn = k; }); };
  $('flamBtn').onclick = ornament(1);
  $('ruffBtn').onclick = ornament(2);
  $('shapeBtn').onclick = () => {
    const list = roll.selection().sort((a, b) => a.at - b.at), names = Object.keys(SHAPES);
    if (list.length < 2) return say('Shape is for a run: split the hit, or select a few.');
    shape = (shape + 1) % names.length;
    edit(() => list.forEach((n, i) => { n.vel = SHAPES[names[shape]](i / (list.length - 1), i); }), 'shape');
    $('shapeBtn').textContent = names[shape];
  };
  $('hitDel').onclick = () => { const list = roll.selection(); if (list.length) edit(c => remove(c, list)); };
  $('hitDone').onclick = () => panel.close();

  const panel = {
    get isOpen() { return !el.hidden; },
    open(n) {
      if (n && !roll.sel.has(n)) roll.sel = new Set([n]);
      if (el.hidden) { saved = { span: roll.span, x0: roll.x0 }; el.hidden = false; el.parentElement.classList.add('editing'); }
      if (!roll.sel.size) say('Tap a hit to split or shape it.');
      done();
    },
    close() {
      if (el.hidden) return;
      el.hidden = true;
      el.parentElement.classList.remove('editing');
      Object.assign(roll, saved);
      roll.sel.clear();
      done();
    },
    paint() {
      if (el.hidden) return;
      const list = roll.selection(), n = list[0], all = fn => list.length > 0 && list.every(fn);
      for (const b of el.querySelectorAll('button')) if (b.id !== 'hitDone') b.disabled = !n;
      for (const b of buttons) b.setAttribute('aria-pressed', all(x => (x.t ? x.t[0] === b.split[0] && x.t[1] === b.split[1] : b.split[0] === 1)));
      const same = fn => (n && list.every(x => fn(x) === fn(n)) ? fn(n) : n ? 'Mixed' : '–');
      $('hitPitch').textContent = same(x => (x.note > 0 ? '+' : '') + x.note);
      $('hitChance').textContent = same(x => Math.round((x.chance ?? 1) * 100) + '%');
      $('flamBtn').setAttribute('aria-pressed', all(x => x.orn === 1));
      $('ruffBtn').setAttribute('aria-pressed', all(x => x.orn === 2));
    },
  };
  return panel;
}
