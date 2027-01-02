// The scales mõdSïnth's Solo strip locks to, taken out of mõdRïff's index.html so the two always offer the same ones:
// the steps and name of every scale, the families the picker groups them in, the note names and the key colours.
// Run by build/sync-apps.sh modsinth: node make-scales.cjs <modriff/index.html> <modsinth/engine/scales.js>
const fs = require('fs'), vm = require('vm');
const [from, to] = process.argv.slice(2);
const page = fs.readFileSync(from, 'utf8');
function cut(start, end) {
  const a = page.indexOf(start), b = a < 0 ? -1 : page.indexOf(end, a);
  if (b < 0) throw new Error('not found in ' + from + ': ' + start);
  return page.slice(a, b + end.length) + '\n';
}
const code = cut('const NOTE_FLAT = ', '];') + cut('const NOTE_SHARP = ', '];') + cut('const MODES = {', '\n};') +
  cut('const SCALE_DEGREE_SEMIS = ', '\n})();') + cut('var KEY_PASTEL = ', '];') +
  'JSON.stringify({ NOTE_FLAT, NOTE_SHARP, MODES, MODE_FAMILIES, KEY_PASTEL })';
const T = JSON.parse(vm.runInNewContext(code));
const scales = {}, families = T.MODE_FAMILIES.map(f => ({ name: f.name, ids: f.ids }));
families.forEach(f => f.ids.forEach(id => {
  const m = T.MODES[id];
  if (!m || m.steps[0] !== 0) throw new Error('scale ' + id + ' has no steps from its root');
  scales[id] = { label: m.label, steps: m.steps };
}));
const j = JSON.stringify;
fs.writeFileSync(to, '/* Made from modriff/index.html by build/modsinth/make-scales.cjs. Do not edit. */\n' +
  'window.MS = window.MS || {};\nMS.SCALES = {\n' +
  '  flat: ' + j(T.NOTE_FLAT) + ',\n  sharp: ' + j(T.NOTE_SHARP) + ',\n' +
  // One name for a key in the picker, before its scale has a say in the spelling.
  '  keys: ' + j(['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B']) + ',\n' +
  '  pastel: ' + j(T.KEY_PASTEL) + ',\n  families: [\n    ' + families.map(j).join(',\n    ') + '\n  ],\n  scales: {\n    ' +
  Object.keys(scales).map(id => id + ': ' + j(scales[id])).join(',\n    ') + '\n  }\n};\n');
console.log(to + ': ' + Object.keys(scales).length + ' scales');
