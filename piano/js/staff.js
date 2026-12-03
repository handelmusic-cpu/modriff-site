/* mõdKeys sheet music: draws a few bars at a time with VexFlow (mõdScore's copy,
   ../score/lib/vexflow.js), treble for the right hand, bass for the left, both
   joined by a brace. Notes can be marked (now, done, on, early, late, miss) by
   their place in the song: hand + index. */
(function (root) {
  function vfKey(name) {   // "F#4" -> "f#/4"
    var m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
    return m[1].toLowerCase() + (m[2] || "") + "/" + m[3];
  }

  function Staff(el) { this.el = el; this.song = null; this.hands = ["rh"]; this.page = -1; this.els = {}; this.marks = {}; }

  Staff.prototype.set = function (song, hands) {
    this.song = song; this.hands = hands; this.page = -1; this.marks = {};
    this.bars = {}; var self = this;
    hands.forEach(function (h) { self.bars[h] = MK.bars(song, h); });
    this.nBars = this.bars[hands[0]].length;
    this.perPage = this.el.clientWidth < 560 ? 2 : 4;
    this.pages = Math.ceil(this.nBars / this.perPage);
    this.show(0);
  };

  Staff.prototype.pageOf = function (hand, i) {
    var bars = this.bars[hand]; if (!bars) return 0;
    for (var b = 0; b < bars.length; b++) for (var k = 0; k < bars[b].notes.length; k++) if (bars[b].notes[k].i === i) return Math.floor(b / this.perPage);
    return 0;
  };

  Staff.prototype.show = function (page) {
    if (page === this.page) return;
    this.page = page; this.els = {};
    var VF = Vex.Flow, el = this.el, self = this, song = this.song;
    el.innerHTML = "";
    var both = this.hands.length > 1;
    var scale = el.clientWidth >= 700 ? 1.35 : el.clientWidth >= 480 ? 1.15 : 0.95;
    var W = el.clientWidth / scale, rowH = 100, top = 10;
    var H = (both ? rowH * 2 + 10 : rowH) + top + 10;
    var renderer = new VF.Renderer(el, VF.Renderer.Backends.SVG);
    renderer.resize(el.clientWidth, H * scale);
    var ctx = renderer.getContext(); ctx.scale(scale, scale);

    var first = page * this.perPage, last = Math.min(this.nBars, first + this.perPage);
    var lead = 70, x = 8, avail = W - x - 8;
    var barW = (avail - lead) / this.perPage;
    var staves = {};
    for (var b = first; b < last; b++) {
      var bx = b === first ? x : x + lead + (b - first) * barW, bw = b === first ? lead + barW : barW;
      this.hands.forEach(function (h, row) {
        var st = new VF.Stave(bx, top + row * (rowH + 10), bw);
        if (b === first) { st.addClef(h === "lh" ? "bass" : "treble"); if (page === 0) st.addTimeSignature(song.time[0] + "/" + song.time[1]); }
        if (b === self.nBars - 1) st.setEndBarType(VF.Barline.type.END);
        st.setContext(ctx).draw();
        (staves[h] = staves[h] || []).push(st);
      });
      if (both) {
        var a = staves.rh[staves.rh.length - 1], z = staves.lh[staves.lh.length - 1];
        if (b === first) new VF.StaveConnector(a, z).setType("brace").setContext(ctx).draw();
        new VF.StaveConnector(a, z).setType("singleLeft").setContext(ctx).draw();
        if (b === last - 1) new VF.StaveConnector(a, z).setType(b === self.nBars - 1 ? "boldDoubleRight" : "singleRight").setContext(ctx).draw();
      }
      // notes, both hands formatted together so their beats line up
      var voices = [], perHand = {};
      this.hands.forEach(function (h) {
        var clef = h === "lh" ? "bass" : "treble", bar = self.bars[h][b];
        var notes = bar.notes.map(function (n) {
          var code = MK.durCode(n.beats);
          var dots = code.indexOf("d") > 0 ? 1 : 0, base = code.replace("d", "");
          var sn = new VF.StaveNote({ clef: clef, keys: n.rest ? [clef === "bass" ? "d/3" : "b/4"] : n.names.map(vfKey), duration: base + (dots ? "d" : "") + (n.rest ? "r" : "") });
          n.names.forEach(function (nm, ki) { var acc = /^[A-G](#|b)/.exec(nm); if (acc) sn.addModifier(new VF.Accidental(acc[1]), ki); });
          if (dots) VF.Dot.buildAndAttach([sn], { all: true });
          sn._mk = { hand: h, i: n.i, rest: n.rest };
          return sn;
        });
        var v = new VF.Voice({ num_beats: song.time[0], beat_value: song.time[1] }).setMode(VF.Voice.Mode.SOFT);
        v.addTickables(notes); voices.push(v); perHand[h] = { v: v, notes: notes };
      });
      var st0 = staves[this.hands[0]][staves[this.hands[0]].length - 1];
      var fw = Math.max(40, st0.getNoteEndX() - st0.getNoteStartX() - 12);
      var fmt = new VF.Formatter(); voices.forEach(function (v) { fmt.joinVoices([v]); }); fmt.format(voices, fw);
      this.hands.forEach(function (h) {
        var st = staves[h][staves[h].length - 1], beams = VF.Beam.generateBeams(perHand[h].notes.filter(function (n) { return !n._mk.rest; }));
        perHand[h].v.draw(ctx, st);
        beams.forEach(function (bm) { bm.setContext(ctx).draw(); });
        perHand[h].notes.forEach(function (sn) { var g = sn.getSVGElement && sn.getSVGElement(); if (g) self.els[sn._mk.hand + ":" + sn._mk.i] = g; });
      });
    }
    // put back marks for notes on this page
    for (var k in this.marks) if (this.els[k]) this.els[k].setAttribute("class", (this.els[k].getAttribute("class") || "") + " " + this.marks[k]);
  };

  // mark a note; cls "" clears it
  Staff.prototype.mark = function (hand, i, cls) {
    var k = hand + ":" + i; this.marks[k] = cls;
    var g = this.els[k]; if (!g) return;
    var base = (g.getAttribute("class") || "").replace(/\s*\bmk-\w+/g, "");
    g.setAttribute("class", base + (cls ? " " + cls : ""));
  };
  Staff.prototype.markMoment = function (mom, cls) { var self = this; mom.refs.forEach(function (r) { self.mark(r.hand, r.i, cls); }); };
  Staff.prototype.follow = function (mom) { var r = mom.refs[0]; this.show(this.pageOf(r.hand, r.i)); };
  Staff.prototype.wobble = function (mom) {
    var self = this;
    mom.refs.forEach(function (r) { var g = self.els[r.hand + ":" + r.i]; if (!g) return; g.classList.remove("mk-wobble"); void g.getBBox(); g.classList.add("mk-wobble");
      setTimeout(function () { g.classList.remove("mk-wobble"); }, 420); });
  };
  Staff.prototype.reset = function () { this.marks = {}; var p = this.page; this.page = -1; this.show(Math.max(0, p)); };
  root.MKStaff = Staff;
})(this);
