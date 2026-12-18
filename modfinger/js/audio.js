/* audio.js — a plain sine or square tone for the concert pitch, made in the browser
   (works offline). The AudioContext starts on the first tap, which iPhone requires. */
(function (root) {
  var MF = root.MF || (root.MF = {});
  var ctx = null;
  function context() {
    if (!ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  function play(midi, wave) {
    var c = context();
    if (!c) return;
    var t = c.currentTime + 0.01;
    var osc = c.createOscillator(), g = c.createGain();
    osc.type = wave === 'square' ? 'square' : 'sine';
    osc.frequency.value = 440 * Math.pow(2, (midi - 69) / 12);
    var peak = wave === 'square' ? 0.08 : 0.25;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.02);
    g.gain.setValueAtTime(peak, t + 0.75);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 1.0);
    osc.connect(g); g.connect(c.destination);
    osc.start(t); osc.stop(t + 1.05);
  }
  MF.audio = { play: play, unlock: context };
})(typeof window !== 'undefined' ? window : globalThis);
