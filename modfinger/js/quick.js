/* quick.js — every chart on one page, the doubtful ones first with the reason.
   Answers have the same shape as review.js, one record per packet. As a Claude artifact the
   page keeps them in the artifact's database; anywhere else they stay on the device. */
(function () {
  var MF = window.MF, S = MF.sheet, R = MF.review, esc = S.esc;
  var $ = function (id) { return document.getElementById(id); };
  var KIND = { choice: 'Your call', fixed: 'Just corrected', thin: 'Few sources' };
  var ORDER = ['choice', 'fixed', 'thin'];
  var packs = MF.PACKETS.map(function (p) {
    var items = R.items(p), kinds = p.sections.map(function (s) { return s.doubt; }).filter(Boolean);
    return { p: p, items: items, unsure: items.filter(function (i) { return i.unsure; }), rest: items.filter(function (i) { return !i.unsure; }), kind: kinds[0] };
  });
  var byId = {}, ans = {};
  packs.forEach(function (k) { byId[k.p.id] = k; ans[k.p.id] = blank(); });
  var doubtful = packs.filter(function (k) { return k.unsure.length; }).sort(function (a, b) { return ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind); });

  function blank() { return { marks: {}, notes: {}, asks: {} }; }
  function el(html) { var t = document.createElement('template'); t.innerHTML = html; return t.content.firstChild; }

  function card(k, i) {
    var id = 'q-' + k.p.id + '-' + i.key.replace(/[^A-Za-z0-9]/g, function (c) { return '_' + c.charCodeAt(0); });
    var multi = k.p.sections.length > 1, body = i.type === 'fact'
      ? '<div class="fact"><b>' + esc(i.fact.name) + '</b><p>Range ' + i.fact.full + '<br>Beginner range ' + i.fact.beginner + '</p></div>'
      : (multi ? '<p class="hint">' + esc(i.inst.name) + '</p>' : '') + S.cell(i.inst, i.row, { noOk: true, noSounds: true });
    // key codes are hard to read, so woodwind alternates get a picture too
    var pics = i.type === 'note' && i.unsure ? MF.fingerings(i.inst, i.row[0]).slice(1).filter(function (f) { return f.kind === 'keys'; }).map(function (f, n) {
      return '<figure>' + MF.charts.svg(i.inst, f) + '<figcaption>' + (n + 1) + '</figcaption></figure>';
    }).join('') : '';
    if (pics) body += '<div class="alt-pics">' + pics + '</div>';
    var alts = i.type === 'note' ? MF.fingerings(i.inst, i.row[0]).slice(1).map(function (f, n) {
      return '<button type="button" class="chip" data-chip="Show alternate ' + (n + 1) + ' first (' + esc(MF.charts.text(i.inst, f)) + ')">Alternate ' + (n + 1) + ' first</button>';
    }).join('') : '';
    return '<article class="card" data-p="' + k.p.id + '" data-key="' + esc(i.key) + '">' + body +
      '<div class="marks" role="group" aria-label="' + esc(i.label) + '"><button type="button" data-mark="ok">Right</button><button type="button" data-mark="fix">Needs a fix</button></div>' +
      '<div class="fix"><label for="' + id + '">What should it be?</label>' + (alts ? '<div class="chips">' + alts + '</div>' : '') +
      '<textarea id="' + id + '" data-note rows="2"></textarea></div></article>';
  }
  function asks(k) {
    return k.p.ask.map(function (q, n) {
      var id = 'q-ask-' + k.p.id + n;
      return '<div class="ask"><label for="' + id + '">' + esc(q) + '</label><textarea id="' + id + '" data-p="' + k.p.id + '" data-ask="' + n + '" rows="2"></textarea></div>';
    }).join('');
  }
  function cards(k, items) {
    return '<div class="cards">' + items.map(function (i) { return card(k, i); }).join('') + '</div><button type="button" class="rest" data-all></button>';
  }

  $('jump').innerHTML = doubtful.map(function (k) { return '<a href="#d-' + k.p.id + '" data-jump="' + k.p.id + '">' + esc(k.p.name) + '</a>'; }).join('');
  $('doubts').innerHTML = doubtful.map(function (k) {
    return '<section class="group" id="d-' + k.p.id + '"><h2>' + esc(k.p.name) + '<span class="tag">' + KIND[k.kind] + '</span></h2>' +
      '<p class="sub">' + k.p.sections.filter(function (s) { return s.why; }).map(function (s) { return esc(s.why); }).join(' ') + '</p>' + cards(k, k.unsure) + asks(k) + '</section>';
  }).join('');
  packs.forEach(function (k) {
    var d = el('<details><summary>' + esc(k.p.name) + '<span></span></summary><div class="in"></div></details>');
    k.rest.length && $('rest').appendChild(d);
    k.sum = d.querySelector('span');
    // hundreds of drawings: build an instrument's charts only when it is opened
    d.addEventListener('toggle', function () {
      var box = d.querySelector('.in');
      if (!d.open || box.firstChild) return;
      box.innerHTML = cards(k, k.rest) + (k.unsure.length ? '' : asks(k));
      paint(box); count();
    });
  });

  function paint(root) {
    root.querySelectorAll('.card').forEach(function (c) {
      var a = ans[c.dataset.p], m = a.marks[c.dataset.key], t = c.querySelector('textarea');
      c.classList.toggle('is-ok', m === 'ok'); c.classList.toggle('is-fix', m === 'fix');
      c.querySelectorAll('[data-mark]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.mark === m)); });
      if (t !== document.activeElement) t.value = a.notes[c.dataset.key] || '';
    });
    root.querySelectorAll('[data-ask]').forEach(function (t) {
      if (t !== document.activeElement) t.value = ans[t.dataset.p].asks[t.dataset.ask] || '';
    });
  }
  function open(box) {
    return Array.prototype.filter.call(box.querySelectorAll('.card'), function (c) { return !ans[c.dataset.p].marks[c.dataset.key]; });
  }
  var status = '';
  function count() {
    var done = 0, total = 0, fix = 0;
    doubtful.forEach(function (k) {
      var t = R.tally(k.unsure, ans[k.p.id]);
      done += t.total - t.open; total += t.total;
      $('jump').querySelector('[data-jump="' + k.p.id + '"]').classList.toggle('done', !t.open);
    });
    packs.forEach(function (k) {
      fix += R.tally(k.items, ans[k.p.id]).fix;
      var t = R.tally(k.rest, ans[k.p.id]);
      k.sum.textContent = t.total === 1 ? '1 thing' : (t.total - t.open ? t.total - t.open + ' of ' : '') + t.total + ' charts and ranges';
    });
    $('count').textContent = done + ' of ' + total + ' doubtful notes checked' + (fix ? ', ' + fix + ' to fix' : '') + (status ? '. ' + status : '');
    $('fill').style.width = 100 * done / total + '%';
    document.querySelectorAll('[data-all]').forEach(function (b) {
      var left = open(b.parentNode).length;
      b.hidden = !left; b.textContent = left === 1 ? 'This one is right' : 'All ' + left + ' are right';
    });
  }

  // ---- saving: one record per packet, one write at a time ---------------------------
  var LOCAL = 'modfinger.quick', db = null, ready = false, dirty = {}, busy = false;
  function changed(id) {
    dirty[id] = true;
    try { localStorage.setItem(LOCAL, JSON.stringify(ans)); } catch (e) { if (!db) status = 'Not saved on this device'; }
    count(); clearTimeout(changed.t); changed.t = setTimeout(flush, 500);
  }
  function flush() {
    if (!db || !ready || busy) return;
    var id = Object.keys(dirty)[0];
    if (!id) return;
    delete dirty[id]; busy = true;
    db.doc('answers/' + id).set(JSON.parse(JSON.stringify(ans[id]))).then(function () { status = 'Saved'; }, function () {
      dirty[id] = true; status = 'Not saved yet, will try again'; setTimeout(flush, 5000);
    }).then(function () { busy = false; count(); if (status === 'Saved') flush(); });
  }
  function merge(id, saved) {
    // anything tapped while loading wins over what was stored
    ['marks', 'notes', 'asks'].forEach(function (f) { ans[id][f] = Object.assign({}, saved[f], dirty[id] ? ans[id][f] : {}); });
  }
  function start() {
    var claude = window.claude;
    if (!claude || !claude.use) {
      try { var l = JSON.parse(localStorage.getItem(LOCAL)) || {}; packs.forEach(function (k) { if (l[k.p.id]) merge(k.p.id, l[k.p.id]); }); } catch (e) { /* private mode */ }
      paint(document); count(); return;
    }
    count();
    claude.use('db').then(function (d) {
      if (!d) { status = 'Answers are not being saved: use Copy answers when you finish'; count(); return; }
      db = d;
      return db.collection('answers').get().then(function (snap) {
        snap.docs.forEach(function (x) { if (ans[x.id]) merge(x.id, x.data()); });
        ready = true; status = ''; paint(document); count(); flush();
      });
    }).catch(function () { status = 'Could not load saved answers: use Copy answers when you finish'; count(); });
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest('button'), c = b && b.closest('.card');
    if (!b) return;
    if (b.hasAttribute('data-all')) {
      var ids = {};
      open(b.parentNode).forEach(function (x) { ans[x.dataset.p].marks[x.dataset.key] = 'ok'; ids[x.dataset.p] = 1; });
      paint(b.parentNode); Object.keys(ids).forEach(changed);
    } else if (c) {
      var a = ans[c.dataset.p], key = c.dataset.key;
      if (b.dataset.mark) { if (a.marks[key] === b.dataset.mark) delete a.marks[key]; else a.marks[key] = b.dataset.mark; }
      if (b.dataset.chip) a.notes[key] = b.dataset.chip;
      paint(c.parentNode); changed(c.dataset.p);
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target, c = t.closest('.card');
    if (t.dataset.ask) { ans[t.dataset.p].asks[t.dataset.ask] = t.value; changed(t.dataset.p); }
    else if (c) { ans[c.dataset.p].notes[c.dataset.key] = t.value; changed(c.dataset.p); }
  });

  $('copy').addEventListener('click', function () {
    var text = packs.filter(function (k) { var a = ans[k.p.id]; return Object.keys(a.marks).length || Object.keys(a.asks).length; })
      .map(function (k) { return R.message(k.p, Object.assign({ name: 'quick check' }, ans[k.p.id])); }).join('\n\n');
    $('out-text').value = text || 'Nothing checked yet.';
    $('out-note').textContent = 'Select the text to copy it.';
    $('out').showModal();
    if (text && navigator.clipboard) navigator.clipboard.writeText(text).then(function () { $('out-note').textContent = 'Copied. Paste it wherever you like.'; }, function () { /* the text is there to select */ });
  });
  $('out-close').addEventListener('click', function () { $('out').close(); });
  start();
})();
