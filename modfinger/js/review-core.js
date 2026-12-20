/* review-core.js — turns a reviewer's taps into the message they send. No DOM, so it can be tested.
   answers = { name, marks: {key: 'ok'|'fix'}, notes: {key: text}, asks: {index: text} }. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var S = MF.sheet;

  // Everything in a packet that gets a Right / Needs a fix answer, in page order.
  function items(packet) {
    var out = [];
    packet.sections.forEach(function (sec, si) {
      var inst = MF.byId(sec.inst);
      S.sectionRows(sec).forEach(function (row) {
        out.push({ key: sec.inst + ':' + MF.theory.name(row[0]), type: 'note', sec: si, inst: inst, row: row, unsure: S.isUnsure(sec, row), label: S.title(row),
          shown: MF.charts.text(inst, MF.fingerings(inst, row[0])[0]) });
      });
    });
    S.facts(packet).forEach(function (f) {
      out.push({ key: 'range:' + f.id, type: 'fact', fact: f, label: f.name + ' range', shown: f.full + ', beginner ' + f.beginner });
    });
    return out;
  }

  function tally(list, a) {
    var t = { ok: 0, fix: 0, open: 0, total: list.length };
    list.forEach(function (i) { t[a.marks[i.key] || 'open']++; });
    return t;
  }

  function message(packet, a) {
    var list = items(packet), t = tally(list, a), out = [];
    out.push('mõdFïnger review: ' + packet.name, 'From: ' + (a.name || '(no name given)'), '');
    out.push('Right: ' + t.ok + ' · Needs a fix: ' + t.fix + ' · Not checked: ' + t.open + ' (of ' + t.total + ')');
    var line = function (i) {
      var where = i.type === 'note' && packet.sections.length > 1 ? i.inst.name + ', ' : '';
      return '- ' + where + i.label + ' (we show: ' + i.shown + ')' + (a.notes[i.key] ? ': ' + a.notes[i.key].trim() : '');
    };
    var fixes = list.filter(function (i) { return a.marks[i.key] === 'fix'; });
    if (fixes.length) out.push('', 'NEEDS A FIX', fixes.map(line).join('\n'));
    var asks = packet.ask.map(function (q, n) { return a.asks[n] && a.asks[n].trim() ? 'Q: ' + q + '\nA: ' + a.asks[n].trim() : ''; }).filter(Boolean);
    if (asks.length) out.push('', 'ANSWERS', asks.join('\n'));
    var open = list.filter(function (i) { return !a.marks[i.key]; });
    if (open.length && open.length < list.length) out.push('', 'NOT CHECKED', open.map(function (i) { return (i.type === 'note' && packet.sections.length > 1 ? i.inst.name + ' ' : '') + i.label; }).join(', '));
    return out.join('\n');
  }

  MF.review = { items: items, tally: tally, message: message };
  if (typeof module !== 'undefined' && module.exports) module.exports = MF;
})(typeof window !== 'undefined' ? window : globalThis);
