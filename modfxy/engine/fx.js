/* mõdRïff's own effects for mõdFXY. Generated: do not edit.
   Copied from modriff/index.html (1f9e7e8) by build/sync-apps.sh modfxy; the wrapper is
   build/modfxy/make-engine.py. Everything between the two rules is mõdRïff's code, unchanged. */
window.ModFxyEngine = function (ctx, input, output) {
'use strict';
// ── What mõdRïff's code expects around it: one channel, a store, no native engine or mixer. ──
const FX_CHANNELS = ['main'], fxChains = {}, MODNAT = { attached: {} };
const store = { 'transport.bpm': 120, 'fx.modfx': null };
function _wp(name){ return store[name]; }
function masterDest(){ return output; }
function _mixPanOf(){ return 0; }
function _mixEqOf(){ return null; }
function _eqNat(){ return {}; }
function _webMixEq(){}
function _modNativeMfxSync(){}
function _fxEngFilterApplies(){ return true; }
function getCtx(){ return ctx; }
let _fxReleasing = false;
// ─────────────────────────────────────────────────────────────────────────────
// ═══ parameters ═══
const FX_PARAMS = {
  cutoff:  { label:'Cutoff',      short:'CUT', unit:'hz',  base:1,   fmt:v=>_fxHzFmt(_fxFiltHz(v)) },
  hpf:     { label:'High-pass',   short:'HPF', unit:'hz',  base:0,   fmt:v=>v<=0.001?'off':_fxHzFmt(_fxHpHz(v)) },
  reso:    { label:'Resonance',   short:'RES', unit:'q',   base:0,   fmt:v=>v<=0.001?'off':(1+v*22).toFixed(1)+' Q' },
  drive:   { label:'Drive',       short:'DRV', unit:'pct', base:null, send:'drv', fmt:v=>v<=0.001?'off':Math.round(v*100)+'%' },
  // `delay` is the send amount and stays reachable from the Sends rows below
  // the pad; it is deliberately not offered as a pad axis (see FX_AXIS_KEYS).
  delay:   { label:'Delay mix',   short:'MIX', unit:'pct', base:null, send:'dly', fmt:v=>v<=0.001?'off':Math.round(v*100)+'%' },
  dtime:   { label:'Delay time',  short:'TIME',unit:'div', base:0.5, fmt:v=>_fxDivLabel(v) },
  feedback:{ label:'Feedback',    short:'FB',  unit:'pct', base:0.35, fmt:v=>Math.round(v*88)+'%' },
  reverb:  { label:'Reverb',      short:'REV', unit:'pct', base:null, send:'rev', fmt:v=>v<=0.001?'off':Math.round(v*100)+'%' },
  crush:   { label:'Crush',       short:'CRU', unit:'bit', base:0,   fmt:v=>v<=0.001?'off':(16-Math.round(v*13))+' bit' },
  // The ladder's own cutoff and resonance, separate from `cutoff`/`reso`
  // above: those drive the biquad cascade and are unchanged. This is a second
  // filter, off unless you pick a mode for it, with a character the biquads
  // cannot produce — the four-pole loop and the saturation inside it.
  ladder:  { label:'Ladder cutoff', short:'LAD', unit:'hz', base:1,
             fmt:v=>_fxHzFmt(20*Math.pow(900, v<0?0:v>1?1:v)) },
  ladres:  { label:'Ladder reso',   short:'LRS', unit:'pct', base:0,
             fmt:v=>v<=0.001?'off':Math.round(v*100)+'%' },
  laddrv:  { label:'Ladder drive',  short:'LDR', unit:'pct', base:0,
             fmt:v=>v<=0.001?'clean':Math.round(v*100)+'%' },
  stutter: { label:'Stutter',     short:'STU', unit:'div', base:0,   fmt:v=>v<=0.001?'off':_fxDivLabel(v) },
  reverse: { label:'Reverse',     short:'REV↺',unit:'div', base:0,   fmt:v=>v<=0.001?'off':_fxDivLabel(v) },
  warp:    { label:'Time warp',   short:'WRP', unit:'x',   base:0.5, fmt:v=>(_fxWarpRate(v)).toFixed(2)+'×' },
  gate:    { label:'Gate',        short:'GATE',unit:'pct', base:1,   fmt:v=>Math.round(v*100)+'%' },
  width:   { label:'Width',       short:'WID', unit:'pct', base:0.5, fmt:v=>Math.round((v*2-1)*100)+'%' },
  // v2 additions. Tremolo splits into depth and rate so either can take an
  // axis on its own — sweeping the rate while the depth stays put is the
  // gesture, and one combined control cannot do it.
  tremolo: { label:'Tremolo',     short:'TRM', unit:'pct', base:0,   fmt:v=>v<=0.001?'off':Math.round(v*100)+'%' },
  tremrate:{ label:'Tremolo rate',short:'TRT', unit:'div', base:0.5, fmt:v=>_fxDivLabel(v) },
  pan:     { label:'Pan',         short:'PAN', unit:'lr',  base:0.5, fmt:v=>{const n=Math.round((v*2-1)*100);
                                                                     return n===0?'centre':(n<0?Math.abs(n)+'L':n+'R');} },
  ringmod: { label:'Ring mod',    short:'RNG', unit:'hz',  base:0,   fmt:v=>v<=0.001?'off':Math.round(_fxRingHz(v))+'Hz' },
  // Cutoff and resonance on one axis, which is how a Kaoss pad does it and why
  // its filter sweeps sound like an effect rather than a tone control: closing
  // the filter also pushes the resonance up, so the sweep sings instead of
  // just going quiet. Separate cutoff and reso axes stay available for anyone
  // who wants to place them independently.
  srate:   { label:'Rate crush',  short:'SR',  unit:'hz',  base:0,
             fmt:v=>v<=0.001?'off':_fxHzFmt(48000/Math.max(1,Math.round(Math.pow(96,v)))) },
  talk:    { label:'Talk',        short:'TLK', unit:'vow', base:0,
             // Same mapping the frequencies use — floor(v*6) named a different
             // vowel than the formants were actually sitting on for most of
             // the sweep.
             fmt:v=>v<=0.001?'off':'\u201c'+'aeɛiou'[Math.round(v*(FMT_VOWELS.length-1))]+'\u201d' },
  gatepat: { label:'Gate pattern', short:'GPT', unit:'pat', base:0,
             fmt:v=>v<=0.001?'off':'pattern '+(_fxGatePatIdx(v)+1) },
  grain:   { label:'Grain',       short:'GRN', unit:'div', base:0,
             fmt:v=>v<=0.001?'off':_fxDivLabel(v) },
  grainlen:{ label:'Grain length',short:'GLN', unit:'pct', base:0.5,
             fmt:v=>Math.round(6+v*94)+'%' },
  iso:     { label:'Isolate',     short:'ISO', unit:'band',base:0.5,
             fmt:v=>{ const g=_fxIsoGains(v);
                      const on=[['Low',g.lo],['Mid',g.mid],['Hi',g.hi]].filter(x=>x[1]>0.02);
                      return on.length?on.map(x=>x[0]).join('+'):'silent'; } },
  // ── Sample source ──────────────────────────────────────────────────
  // These four plus Scan are the ones a Kaoss pad has and an effects-only pad
  // cannot: they move the read head through your clip instead of processing
  // something already playing. They do nothing until the pad has a clip on
  // it — see fxAxisMenu, which greys them out until it does.
  //
  // Stretch is one axis rather than three because reverse, freeze and
  // double-speed are the same control to a granular head: centre is frozen,
  // right runs forward, left runs backwards, and the ends are twice speed
  // either way. Pitch is separate from all of it, which is the thing a tape
  // machine cannot do.
  smpstretch:{ label:'Sample stretch', short:'STR', unit:'x', base:0.75, src:true,
               fmt:v=>{ var r=_fxStretch(v);
                        return r===0 ? 'frozen'
                             : (r<0?'◀ ':'▶ ')+Math.abs(r).toFixed(2)+'×'; } },
  smppitch:  { label:'Sample pitch',   short:'SPT', unit:'st', base:0.5, src:true,
               fmt:v=>{ var n=_fxSmpSemis(v); return n===0?'0':(n>0?'+':'')+n+' st'; } },
  smpscan:   { label:'Sample scan',    short:'SCN', unit:'pct',base:0,   src:true,
               fmt:v=>Math.round(v*100)+'%' },
  smpsize:   { label:'Sample grain',   short:'SGR', unit:'ms', base:0.62, src:true,
               fmt:v=>Math.round(_fxGrainSec(v)*1000)+' ms' },
  smpwin:    { label:'Sample loop',    short:'SLP', unit:'ms', base:1,   src:true,
               fmt:v=>v>=0.999?'whole clip':Math.round(_fxWinSec(v)*1000)+' ms' },
  lpsweep: { label:'LP sweep',    short:'LP↓', unit:'hz',  base:1,   gang:'lp',
             fmt:v=>_fxHzFmt(_fxFiltHz(v))+' · Q'+(0.7+_fxGangQ(v)*28).toFixed(0) },
  hpsweep: { label:'HP sweep',    short:'HP↑', unit:'hz',  base:0,   gang:'hp',
             fmt:v=>v<=0.001?'off':_fxHzFmt(_fxHpHz(v))+' · Q'+(0.7+_fxGangQ(1-v)*28).toFixed(0) }
};
// Resonance profile for a ganged sweep: most pronounced where the filter is
// doing the most work, backing off at the open end so a parked axis is not
// permanently ringing.
function _fxGangQ(v){ return 0.25 + (1-Math.max(0,Math.min(1,v)))*0.55; }
// The same idea for the Ladder and Screamer, which have their own, far steeper,
// resonance: 0.55 at the open end is already a vocal peak, and from about the
// middle of the sweep down it is past the point where either one rings. The
// biquad's profile above topped out at 0.8, which on the Screamer is a gentle
// bump — the reason the pad's LP sweep never screamed.
function _fxLadGang(v){ return 0.55 + (1-Math.max(0,Math.min(1,v)))*0.45; }
const FX_PARAM_KEYS = Object.keys(FX_PARAMS);
// What the X/Y pad can be assigned to: everything, sends included.
//
// The sends used to be excluded on the grounds that each has its own slider
// under the pad and a pad axis duplicating a latched send is a worse version
// of it. That is wrong twice over. Delay Time on X against Delay Mix on Y is
// the single most common pairing on a Kaoss pad — fourteen of its sixteen
// delay programs — because sweeping the time while riding the amount is the
// gesture, and a latched slider cannot be ridden. And the Dub Delay factory
// preset below already assigned the delay send to an axis, so the picker was
// hiding a choice the app itself was making.
const FX_AXIS_KEYS = FX_PARAM_KEYS;

// From 60Hz, not 120: on a bass or a kick, a lowpass that stops at 120Hz is
// still above most of the energy and barely does anything.
function _fxFiltHz(v){ return 60*Math.pow(300,Math.max(0,Math.min(1,v))); }    // 60Hz..18kHz
function _fxHpHz(v){ return 20*Math.pow(400,Math.max(0,Math.min(1,v))); }      // 20Hz..8kHz
function _fxHzFmt(hz){ return hz>=1000 ? (hz/1000).toFixed(1)+'k' : Math.round(hz)+'Hz'; }
function _fxWarpRate(v){ return Math.pow(2,(Math.max(0,Math.min(1,v))-0.5)*2); } // 0.5x..2x
function _fxRingHz(v){ return 18*Math.pow(46,Math.max(0,Math.min(1,v))); }        // 18Hz..830Hz
// Musical divisions, so a stutter or a delay lands on the grid rather than
// wherever a linear slider happened to stop.
const FX_DIVS=[
 {b:4,   l:'1 bar'}, {b:3,  l:'1/2.'}, {b:2,   l:'1/2'},  {b:1.5, l:'1/4.'},
 {b:1,   l:'1/4'},   {b:.75,l:'1/8.'}, {b:.5,  l:'1/8'},  {b:.375,l:'1/16.'},
 {b:1/3, l:'1/4T'},  {b:.25,l:'1/16'}, {b:1/6, l:'1/8T'}, {b:.125,l:'1/32'}
];
// Guarded: a NaN reaching here indexes FX_DIVS out of bounds and every caller
// then reads .l off undefined, which throws on a pointermove — i.e. mid-gesture.
function _fxDivIdx(v){
 const n=+v; if(!isFinite(n)) return 0;
 return Math.max(0,Math.min(FX_DIVS.length-1,Math.round(n*(FX_DIVS.length-1))));
}
function _fxDivLabel(v){ return FX_DIVS[_fxDivIdx(v)].l; }
// Engine side: the tempo is the engine's copy (transport.bpm), not the slider.
function _fxDivSec(v){
 const bpm=_wp('transport.bpm')||100;
 return FX_DIVS[_fxDivIdx(v)].b * (60/bpm);
}


// ═══ the buffer effects worklet ═══
const FX_WORKLET_SRC = `
class ModFxProc extends AudioWorkletProcessor {
  static get parameterDescriptors(){ return [
    {name:'stutter', defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'reverse', defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'warp',    defaultValue:1, minValue:0.25, maxValue:4, automationRate:'k-rate'},
    {name:'crush',   defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'srate',   defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'grain',   defaultValue:0, minValue:0, maxValue:4, automationRate:'k-rate'},
    {name:'grainlen',defaultValue:0.5, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'fltmode', defaultValue:0, minValue:0, maxValue:2, automationRate:'k-rate'},
    {name:'fltcut',  defaultValue:1, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'fltres',  defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'},
    {name:'fltdrv',  defaultValue:0, minValue:0, maxValue:1, automationRate:'k-rate'}
  ]; }
  constructor(){
    super();
    this.N = sampleRate * 4;              // 4s ring, longer than any 1-bar slice
    this.buf = [new Float32Array(this.N), new Float32Array(this.N)];
    this.w = 0;                            // write head
    this.rd = 0;                           // read head, fractional for warp
    this.sliceStart = 0; this.sliceLen = 0;
    this.holdC = 0; this.holdV = [0,0];   // sample-and-hold counter and last values
    this.gCycle = 0; this.gPos = 0; this.gStart = 0;   // grain shifter state
    this.mode = 'thru'; this.pos = 0;
    this.xf = 0;                           // crossfade in/out of an effect
    this.valid = 0;                        // samples of real input in the ring since it last went quiet
    // Ladder state: four one-pole integrators per channel, plus the previous
    // input each channel needs to interpolate its oversampled midpoint.
    this.fs = [new Float64Array(4), new Float64Array(4)];
    this.fz = [0,0];
    this.fg = 0; this.fk = 0; this.fdrv = 1; this.fmode = 0;
  }
  // One TPT one-pole, written out rather than called, because at two passes
  // times four stages times two channels this runs eight times per sample and
  // a call per stage is measurable.
  //
  // Zero-delay feedback: the loop is solved within the sample instead of being
  // broken with a z^-1. A direct-form design with a one-sample delay in the
  // feedback path detunes as the cutoff moves and blows up at high resonance,
  // which is exactly the sweep this is for.
  _ladder(c, x){
    const S=this.fs[c], G=this.fg, k=this.fk, drv=this.fdrv, a=1-G;
    const d=drv*x, xd = d<-3?-1:d>3?1:(d*(27+d*d)/(27+9*d*d));
    if(this.fmode===2){
      // Sallen-Key two-pole with its resonance fed back POSITIVELY through the
      // first capacitor, as the real MS-20 filter does: H = 1/(s^2+(3-K)s+1),
      // Q = 1/(3-K), self-oscillating at K = 3. The state is the voltage
      // across that capacitor (S[0], a one-pole running at twice the cutoff)
      // and the output node (S[1]).
      //
      // This used to be two poles with NEGATIVE feedback around them, which
      // can never resonate: the closed loop's poles keep a real part of -1 for
      // any gain, so its Q stopped at about 0.7 and "Screamer" was a gentle
      // low-pass that did not scream at any setting (measured: +11 dB peak,
      // flat from Resonance 0.5 to 1, and it never rang).
      //
      // The diode clip sits in the feedback only, so the signal stays clean
      // while the resonance is what distorts. Solved without a delay: first
      // the linear answer predicts the output node, the clip is applied to
      // that, and the loop is then closed with the clipped feedback (the
      // same trick the ladder uses). Past K = 3 nothing is stable, and the
      // clip is what holds it at a steady scream instead of running away.
      const G2=2*G/(1+G), h=G*G2*0.5, a2=1-G2;
      const Sq=S[0]*a2, Sb=S[1]*a;
      const base=h*xd + G*Sq + Sb;
      const t=base/(1 - G*k - h*(1-2*k));
      const f=k*(t<-3?-1:t>3?1:(t*(27+t*t)/(27+9*t*t)));
      const vb=(base + G*a2*f)/(1-h);
      const q=G2*0.5*(xd+vb) - G2*f + Sq;
      S[0]=2*q-S[0]; S[1]=2*vb-S[1];
      return vb;
    }
    // Moog ladder: four poles inside one feedback loop, saturating at the
    // loop input. Resonance pulls the low end out as it climbs, which is the
    // behaviour people recognise.
    //
    // The feedback is clipped too, and k runs past 4, where a linear ladder
    // oscillates: the clip is what turns "past the edge" into a steady,
    // singing tone at the cutoff instead of a blow-up. With a linear loop
    // capped at 3.85 the ladder only ever peaked (+38 dB at the very top) and
    // never rang, which is the half of a Moog filter people reach for.
    const G2=G*G, G3=G2*G, G4=G3*G;
    const S1=S[0]*a, S2=S[1]*a, S3=S[2]*a, S4=S[3]*a;
    const Sig = G3*S1 + G2*S2 + G*S3 + S4;
    // The clip is tight (0.35, not 1) so the ring settles at a level the mix
    // can take: at 1 it sat at about 3x the programme and clipped the master.
    const t=(G4*xd + Sig)/(1 + k*G4)*(1/0.35);
    const f=k*0.35*(t<-3?-1:t>3?1:(t*(27+t*t)/(27+9*t*t)));
    const u = xd - f;
    let v=(u-S[0])*G, y=v+S[0]; S[0]=y+v; const o1=y;
    v=(o1-S[1])*G; y=v+S[1]; S[1]=y+v; const o2=y;
    v=(o2-S[2])*G; y=v+S[2]; S[2]=y+v; const o3=y;
    v=(o3-S[3])*G; y=v+S[3]; S[3]=y+v;
    return y;
  }
  process(inputs, outputs, params){
    const inp = inputs[0], out = outputs[0];
    if(!out || !out.length) return true;
    const n = out[0].length;
    const chn = out.length;
    // Nothing coming in: the channel is bypassed (see _fxSetActive) or simply
    // silent. Silence out, and no ring to keep — the history it would have
    // held is silence, and valid=0 is how a stutter knows not to loop it.
    if(!inp || !inp.length){
      for(let c=0;c<chn;c++) out[c].fill(0);
      this.valid = 0;
      return true;
    }
    const stut = params.stutter[0], rev = params.reverse[0];
    const warp = params.warp[0],    crush = params.crush[0];
    const srate = params.srate[0];
    // Sample-and-hold rate reduction. Bit crushing quantises amplitude; this
    // quantises time, and the two together are what a decimator actually is.
    // Full sample rate down to about 500Hz, which is far enough to turn a
    // chord into a ring-modulated buzz.
    const holdN = srate>0.001 ? Math.max(1, Math.round(Math.pow(sampleRate/500, srate))) : 1;
    const grainSec = params.grain[0], grainLen = params.grainlen[0];
    const wantMode = stut>0.001 ? 'stutter' : rev>0.001 ? 'reverse'
                   : grainSec>0.001 ? 'grain'
                   : Math.abs(warp-1)>0.001 ? 'warp' : 'thru';
    if(wantMode !== this.mode){
      // Entering an effect captures a fresh slice from where we are now.
      let go = true;
      if(wantMode==='stutter' || wantMode==='reverse'){
        const want = Math.min(Math.max(256, Math.floor((wantMode==='stutter'?stut:rev) * this.N)), this.N-1);
        // A slice is the audio just played, and a channel that has only just
        // been plugged back in has not heard that much yet — its ring holds
        // whatever was there before, or nothing. Pass through until it has,
        // then capture: the first repeat comes one slice late rather than as
        // a loop of silence.
        if(this.valid < want) go = false;
        else {
          this.sliceLen = want;
          this.sliceStart = (this.w - this.sliceLen + this.N) % this.N;
          this.pos = 0;
        }
      } else if(wantMode==='warp'){
        this.rd = this.w;
      } else if(wantMode==='grain'){
        this.gCycle = 0; this.gPos = 0; this.gStart = this.w;
      }
      if(go){ this.mode = wantMode; this.xf = 0; }
    }
    // Grain shifter: every cycle, grab a fresh slice from the live input and
    // repeat it for the rest of the cycle. Short grains stutter the sound into
    // a pitchless texture; long ones read as a rough loop. Unlike stutter,
    // which captures once, this recaptures each cycle — so the effect keeps
    // moving with the music instead of freezing on one moment of it.
    const gCycleN = Math.max(64, Math.floor(grainSec * sampleRate));
    const gLenN   = Math.max(32, Math.floor(gCycleN * (0.06 + grainLen*0.94)));
    const bits = crush>0.001 ? Math.pow(2, 16 - crush*13) : 0;
    this.valid = Math.min(this.N, (this.valid||0) + n);
    if(this.mode==='thru' && holdN===1 && bits===0 && this.xf>=1){
      // Nothing to do but listen: two block copies per channel instead of a
      // per-sample loop. This is where a playing channel spends nearly all of
      // its time, and in Safari and Firefox a JavaScript loop per sample per
      // channel was a large part of the audio thread's whole budget.
      const w0 = this.w, first = Math.min(n, this.N - w0);
      for(let c=0;c<chn;c++){
        const o = out[c], i = inp[c] || inp[0], b = this.buf[Math.min(c, this.buf.length-1)];
        o.set(i);
        b.set(first===n ? i : i.subarray(0, first), w0);
        if(first < n) b.set(i.subarray(first), 0);
      }
      this.w = (w0 + n) % this.N;
    } else
    for(let c=0;c<chn;c++){
      const o = out[c];
      const i = (inp && inp[c]) ? inp[c] : (inp && inp[0]) ? inp[0] : null;
      const b = this.buf[Math.min(c, this.buf.length-1)];
      // Each channel starts from the committed heads and advances its own
      // copies identically, so they stay sample-locked; only the last channel
      // writes back. Advancing on the last channel ALONE would leave channel 0
      // reading one sample forever, which is DC, not audio.
      let w = this.w, rd = this.rd, pos = this.pos, xf = this.xf;
      let hold = this.holdC;        // the same for the hold counter: every channel walks the same grid
      // Grain reads gPos/gCycle per sample and only the last channel commits
      // the countdown, so snapshot and restore them for the earlier channels.
      const _gPos0=this.gPos, _gCyc0=this.gCycle, _gSt0=this.gStart;
      for(let k=0;k<n;k++){
        const s = i ? i[k] : 0;
        b[w] = s;
        let y = s;
        if(this.mode==='stutter'){
          y = b[(this.sliceStart + pos) % this.N];
          pos++; if(pos>=this.sliceLen) pos = 0;
        } else if(this.mode==='reverse'){
          y = b[(this.sliceStart + this.sliceLen - 1 - pos + this.N) % this.N];
          pos++; if(pos>=this.sliceLen) pos = 0;
        } else if(this.mode==='grain'){
          if(this.gCycle <= 0){ this.gStart = w; this.gPos = 0; this.gCycle = gCycleN; }
          y = b[(this.gStart + this.gPos) % this.N];
          this.gPos++; if(this.gPos >= gLenN) this.gPos = 0;
          this.gCycle--;
          // Counted down on EVERY channel, not just the last. Guarding it
          // meant channel 0 never reached a reset while channel 1 did, so the
          // two sides captured different grains — a stereo image that tears
          // apart the moment the effect engages. Non-last channels have their
          // state restored after the frame instead.
        } else if(this.mode==='warp'){
          const i0 = Math.floor(rd), fr = rd - i0;
          const a = b[((i0 % this.N) + this.N) % this.N];
          const bb = b[(((i0+1) % this.N) + this.N) % this.N];
          y = a + (bb - a) * fr;
          rd = (rd + warp) % this.N;
        }
        if(holdN>1){
          if(hold % holdN === 0) this.holdV[c] = y;
          y = this.holdV[c];
          hold++;
        }
        if(bits>0) y = Math.round(y * bits) / bits;
        // Short ramp on entering/leaving so a mode change does not click.
        if(xf < 1){ xf = Math.min(1, xf + 1/256); y = s*(1-xf) + y*xf; }
        o[k] = y;
        w = (w + 1) % this.N;
      }
      if(c===chn-1){ this.w = w; this.rd = rd; this.pos = pos; this.xf = xf; this.holdC = hold; }
      else { this.gPos=_gPos0; this.gCycle=_gCyc0; this.gStart=_gSt0; }
    }
    // ── Ladder, after the mangle, because a filter belongs at the end of the
    // chain and because nothing above it has to know it exists. Costs nothing
    // at all while the mode is off, which is the default.
    const fmode = params.fltmode[0]|0;
    if(fmode>0){
      const cut=params.fltcut[0], res=params.fltres[0], drv=params.fltdrv[0];
      // 20 Hz to 18 kHz over the travel, exponential, because a filter sweep
      // is heard in octaves and a linear one spends most of its range doing
      // nothing audible.
      let fc = 20*Math.pow(900, cut<0?0:cut>1?1:cut);
      const OS = 2, fsOS = sampleRate*OS;
      if(fc > fsOS*0.45) fc = fsOS*0.45;
      this.fg = Math.tan(Math.PI*fc/fsOS)/(1+Math.tan(Math.PI*fc/fsOS));
      // Both run PAST their self-oscillation point (the ladder's at k=4, the
      // screamer's at K=3), which is the top ~10% of the Resonance travel: the
      // clip in each feedback path holds the ring steady, so a parked axis sings
      // at the cutoff instead of running away. The screamer starts at K=1.4,
      // Q~0.6, a plain two-pole low-pass.
      this.fk = fmode===2 ? 1.4 + res*1.9 : res*4.6;
      this.fdrv = 1 + drv*7;
      this.fmode = fmode;
      // Drive makes up level, so take that back. Resonance does the opposite
      // on the ladder: it feeds -k·y back, so the passband sits at 1/(1+k) — at
      // the pad's typical k≈2 that is 9dB down, and touching the pad read as
      // "quieter" rather than "filtered". Half of it is made back, which keeps
      // the Moog's thinning-as-it-rings (the thing people recognise) without
      // the level dive; full compensation would put the resonant peak 9dB
      // over the dry signal at the top of the travel.
      // The ladder's make-up stops growing at k 3.2: past that it only raised
      // the level of the ring, which the clip has already settled. The screamer
      // has none to make up, since its passband stays at unity as it resonates.
      const norm = (fmode===2 ? 1 : 1 + (this.fk<3.2?this.fk:3.2)*0.5)/(1 + drv*1.6);
      for(let c=0;c<chn;c++){
        const o=out[c];
        let z=this.fz[c];
        for(let k2=0;k2<n;k2++){
          const xc=o[k2];
          // 2x oversampled: the tanh is what generates harmonics above
          // Nyquist, so it runs at double rate and the pair is averaged back
          // down. Not a half-band, but it is the difference between a sweep
          // that sings and one that buzzes.
          const y1=this._ladder(c,(z+xc)*0.5);
          const y2=this._ladder(c,xc);
          z=xc;
          o[k2]=(y1+y2)*0.5*norm;
        }
        this.fz[c]=z;
      }
    } else if(this.fmode!==0){
      this.fmode=0;
      this.fs[0].fill(0); this.fs[1].fill(0); this.fz[0]=0; this.fz[1]=0;
    }
    return true;
  }
}
registerProcessor('modfx-proc', ModFxProc);
`;

// ═══ the chain ═══
let _fxWorkletReady=false, _fxWorkletFailed=false, _fxWorkletPromise=null;
function fxEnsureWorklet(ctx){
 if(_fxWorkletReady || _fxWorkletFailed) return _fxWorkletPromise || Promise.resolve();
 if(!ctx || !ctx.audioWorklet){ _fxWorkletFailed=true; return Promise.resolve(); }
 const url=URL.createObjectURL(new Blob([FX_WORKLET_SRC],{type:'application/javascript'}));
 _fxWorkletPromise = ctx.audioWorklet.addModule(url)
   .then(()=>{ _fxWorkletReady=true; })
   .catch(e=>{ _fxWorkletFailed=true; console.warn('mõdFXY worklet unavailable',e); })
   .finally(()=>{ try{ URL.revokeObjectURL(url); }catch(e){} });
 return _fxWorkletPromise;
}
function fxBufferEffectsAvailable(){ return _fxWorkletReady; }

// 3.4s of room, and a return hot enough that the send reads as an effect
// rather than an ambience. Named up here rather than beside _fxRoomIRShared
// because fxBuildChain below reads them, and a const declared after its reader
// is the temporal dead zone this file keeps walking into — see CLAUDE.md. The
// gate needs the length too: it has to know how long the tail takes to decay
// before it may cut the return loose.
const FX_REV_SEC=3.4, FX_REV_RET=2.2;

// How late the drive's oversampled shaper is, in seconds. `var`, read by
// fxBuildChain from the first insert. Measured once per session by rendering
// an impulse through a shaper set up the way the chain's is, because the
// figure is the browser's own and no API reports it. Until the render comes
// back it is 0, which is how every chain was before; when it lands, every
// chain built so far is brought into line.
var _fxOsLat = 0, _fxOsLatMeasured = false;
function _fxMeasureOsLat(sr){
 if(_fxOsLatMeasured) return; _fxOsLatMeasured = true;
 try{
  var N = 4096, at = 1000;
  var oc = new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(1, N, sr||44100);
  var bf = oc.createBuffer(1, N, oc.sampleRate); bf.getChannelData(0)[at] = 0.5;
  var src = oc.createBufferSource(); src.buffer = bf;
  var ws = oc.createWaveShaper(), cv = new Float32Array(1025);
  for(var i=0;i<1025;i++) cv[i] = i/512 - 1;          // straight line: only the delay shows
  ws.curve = cv; ws.oversample = '2x';
  src.connect(ws); ws.connect(oc.destination); src.start(0);
  var done = function(rb){
   var d = rb.getChannelData(0), mi = 0;
   for(var k=0;k<d.length;k++) if(Math.abs(d[k]) > Math.abs(d[mi])) mi = k;
   var lag = mi - at;
   if(!(lag > 0 && lag < 1024)) return;               // nothing sensible: leave it at 0
   _fxOsLat = lag / oc.sampleRate;
   Object.keys(fxChains).forEach(function(ch){
    var c = fxChains[ch];
    try{ c.drvDly.delayTime.value = _fxOsLat; c.bypDly.delayTime.value = _fxOsLat; }catch(e){}
   });
  };
  var pr = oc.startRendering();
  if(pr && pr.then) pr.then(done, function(){}); else oc.oncomplete = function(e){ done(e.renderedBuffer); };
 }catch(e){}
}
// ── Build one channel's insert chain ──
function fxBuildChain(ctx, ch){
 if(fxChains[ch] && fxChains[ch].ctx===ctx) return fxChains[ch];
 _fxMeasureOsLat(ctx.sampleRate);
 masterDest(ctx);
 // Chords keep their own way into the master — see buildMasterBus.
 const dest = (ch==='chord' && window._chordMasterIn && window._chordMasterIn.context===ctx) ? window._chordMasterIn : masterDest(ctx);
 const io = ctx.createGain();          // chain input
 const out = ctx.createGain();         // chain output

 let head = io;
 let worklet = null;
 if(_fxWorkletReady){
  try{
   worklet = new AudioWorkletNode(ctx,'modfx-proc',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[2]});
   head.connect(worklet); head = worklet;
  }catch(e){ worklet=null; }
 }

 // Two biquads in series per filter, not one. A single biquad is 12dB/octave,
 // and 12dB/octave is the reason a filter sweep on this pad read as a tone
 // control rather than an effect: at the bottom of the travel there is still
 // audible signal an octave above the cutoff, so "closed" never sounds closed.
 // Cascading gives 24dB/octave, which is what every filter anyone has reached
 // for on a DJ mixer or a Kaoss pad actually is. Only the first stage carries
 // the resonance, so the sweep still sings at one peak instead of two stacked
 // ones ringing an octave apart.
 const filt = ctx.createBiquadFilter(); filt.type='lowpass';
 filt.frequency.value=_fxFiltHz(1); filt.Q.value=1;
 const filt2 = ctx.createBiquadFilter(); filt2.type='lowpass';
 filt2.frequency.value=_fxFiltHz(1); filt2.Q.value=0.7;
 const hp = ctx.createBiquadFilter(); hp.type='highpass'; hp.frequency.value=20; hp.Q.value=0.7;
 const hp2 = ctx.createBiquadFilter(); hp2.type='highpass'; hp2.frequency.value=20; hp2.Q.value=0.7;
 head.connect(filt); filt.connect(filt2); filt2.connect(hp); hp.connect(hp2);

 // Drive as a parallel blend, so 0 is bit-identical to no drive at all.
 const drvIn=ctx.createGain(), shaper=ctx.createWaveShaper(), drvWet=ctx.createGain(), drvDry=ctx.createGain();
 shaper.oversample='2x'; shaper.curve=_fxDriveCurve(0);
 drvWet.gain.value=0; drvDry.gain.value=1;
 hp2.connect(drvIn); drvIn.connect(shaper); shaper.connect(drvWet);
 // The dry side waits for the shaper. A 2x-oversampled WaveShaper is 128
 // samples late in Chromium (measured, 44.1k and 48k alike) and something
 // else elsewhere, so part-way up the drive the blend was the same signal
 // against itself 3ms apart — a comb filter, heard as a flange nobody asked
 // for. _fxOsLat is measured, not assumed; see _fxMeasureOsLat.
 const drvDly=ctx.createDelay(0.05); drvDly.delayTime.value=_fxOsLat;
 drvIn.connect(drvDly); drvDly.connect(drvDry);
 const postDrive=ctx.createGain();
 drvDry.connect(postDrive);          // drvWet joins when there is drive — see _fxGateBranch

 // ── 3-band isolator ──────────────────────────────────────────────────
 // The most drastic thing a Kaoss pad does, and the reason its filter section
 // reads as an instrument rather than an EQ: one axis sweeps Low – Mid – Hi
 // and everything either side of the chosen band is gone, not attenuated.
 //
 // Wet/dry rather than always in circuit. Three second-order bands summed
 // back together do not reconstruct flat — the crossovers phase-cancel — so
 // leaving it in the path at unity would colour every sound in the app. At
 // wet 0 this is bit-identical to no isolator, the same way drive and ring
 // mod are.
 const isoIn=ctx.createGain();
 const isoLo=ctx.createBiquadFilter(); isoLo.type='lowpass';  isoLo.frequency.value=ISO_LO_HZ; isoLo.Q.value=0.7;
 const isoMidA=ctx.createBiquadFilter(); isoMidA.type='highpass'; isoMidA.frequency.value=ISO_LO_HZ; isoMidA.Q.value=0.7;
 const isoMidB=ctx.createBiquadFilter(); isoMidB.type='lowpass';  isoMidB.frequency.value=ISO_HI_HZ; isoMidB.Q.value=0.7;
 const isoHi=ctx.createBiquadFilter(); isoHi.type='highpass'; isoHi.frequency.value=ISO_HI_HZ; isoHi.Q.value=0.7;
 const isoLoG=ctx.createGain(), isoMidG=ctx.createGain(), isoHiG=ctx.createGain();
 isoLoG.gain.value=1; isoMidG.gain.value=1; isoHiG.gain.value=1;
 const isoWet=ctx.createGain(); isoWet.gain.value=0;
 const isoDry=ctx.createGain(); isoDry.gain.value=1;
 const postIso=ctx.createGain();
 postDrive.connect(isoIn);
 isoIn.connect(isoLo);   isoLo.connect(isoLoG);   isoLoG.connect(isoWet);
 isoIn.connect(isoMidA); isoMidA.connect(isoMidB); isoMidB.connect(isoMidG); isoMidG.connect(isoWet);
 isoIn.connect(isoHi);   isoHi.connect(isoHiG);   isoHiG.connect(isoWet);
 postDrive.connect(isoDry);
 isoDry.connect(postIso);            // isoWet joins when an axis drives it

 // ── Talk filter ──────────────────────────────────────────────────────
 // Two resonant bandpasses in parallel is the whole trick behind a vowel
 // sound: F1 and F2 together are what your ear reads as "ah" or "ee", and
 // sweeping the pair is why the Kaoss version sounds like speech rather than
 // like a filter. Wet/dry for the same reason as the isolator — two high-Q
 // peaks summed are nothing like flat.
 const fmtIn=ctx.createGain();
 const fmt1=ctx.createBiquadFilter(); fmt1.type='bandpass'; fmt1.frequency.value=700;  fmt1.Q.value=FMT_Q;
 const fmt2=ctx.createBiquadFilter(); fmt2.type='bandpass'; fmt2.frequency.value=1800; fmt2.Q.value=FMT_Q;
 const fmt1G=ctx.createGain(); fmt1G.gain.value=1;
 const fmt2G=ctx.createGain(); fmt2G.gain.value=0.8;
 const fmtWet=ctx.createGain(); fmtWet.gain.value=0;
 const fmtDry=ctx.createGain(); fmtDry.gain.value=1;
 const postFmt=ctx.createGain();
 postIso.connect(fmtIn);
 fmtIn.connect(fmt1); fmt1.connect(fmt1G); fmt1G.connect(fmtWet);
 fmtIn.connect(fmt2); fmt2.connect(fmt2G); fmt2G.connect(fmtWet);
 postIso.connect(fmtDry);
 fmtDry.connect(postFmt);            // fmtWet joins when an axis drives it

 const gate=ctx.createGain(); gate.gain.value=1;
 postFmt.connect(gate);

 // ── Rhythmic gate ────────────────────────────────────────────────────
 // Eight patterns, driven by a looping buffer wired straight into the gate's
 // gain. A buffer rather than scheduled automation because it is sample
 // accurate and free-running: the pattern keeps its own phase against the
 // clock instead of drifting with whenever a timer happened to fire, and
 // switching pattern is a loop-point move rather than a rebuilt node.
 const gatePatBuf = _fxGatePatternBuffer(ctx);
 const gatePat = ctx.createBufferSource();
 gatePat.buffer = gatePatBuf; gatePat.loop = true;
 gatePat.loopStart = 0; gatePat.loopEnd = GATE_PAT_STEPS*GATE_STEP_SEC;
 const gatePatAmt = ctx.createGain(); gatePatAmt.gain.value = 0;
 gatePat.connect(gatePatAmt); gatePatAmt.connect(gate.gain);
 try{ gatePat.start(); }catch(e){}

 // Tremolo: an LFO on a gain, biased so depth 0 is unity and never touches
 // the signal. The LFO free-runs; only its depth and rate are automated, so
 // a depth sweep does not restart the wobble mid-gesture.
 const trem=ctx.createGain(); trem.gain.value=1;
 const tremLfo=ctx.createOscillator(); tremLfo.type='sine'; tremLfo.frequency.value=4;
 const tremDepth=ctx.createGain(); tremDepth.gain.value=0;
 tremLfo.connect(tremDepth); tremDepth.connect(trem.gain);
 try{ tremLfo.start(); }catch(e){}
 gate.connect(trem);

 const pan=ctx.createStereoPanner ? ctx.createStereoPanner() : null;
 let panTail=trem;
 if(pan){ trem.connect(pan); panTail=pan; }

 // Ring mod as a parallel branch: the wet side is a VCA whose gain is driven
 // by a bipolar oscillator, which is multiplication, not tremolo. Blended
 // rather than switched so 0 is bit-identical to no ring mod.
 const ringOsc=ctx.createOscillator(); ringOsc.type='sine'; ringOsc.frequency.value=_fxRingHz(0);
 const ringWet=ctx.createGain(); ringWet.gain.value=0;
 const ringAmt=ctx.createGain(); ringAmt.gain.value=0;
 const ringDry=ctx.createGain(); ringDry.gain.value=1;
 ringOsc.connect(ringWet.gain);
 try{ ringOsc.start(); }catch(e){}
 panTail.connect(ringWet); panTail.connect(ringDry);
 const postRing=ctx.createGain();
 ringWet.connect(ringAmt); ringDry.connect(postRing);   // ringAmt joins when ringmod is up

 // Sends
 const dly=ctx.createDelay(4);  dly.delayTime.value=0.25;
 const dlyFb=ctx.createGain();  dlyFb.gain.value=0.35;
 const dlySend=ctx.createGain();dlySend.gain.value=0;
 const dlyRet=ctx.createGain(); dlyRet.gain.value=1;
 postRing.connect(dlySend); dlySend.connect(dly); dly.connect(dlyFb); dlyFb.connect(dly);
 dly.connect(dlyRet);                // dlyRet joins when there is delay

 // A bigger room with a return stage: the send alone could not make the tail
 // loud enough to read as an effect rather than an ambience.
 //
 // The convolver arrives with the first reverb anyone asks for on this
 // channel. Eight of them used to exist from unlock, one per channel, for a
 // send every channel had at zero — and a convolver the browser can reach
 // from the destination is rendered every block whether or not anything feeds
 // it. Measured, that was 0.35 of a CPU core doing nothing audible.
 const revSend=ctx.createGain(); revSend.gain.value=0;
 const revRet=ctx.createGain(); revRet.gain.value=FX_REV_RET;
 postRing.connect(revSend);          // revSend -> rev -> revRet -> out, on demand

 // The dry path is a gain, not a hard wire. It used to be wired straight to
 // the output at unity, so delay and reverb were sends ADDED to a full-level
 // dry signal — at the top of the pad you still heard mostly dry, which is
 // why the whole unit read as "mixed in at 25%". It ducks against wetness now.
 const dry=ctx.createGain(); dry.gain.value=1;
 // Everything the chain makes — its processed dry path and both returns —
 // meets in `wet` before the output, so one gain sets how much of the chain
 // the part hears. The clean side of that mix is byp below: it is already
 // the part's own signal, untouched, landing on the same output.
 const wet=ctx.createGain(); wet.gain.value=_fxMix(ch, true);
 wet.connect(out);
 postRing.connect(dry); dry.connect(wet);
 // The mixer's pan, after everything the chain does and after the bypass
 // joins, so it moves the part whether or not mõdFXY is in circuit. The meter
 // taps `out`, upstream of this, so it keeps reading the part's level and not
 // the pan law. Stems are taken at the part bus (_partDest), upstream of the
 // whole chain, so they stay dry and centred: pan is a mix move, and a stem
 // is the part before the mix.
 //
 // StereoPannerNode on a MONO input is an equal-power pan that puts the
 // centre 3 dB down. On a stereo input it is unity at centre. The part buses
 // are not guaranteed stereo (a mono voice feeding the bus keeps the bus
 // mono), so a gain forced to two channels sits in front: it upmixes mono by
 // copying to both sides, and the panner then always sees stereo. Centre is
 // exactly the unpanned level, which is what the null measurement checks.
 const mixPanIn=ctx.createGain();
 mixPanIn.channelCount=2; mixPanIn.channelCountMode='explicit'; mixPanIn.channelInterpretation='speakers';
 // The panner sums a dual-mono signal into the side it moves toward, so
 // hard left is +6 dB on that side (+3 dB in power) against centre. A gain
 // after it takes that back, 1/sqrt(1+sin(|pan|*pi/2)), which is exactly
 // constant power for a mono source; centre is 1, so it does not touch the
 // unpanned level.
 const mixPan=ctx.createStereoPanner ? ctx.createStereoPanner() : null;
 const mixPanComp=ctx.createGain();
 out.connect(mixPanIn);
 if(mixPan){
  const p0=_mixPanOf(ch);
  mixPan.pan.value=p0; mixPanComp.gain.value=_mixPanComp(p0);
  mixPanIn.connect(mixPan); mixPan.connect(mixPanComp); mixPanComp.connect(dest);
 }else{
  mixPanIn.connect(dest);
 }
 // The way round all of it, for while the channel has nothing for the chain
 // to do. Fed from the part bus by fxInsertAll; see _fxSetActive.
 const byp=ctx.createGain(); byp.gain.value=0;
 // Delayed by the same amount as the chain, so the clean half of the mix and
 // the processed half line up — and so going in and out of the chain is not
 // a 3ms jump either way.
 const bypDly=ctx.createDelay(0.05); bypDly.delayTime.value=_fxOsLat;
 byp.connect(bypDly); bypDly.connect(out);

 const bundle={ctx,ch,io,out,wet,byp,bypDly,drvDly,active:true,filt,filt2,hp,hp2,worklet,shaper,drvWet,drvDry,gate,dly,dlyFb,dlySend,rev:null,revSend,
               trem,tremLfo,tremDepth,pan,mixPan,mixPanComp,mixPanIn,ringOsc,ringAmt,ringDry,dry,revRet,dlyRet,
               isoLoG,isoMidG,isoHiG,isoWet,isoDry,
               fmt1,fmt2,fmt1G,fmt2G,fmtWet,fmtDry,gatePat,gatePatAmt,
               // The far side of each optional branch, so _fxGateBranch has
               // something to connect it back to.
               postDrive,postIso,postFmt,postRing,
               _live:{},_relT:{}};
 fxChains[ch]=bundle;
 try{ _webMixEq(); }catch(e){}
 return bundle;
}

// Isolator crossovers. 220Hz keeps a kick and a bass fundamental together in
// the low band; 2.6kHz puts hats and the top of a snare in the high one, which
// is where the three-band split is most useful on a groove.
const ISO_LO_HZ=220, ISO_HI_HZ=2600;
// High enough that each peak is a distinct formant rather than a broad bump;
// much past this and the filters start whistling on their own.
const FMT_Q=9;
// Vowel formant pairs, swept through in order. These are the usual measured
// values for a male voice — the point is the RATIO between F1 and F2, which is
// what the ear reads as a vowel regardless of pitch.
const FMT_VOWELS=[[730,1090],[660,1720],[530,1840],[390,1990],[300,870],[440,1020]]; // a e ɛ i o u
// Eight bar-long gate patterns, one bit per sixteenth. Straight, offbeat,
// gallop, four-on-the-floor, sixteenths, dotted, stutter-in and a long-short
// swing — enough shapes to find one that fits a groove.
const GATE_PATTERNS=[
 [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
 [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
 [1,0,1,1, 0,0,1,0, 1,0,1,1, 0,0,1,0],
 [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0],
 [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
 [1,0,0,1, 0,0,1,0, 0,1,0,0, 1,0,0,1],
 [1,1,1,1, 1,1,0,0, 1,1,0,0, 1,0,1,0],
 [1,1,0,1, 1,0,1,1, 0,1,1,0, 1,1,0,1]
];
const GATE_PAT_STEPS=16;
// Nominal step length inside the buffer. One 16-step pattern is 2s of buffer,
// which is one bar at 120bpm — so playbackRate is simply 2/barSeconds.
const GATE_STEP_SEC=0.125;
// One buffer for every channel. It is a read-only control signal, and an
// AudioBuffer can feed any number of sources — building it per chain cost
// about 3MB each and roughly doubled the app's heap with all six chains up.
let _fxGateBuf=null, _fxGateBufCtx=null;
function _fxGatePatternBuffer(ctx){
 if(_fxGateBuf && _fxGateBufCtx===ctx) return _fxGateBuf;
 const b=_fxBuildGatePatternBuffer(ctx);
 _fxGateBuf=b; _fxGateBufCtx=ctx;
 return b;
}
function _fxBuildGatePatternBuffer(ctx){
 const sr=ctx.sampleRate;
 const stepN=Math.round(GATE_STEP_SEC*sr);
 const buf=ctx.createBuffer(1, stepN*GATE_PAT_STEPS*GATE_PATTERNS.length, sr);
 const d=buf.getChannelData(0);
 // A couple of milliseconds of ramp on each edge: a hard 0-to-1 step on a
 // gain is a click, and eight of them a bar is a rhythm made of clicks.
 const edge=Math.max(4, Math.round(sr*0.003));
 GATE_PATTERNS.forEach((pat,pi)=>{
  const base=pi*stepN*GATE_PAT_STEPS;
  pat.forEach((on,si)=>{
   const at=base+si*stepN;
   for(let k=0;k<stepN;k++){
    let v=on?1:0;
    if(on){
     if(k<edge) v=k/edge;
     else if(k>stepN-edge) v=(stepN-k)/edge;
    }
    d[at+k]=v;
   }
  });
 });
 return buf;
}
function _fxGatePatIdx(v){
 return Math.max(0, Math.min(GATE_PATTERNS.length-1,
        Math.floor(Math.max(0,Math.min(0.999,v))*GATE_PATTERNS.length)));
}
// Where the axis sits decides which band survives. 0 is low only, 0.5 mid
// only, 1 high only, with short crossfades between so a sweep is continuous
// rather than three steps. Bands are not merely attenuated at the edges —
// they go to silence, which is what makes it an isolator.
function _fxIsoGains(v){
 v=Math.max(0,Math.min(1,v));
 const band=(centre,half)=>{
  const d=Math.abs(v-centre);
  if(d>=half) return 0;
  // Equal-power crossfade, so the sum stays even through the transitions.
  return Math.cos((d/half)*Math.PI/2);
 };
 return { lo:band(0,0.5), mid:band(0.5,0.5), hi:band(1,0.5) };
}

function _fxDriveCurve(amount){
 // (255), not 256 — see _driveCurve for why. These chains are always in
 // circuit, so the same half-step offset would put DC on every channel.
 const k=amount*90, c=new Float32Array(256);
 for(let i=0;i<256;i++){ const x=i*2/255-1; c[i]=x*(k+1)/(1+k*Math.abs(x)); }
 return c;
}
function _fxRoomIR(ctx,sec){
 const len=Math.floor(ctx.sampleRate*sec), b=ctx.createBuffer(2,len,ctx.sampleRate);
 for(let c=0;c<2;c++){
  const d=b.getChannelData(c); let lp=0;
  for(let i=0;i<len;i++){
   const t=i/len;
   lp += ((Math.random()*2-1)-lp)*(0.36-0.28*t);
   d[i]=lp*Math.pow(1-t,2.6);
  }
 }
 return b;
}
// One impulse for every channel's reverb, the same way one gate-pattern buffer
// feeds every channel's gate. An AudioBuffer is read-only and can feed any
// number of convolvers, so eight private copies of the same 3.4s stereo room
// were 9.6MB of heap and 220ms of main thread spent generating identical noise.
let _fxIR=null, _fxIRCtx=null, _fxIRSec=0;
function _fxRoomIRShared(ctx,sec){
 if(_fxIR && _fxIRCtx===ctx && _fxIRSec===sec) return _fxIR;
 _fxIR=_fxRoomIR(ctx,sec); _fxIRCtx=ctx; _fxIRSec=sec;
 return _fxIR;
}


// ═══ the drive curve's make-up and the pan law ═══
function _curveRmsGain(curve, amp, span){
 span = span>1 ? span : 1;
 const N=1024; let inSum=0, outSum=0;
 for(let i=0;i<N;i++){
  const x=amp*Math.sin(2*Math.PI*i/N);
  const idx=Math.max(0,Math.min(curve.length-1,Math.round((x/span+1)/2*(curve.length-1))));
  const y=curve[idx]*span;
  inSum+=x*x; outSum+=y*y;
 }
 return inSum>0 ? Math.sqrt(outSum/inSum) : 1;
}
function _mixPanComp(p){ return 1/Math.sqrt(1+Math.sin(Math.abs(p)*Math.PI/2)); }

// ═══ reading the state ═══
var _FX_PAD_IDLE = {x:'cutoff', y:'reso', targets:[], engaged:false, tail:false, pos:{x:0.5,y:0.5}, flt:0};
var _FX_SENDS_IDLE = {rev:0,dly:0,drv:0,lmode:0,lcut:1,lres:0,ldrv:0,mix:1};
function _fxEng(){ return _wp('fx.modfx') || null; }
function _fxEngPad(){ var F=_fxEng(); return (F && F.pad) || _FX_PAD_IDLE; }
function _fxEngSends(ch){ var F=_fxEng(); return (F && F.sends && F.sends[ch]) || _FX_SENDS_IDLE; }
function _fxEngRelease(){ var F=_fxEng(); return (F && F.release!=null) ? F.release : 0.42; }

function _fxStatNeutral(key){ var p=FX_PARAMS[key]; return (p && p.base!=null) ? p.base : 0; }

function fxValue(ch, key){
 const p=FX_PARAMS[key]; if(!p) return 0;
 const P=_fxEngPad();
 if(P.engaged && P.targets.indexOf(ch)>=0){
  if(key===P.x) return P.pos.x;
  if(key===P.y) return P.pos.y;
 }
 const sv=_fxStatOf(ch,key);
 // A send is already a level the strips set; the knob can only add to it.
 if(p.send){ const b=_fxEngSends(ch)[p.send]; return sv==null ? b : Math.max(b, sv); }
 return sv==null ? p.base : sv;
}
// The static knob's value for this parameter on this channel, or null when no
// knob holds it off neutral. Read from the engine's copy like everything else
// the chains apply, and only on the channels the pad is aimed at: Mix is where
// a part is taken out of it.
function _fxStatOf(ch, key){
 const F=_fxEng(), T=F && F.stat; if(!T || !FX_PARAMS[key]) return null;
 if(_fxEngPad().targets.indexOf(ch)<0) return null;
 for(let i=0;i<T.length;i++) if(T[i].k===key){
  return Math.abs(T[i].v-_fxStatNeutral(key))>0.0005 ? T[i].v : null;
 }
 return null;
}
function _fxStatAny(ch){
 const F=_fxEng(), T=F && F.stat; if(!T) return false;
 for(let i=0;i<T.length;i++) if(_fxStatOf(ch, T[i].k)!=null) return true;
 return false;
}


function _fxPadDriving(ch, key){
 const P=_fxEngPad();
 // A static knob drives a stage exactly as the pad does, which is what lets
 // a knob on Talk or Grain or the ladder's cutoff switch that stage in.
 return (!!P.engaged && P.targets.indexOf(ch)>=0 && (P.x===key || P.y===key)) || _fxStatOf(ch, key)!=null;
}

// ═══ applying it ═══
// ── An idle branch leaves the graph ──────────────────────────────────────
// Every optional stage in this chain is built wet/dry so that "off" is
// bit-identical to absent. Bit-identical is not cost-identical: a browser
// renders every node it can reach from the destination, 128 samples at a time,
// whether or not the gain feeding it is zero. All eight of these chains sat in
// the graph complete from the moment audio unlocked — eight 3.4s convolvers,
// eight delay lines inside feedback loops, 88 biquads, a 2x-oversampled
// waveshaper each — for effects every channel had switched off.
//
// Measured by rendering the real chains into an OfflineAudioContext at 44.1kHz:
// 0.53 of a CPU core for eight chains with everything at its default. With a
// SILENT input, 0.53 again — the delay's feedback cycle and the worklet have
// infinite tail time by definition, so the browser's silence optimisation
// never gets a chance and the bill arrives before a note is played. Add a
// laptop's browser and UI and it underruns, which is what it did: 296 dropped
// 512-frame buffers in a 42-second recording, one every 69ms.
//
// So the gate is the connection, not the gain. The gains still do exactly what
// they did — they are what makes an engage or a release smooth — and what
// comes and goes is the branch's last hop into the chain. Cutting a branch
// that is still ringing is the one thing here that can click, so a branch
// stays wired for its own decay first, and a fixed return (reverb, delay) is
// faded over the final 100ms before the edge goes. Same chain, same sound,
// 0.13 of a core instead of 0.53.
// ── A whole chain leaves the graph ───────────────────────────────────────
// Gating the branches took the idle chains from 0.53 of a core to 0.13 —
// measured again in v4.0.4 and still about 2.4 seconds of rendering per 20
// seconds of audio for eight chains doing nothing, against 0.1 without them:
// the worklet, four biquads, the drive's dry path, the tremolo, the panner and
// the gate are all still in line with every note. Chrome absorbs that on a
// Mac. Firefox and Safari did not — reported as Firefox "clipping" (no sample
// near full scale in the recording: the hash was the audio thread falling
// behind, smeared through the resampler) and Safari "struggling to keep up"
// (207 gaps of 256 frames in 11 seconds).
//
// So a channel with nothing for its chain to do goes round it. Nothing to do
// means: no send, no filter of its own, the pad not on it, no release still
// gliding home, and every branch's tail already gone (_fxGateBranch has let
// go of them all). The bus feeds both io and byp; the two crossfade in 15ms,
// and then the chain's input and its dry exit are unplugged, so nothing pulls
// it. Anything that needs it plugs it straight back in.
function _fxSetActive(chain, on, now){
 if(!chain || !chain.byp || !chain.bus) return;
 const c=chain.ctx, t=c.currentTime;
 clearTimeout(chain._bypT); chain._bypT=null;
 if(on){
  if(chain.active) return;
  try{ chain.bus.connect(chain.io); }catch(e){}
  try{ chain.dry.connect(chain.wet); }catch(e){}
  chain.io.gain.cancelScheduledValues(t); chain.io.gain.setValueAtTime(0, t);
  chain.io.gain.setTargetAtTime(1, t, 0.005);
  // Not to zero: with the mix below 100% the bypass IS the clean half.
  chain.byp.gain.cancelScheduledValues(t); chain.byp.gain.setTargetAtTime(1-_fxMix(chain.ch, true), t, 0.005);
  chain.active=true;
  if(MODNAT.attached[chain.ch]) _modNativeMfxSync(chain.ch, {active:1});
  return;
 }
 if(!chain.active) return;
 chain.active=false;
 if(MODNAT.attached[chain.ch]) _modNativeMfxSync(chain.ch, {active:0});
 const cut=function(){
  if(chain.active) return;
  try{ chain.bus.disconnect(chain.io); }catch(e){}
  try{ chain.dry.disconnect(chain.wet); }catch(e){}
 };
 if(now){ chain.io.gain.value=0; chain.byp.gain.value=1; cut(); return; }
 chain.byp.gain.cancelScheduledValues(t); chain.byp.gain.setTargetAtTime(1, t, 0.005);
 chain.io.gain.cancelScheduledValues(t); chain.io.gain.setTargetAtTime(0, t, 0.005);
 chain._bypT=setTimeout(cut, 80);
}
// The pad only lights the chains of parts that are actually sounding (4.2.7).
// It targets all eight by default, and engaging it switched on eight full
// insert chains — worklet, four biquads, an oversampled shaper, the isolator —
// including the ones for parts with nothing playing. Measured on the audio
// thread: 5% with the pad off, 20% with it on across all eight, 7.6% on one.
// A part counts as sounding if its own bus (before the chain, so the chain
// does not hear itself) has carried signal in the last 1.5 s; a poll every
// 250 ms while the pad is held brings a part that starts mid-gesture in.
var _fxHearAn = {}, _fxHeardAt = {}, _fxHearT = null, _fxHearBuf = null;
function _fxHearPoll(){
 var P = _fxEngPad();
 if(!(P.engaged || _fxReleasing)){ clearInterval(_fxHearT); _fxHearT=null; return; }
 var buses = (typeof _allPartBuses==='function') ? _allPartBuses() : {};
 var now = performance.now();
 P.targets.forEach(function(ch){
  var bus = buses[ch]; if(!bus || !bus.context) return;
  var an = _fxHearAn[ch];
  if(!an || an.context!==bus.context){
   try{ an = bus.context.createAnalyser(); an.fftSize = 2048; bus.connect(an); _fxHearAn[ch] = an; _fxHeardAt[ch] = now; }catch(e){ return; }
  }
  if(!_fxHearBuf) _fxHearBuf = new Float32Array(2048);
  an.getFloatTimeDomainData(_fxHearBuf);
  // 46 ms of each 250: long enough that a hat or a rim between polls is
  // still caught on most of them, and 1.5 s of grace covers the rest.
  var pk = 0; for(var i=0;i<_fxHearBuf.length;i++){ var v=_fxHearBuf[i]; if(v>pk) pk=v; else if(-v>pk) pk=-v; }
  if(pk > 0.001) _fxHeardAt[ch] = now;
  var chain = fxChains[ch];
  if(chain && chain.active === _fxChainIdle(ch, chain)) _fxIdleCheck(ch);
 });
}
function _fxPartHeard(ch){
 if(!_fxHearT && (_fxEngPad().engaged || _fxReleasing)){ _fxHearT = setInterval(_fxHearPoll, 250); _fxHearPoll(); }
 // A part the native engine plays has no web bus to listen to, and would
 // read as silent and drop its chain a second and a half into every gesture.
 if(MODNAT.attached[ch]) return true;
 // No reading yet (the poll has not run, or there is no bus to read): assume
 // it is sounding — engaging the pad must never make something go dry.
 if(!_fxHearAn[ch]) return true;
 return (performance.now() - (_fxHeardAt[ch]||0)) < 1500;
}
function _fxChainIdle(ch, chain){
 const L=_fxEngSends(ch), P=_fxEngPad();
 // A part mixed all the way out hears none of the chain, so the chain has
 // nothing to do for it — out of the graph, the same as XY off used to be.
 if(_fxMix(ch, true) < 0.005) return true;
 if(L.rev>0.0005 || L.dly>0.0005 || L.drv>0.0005 || L.lmode>0) return false;
 if(_fxStatAny(ch)) return false;
 if(P.targets.indexOf(ch)>=0 && (P.engaged || _fxReleasing) && _fxPartHeard(ch)) return false;
 const live=chain._live||{}, rel=chain._relT||{};
 for(const k in live) if(live[k]) return false;
 for(const k in rel) if(rel[k]) return false;
 return true;
}
// Called after every apply. Busy: in now. Idle: out, once it has stayed idle
// for a moment — a send dragged through zero should not unplug and replug the
// chain on the way. A branch tail still ringing makes it look again later.
function _fxIdleCheck(ch){
 const chain=fxChains[ch]; if(!chain || !chain.byp || !chain.bus) return;
 if(!_fxChainIdle(ch, chain)){
  clearTimeout(chain._idleT); chain._idleT=null;
  if(!chain.active) _fxSetActive(chain, true);
  // Still settling (a tail, a release): look again when it may be done.
  const L=_fxEngSends(ch), P=_fxEngPad();
  if(chain.active && !(L.rev>0.0005 || L.dly>0.0005 || L.drv>0.0005 || L.lmode>0)
     && !_fxStatAny(ch) && !(P.engaged && P.targets.indexOf(ch)>=0)){
   chain._idleT=setTimeout(function(){ chain._idleT=null; _fxIdleCheck(ch); }, 1000);
  }
  return;
 }
 if(!chain.active || chain._idleT) return;
 chain._idleT=setTimeout(function(){
  chain._idleT=null;
  if(_fxChainIdle(ch, chain)) _fxSetActive(chain, false); else _fxIdleCheck(ch);
 }, 400);
}
function _fxGateBranch(chain, name, from, to, want, tail, retG){
 if(!from || !to) return;
 const L=chain._live, T=chain._relT, c=chain.ctx;
 if(want){
  if(T[name]){
   clearTimeout(T[name]); T[name]=null;
   // A return that had already started fading comes back up rather than
   // reconnecting at whatever level the fade had reached.
   if(retG!=null && L[name]){ try{ from.gain.setTargetAtTime(retG, c.currentTime, 0.03); }catch(e){} }
  }
  if(!L[name]){
   if(retG!=null){ try{ from.gain.value=retG; }catch(e){} }
   try{ from.connect(to); }catch(e){}
   L[name]=true;
  }
  return;
 }
 if(!L[name] || T[name]) return;             // already out, or already on its way
 T[name]=setTimeout(function(){
  T[name]=null;
  if(!L[name]) return;
  if(retG==null){ try{ from.disconnect(to); }catch(e){} L[name]=false; return; }
  try{ from.gain.setTargetAtTime(0, c.currentTime, 0.03); }catch(e){}
  T[name]=setTimeout(function(){
   T[name]=null;
   if(!L[name]) return;
   try{ from.disconnect(to); }catch(e){} L[name]=false;
  }, 140);
 }, Math.max(80, tail*1000));
}
// Built on first use, shared impulse, wired straight into the return the
// build left waiting.
function _fxNeedRev(chain){
 if(chain.rev) return true;
 const c=chain.ctx; if(!c) return false;
 try{
  const cv=c.createConvolver(); cv.buffer=_fxRoomIRShared(c, FX_REV_SEC);
  chain.revSend.connect(cv); cv.connect(chain.revRet);
  chain.rev=cv;
  return true;
 }catch(e){ return false; }
}
function fxApplyChannel(ch){
 const chain=fxChains[ch]; if(!chain) return;
 if(!chain.active && !_fxChainIdle(ch, chain)) _fxSetActive(chain, true);
 const c=chain.ctx, t=c.currentTime;
 // A setup or a Clear can change the mix without going through fxSetMix.
 _fxApplyMix(ch);
 // setTargetAtTime reaches ~95% in three time constants, so the tau is a
 // third of the release the user asked for.
 const P=_fxEngPad(), rel=_fxEngRelease();
 const S = _fxReleasing ? Math.max(0.02, rel/3) : 0.02;
 const v=k=>fxValue(ch,k);
 // What the native chain is told, taken from the very variables that set the
 // nodes below, so there is one decision and two places it lands.
 const nat={mix:_fxMix(ch,true), tau:S};

 // A ganged axis owns both the frequency and the Q of the filter it drives;
 // otherwise the separate cutoff/reso/hpf params do, exactly as before.
 const lpOn = _fxPadDriving(ch,'lpsweep');
 const hpOn = _fxPadDriving(ch,'hpsweep');
 const lpV = lpOn ? v('lpsweep') : v('cutoff');
 const hpV = hpOn ? v('hpsweep') : v('hpf');
 // With a Moog or MS-20 picked for the pad, a lowpass move on this channel
 // is the ladder's to make, and the biquads open right up so the two are not
 // stacked. Only while the pad is actually driving the lowpass here: at rest
 // the channel's own strip filter is back in charge, same as the sends.
 const padLad = P.flt>0 && !!(chain.worklet && chain.worklet.parameters.get('fltmode'))
   && (lpOn || _fxPadDriving(ch,'cutoff') || _fxPadDriving(ch,'reso'));
 const lpSweepHz=_fxFiltHz(lpV);
 const lpHz=padLad ? _fxFiltHz(1) : lpSweepHz, hpHz=_fxHpHz(hpV);
 // A Resonance knob held under an LP sweep sets the sweep's Q: the ganged
 // profile is the default, not something the knob cannot override.
 const resKnob=_fxStatOf(ch,'reso');
 const lpQamt = lpOn ? (resKnob!=null ? resKnob : _fxGangQ(lpV)) : v('reso');
 chain.filt.frequency.setTargetAtTime(lpHz, t, S);
 chain.filt.Q.setTargetAtTime(padLad ? 0.7 : 0.7 + lpQamt*28, t, S);
 chain.hp.frequency.setTargetAtTime(hpHz, t, S);
 if(chain.hp.Q) chain.hp.Q.setTargetAtTime(0.7 + (hpOn ? _fxGangQ(1-hpV) : 0)*20, t, S);
 nat.lpHz=lpHz; nat.lpQ=padLad ? 0.7 : 0.7 + lpQamt*28;
 nat.hpHz=hpHz; nat.hpQ=0.7 + (hpOn ? _fxGangQ(1-hpV) : 0)*20;
 // The second stage of each cascade tracks the first at a flat Q, so the pair
 // is 24dB/octave with one resonant peak rather than two.
 if(chain.filt2) chain.filt2.frequency.setTargetAtTime(lpHz, t, S);
 if(chain.hp2)   chain.hp2.frequency.setTargetAtTime(hpHz, t, S);

 // Drive goes fully wet at the top, with the saturator's own gain cancelled
 // the same way the master drive does it — measured off the curve rather than
 // guessed. Without this the axis was +2900% RMS at the top and peaked at
 // 1.40, i.e. it clipped: "louder" reading as "more effect".
 const drv=v('drive');
 const dcurve=_fxDriveCurve(drv);
 chain.shaper.curve=dcurve;
 const mk = (typeof _curveRmsGain==='function') ? _curveRmsGain(dcurve, 0.2) : 1;
 chain.drvWet.gain.setTargetAtTime(drv*(mk>0.001 ? 1/mk : 1), t, S);
 chain.drvDry.gain.setTargetAtTime(1-drv, t, S);
 nat.drvAmt=drv; nat.drvWet=drv*(mk>0.001 ? 1/mk : 1); nat.drvDry=1-drv;

 // Isolator is only in circuit when an axis is driving it — see the chain
 // comment on why it cannot simply sit there at unity.
 const isoOn = _fxPadDriving(ch,'iso');
 if(chain.isoWet){
  const g = isoOn ? _fxIsoGains(v('iso')) : {lo:1,mid:1,hi:1};
  chain.isoLoG.gain.setTargetAtTime(g.lo, t, S);
  chain.isoMidG.gain.setTargetAtTime(g.mid, t, S);
  chain.isoHiG.gain.setTargetAtTime(g.hi, t, S);
  chain.isoWet.gain.setTargetAtTime(isoOn?1:0, t, S);
  chain.isoDry.gain.setTargetAtTime(isoOn?0:1, t, S);
  nat.isoWet=isoOn?1:0; nat.isoDry=isoOn?0:1; nat.isoLo=g.lo; nat.isoMid=g.mid; nat.isoHi=g.hi;
 }

 // Talk filter: the two formants track one axis through the vowel table, so a
 // sweep walks a–e–ɛ–i–o–u rather than moving two unrelated peaks.
 const talkOn = _fxPadDriving(ch,'talk');
 if(chain.fmtWet){
  const tv = talkOn ? v('talk') : 0;
  if(talkOn && tv>0.001){
   const f = Math.min(FMT_VOWELS.length-1.001, tv*(FMT_VOWELS.length-1));
   const i0 = Math.floor(f), fr = f-i0;
   const a = FMT_VOWELS[i0], b2 = FMT_VOWELS[Math.min(FMT_VOWELS.length-1,i0+1)];
   chain.fmt1.frequency.setTargetAtTime(a[0]+(b2[0]-a[0])*fr, t, S);
   chain.fmt2.frequency.setTargetAtTime(a[1]+(b2[1]-a[1])*fr, t, S);
   nat.fmt1Hz=a[0]+(b2[0]-a[0])*fr; nat.fmt2Hz=a[1]+(b2[1]-a[1])*fr;
  }
  else {
   // Park them back where they started rather than leaving a swept vowel
   // frozen on a stage that is mixed out. Inaudible either way — but a graph
   // whose bypassed nodes still hold the last gesture's values is one you
   // cannot check by reading it, and that is how the Grain latch above hid.
   chain.fmt1.frequency.setTargetAtTime(FMT_VOWELS[0][0], t, S);
   chain.fmt2.frequency.setTargetAtTime(FMT_VOWELS[0][1], t, S);
   nat.fmt1Hz=FMT_VOWELS[0][0]; nat.fmt2Hz=FMT_VOWELS[0][1];
  }
  // Ramped in rather than switched, so arriving on a vowel is a move and not
  // a jump — and 0 leaves the stage bit-identical to absent.
  chain.fmtWet.gain.setTargetAtTime(talkOn?Math.min(1,tv*1.4):0, t, S);
  chain.fmtDry.gain.setTargetAtTime(talkOn?Math.max(0,1-tv*1.2):1, t, S);
  nat.fmtWet=talkOn?Math.min(1,tv*1.4):0; nat.fmtDry=talkOn?Math.max(0,1-tv*1.2):1;
 }

 // Rhythmic gate. The buffer runs free; the axis only picks which pattern the
 // loop points enclose and how deep it cuts.
 const gpOn = _fxPadDriving(ch,'gatepat');
 if(chain.gatePat){
  const gv = gpOn ? v('gatepat') : 0;
  if(gpOn && gv>0.001){
   const pi=_fxGatePatIdx(gv);
   const span=GATE_PAT_STEPS*GATE_STEP_SEC;
   chain.gatePat.loopStart = pi*span;
   chain.gatePat.loopEnd   = (pi+1)*span;
   // One loop of the buffer is one bar, whatever the tempo says a bar is.
   const bpm=_wp('transport.bpm')||100;
   const barSec=(60/bpm)*4;
   try{ chain.gatePat.playbackRate.setTargetAtTime(span/barSec, t, 0.05); }catch(e){}
   // The native chain runs the same pattern from its own table (native/
   // modsynth/mixfx.cpp), a bar of it per bar: its rate is bars per second.
   nat.gatePat=pi; nat.gatePatHz=1/barSec;
  }
  nat.gatePatAmt=gpOn?gv:0;
  // The pattern ADDS to gate.gain, so the base has to duck out of its way by
  // exactly as much as the pattern is contributing — otherwise a pattern at
  // full depth just adds gain on top of an already-open gate.
  chain.gatePatAmt.gain.setTargetAtTime(gpOn?gv:0, t, S);
 }
 chain.gate.gain.setTargetAtTime(v('gate') * (gpOn ? Math.max(0,1-v('gatepat')) : 1), t, S);
 // The same level the web node has as its own value; the pattern's share is
 // added on top natively (MFX_GATE_PAT_AMT), as the buffer adds to gate.gain.
 nat.gate=v('gate') * (gpOn ? Math.max(0,1-v('gatepat')) : 1);

 // Tremolo reaches full depth — at the top the signal is chopped to silence
 // between cycles, which is the point of it.
 const trm=v('tremolo');
 chain.tremDepth.gain.setTargetAtTime(trm*0.98, t, S);
 chain.trem.gain.setTargetAtTime(1-trm*0.98, t, S);
 chain.tremLfo.frequency.setTargetAtTime(Math.max(0.1, 1/Math.max(0.02,_fxDivSec(v('tremrate')))), t, S);
 nat.tremDepth=trm*0.98; nat.tremBase=1-trm*0.98; nat.tremHz=Math.max(0.1, 1/Math.max(0.02,_fxDivSec(v('tremrate'))));
 nat.pan=Math.max(-1,Math.min(1, v('pan')*2-1));
 // The strip's own EQ (not mõdFXY's): read from the mixer, whatever the pad is doing.
 Object.assign(nat, _eqNat(_mixEqOf(ch)));

 if(chain.pan) chain.pan.pan.setTargetAtTime(Math.max(-1,Math.min(1, v('pan')*2-1)), t, S);

 const rng=v('ringmod');
 chain.ringOsc.frequency.setTargetAtTime(_fxRingHz(rng), t, S);
 chain.ringAmt.gain.setTargetAtTime(rng<=0.001?0:1, t, S);
 chain.ringDry.gain.setTargetAtTime(rng<=0.001?1:0, t, S);
 nat.ringHz=_fxRingHz(rng); nat.ringWet=rng<=0.001?0:1; nat.ringDry=rng<=0.001?1:0;

 // Delay and reverb are wet/dry, not sends bolted onto a full dry signal.
 // At the top of either axis the dry drops to 12%, so "all the way up" sounds
 // like all the way up. Feedback reaches 0.95, which is where a dub delay
 // actually lives.
 const dlyAmt=v('delay'), revAmt=v('reverb');
 chain.dlySend.gain.setTargetAtTime(dlyAmt*1.15, t, S);
 chain.dly.delayTime.setTargetAtTime(Math.min(3.9,_fxDivSec(v('dtime'))), t, S);
 // A send turned all the way down is off. The feedback used to stay up, so the
 // echoes already in the line went on repeating — at a long delay time, for
 // seconds — and turning the knob to zero read as "the delay will not turn
 // off" (reported on the Sampler channel). With the send at zero the loop is
 // emptied too: what is already in flight plays once, and nothing repeats.
 chain.dlyFb.gain.setTargetAtTime(dlyAmt>0.0005 ? Math.min(0.95, v('feedback')*0.95) : 0, t, S);
 chain.revSend.gain.setTargetAtTime(revAmt*1.25, t, S);
 const wet=Math.max(dlyAmt, revAmt);
 if(chain.dry) chain.dry.gain.setTargetAtTime(1-0.88*wet, t, S);
 nat.dlySend=dlyAmt*1.15; nat.dlyTime=Math.min(3.9,_fxDivSec(v('dtime')));
 nat.dlyFb=dlyAmt>0.0005 ? Math.min(0.95, v('feedback')*0.95) : 0;
 nat.revSend=revAmt*1.25; nat.dry=1-0.88*wet;

 if(chain.worklet){
  const pr=chain.worklet.parameters;
  const st=v('stutter'), rv=v('reverse');
  // The slice length is expressed as a fraction of the 4s ring the processor
  // holds, so a musical division maps straight onto it.
  pr.get('stutter').setValueAtTime(st<=0.001?0:Math.min(0.99,_fxDivSec(st)/4), t);
  pr.get('reverse').setValueAtTime(rv<=0.001?0:Math.min(0.99,_fxDivSec(rv)/4), t);
  pr.get('warp').setValueAtTime(_fxWarpRate(v('warp')), t);
  pr.get('crush').setValueAtTime(v('crush'), t);
  nat.stutter=st<=0.001?0:Math.min(0.99,_fxDivSec(st)/4); nat.reverse=rv<=0.001?0:Math.min(0.99,_fxDivSec(rv)/4);
  nat.warp=_fxWarpRate(v('warp')); nat.crush=v('crush');
  if(pr.get('fltmode')){
   // The channel's own filter is the floor; an engaged pad axis overrides it
   // on the channels the pad is pointed at, exactly as the sends behave.
   const L=_fxEngSends(ch);
   let padLadDrv=0;
   if(padLad){
    // The same frequency the biquad would have gone to, re-expressed on the
    // ladder's 20Hz·900^x travel, so switching character does not move the
    // sweep. The ganged resonance profile is scaled to stay under the
    // ladder's own self-oscillation (k≈4 Moog, ≈2 MS-20).
    // Resonance reaches the whole travel now, self-oscillation included: it was
    // held to 0.95 and a ganged 0.72, which kept both filters politely under
    // the point where they sing. Past ~0.87 is the scream; the clip in each
    // feedback path keeps it steady.
    const ladRes = lpOn ? (resKnob!=null ? resKnob : _fxLadGang(lpV)) : v('reso');
    pr.get('fltmode').setValueAtTime(P.flt, t);
    pr.get('fltcut').setValueAtTime(Math.max(0,Math.min(1,Math.log(lpSweepHz/20)/Math.log(900))), t);
    pr.get('fltres').setValueAtTime(ladRes, t);
    nat.fltmode=P.flt; nat.fltcut=Math.max(0,Math.min(1,Math.log(lpSweepHz/20)/Math.log(900))); nat.fltres=ladRes;
    // A resonant filter into a clean input is a sine at the cutoff; into a
    // pushed one it is a voice. The drive follows the resonance, so the more it
    // rings the harder the input is hit, unless Ladder drive asks for more.
    padLadDrv = 0.3*ladRes;
   } else {
    // The part's own filter only runs while it plays a synth voice.
    pr.get('fltmode').setValueAtTime(_fxEngFilterApplies(ch) ? (L.lmode||0) : 0, t);
    pr.get('fltcut').setValueAtTime(_fxPadDriving(ch,'ladder') ? v('ladder') : (L.lcut==null?1:L.lcut), t);
    pr.get('fltres').setValueAtTime(_fxPadDriving(ch,'ladres') ? v('ladres') : (L.lres||0), t);
    nat.fltmode=_fxEngFilterApplies(ch) ? (L.lmode||0) : 0; nat.fltcut=_fxPadDriving(ch,'ladder') ? v('ladder') : (L.lcut==null?1:L.lcut); nat.fltres=_fxPadDriving(ch,'ladres') ? v('ladres') : (L.lres||0);
   }
   const ldrv=Math.max(_fxPadDriving(ch,'laddrv') ? v('laddrv') : (L.ldrv||0), padLadDrv);
   pr.get('fltdrv').setValueAtTime(ldrv, t);
   nat.fltdrv=ldrv;
  }
  if(pr.get('srate')){ pr.get('srate').setValueAtTime(v('srate'), t); nat.srate=v('srate'); }
  if(pr.get('grain')){
   // Cycle length in seconds, so the worklet does not need the tempo. Zero at
   // the bottom of the axis like stutter and reverse, which is what the
   // readout has always claimed ("off") and what the audio now does: the
   // Math.max floor used to guarantee a non-zero cycle, so the one value that
   // should have switched grain off was the one that could not.
   const gv = _fxPadDriving(ch,'grain') ? v('grain') : 0;
   pr.get('grain').setValueAtTime(gv<=0.001 ? 0 : Math.max(0.01,_fxDivSec(gv)), t);
   pr.get('grainlen').setValueAtTime(v('grainlen'), t);
   nat.grain=gv<=0.001 ? 0 : Math.max(0.01,_fxDivSec(gv)); nat.grainlen=v('grainlen');
  }
 }

 // ── Which branches are earning their keep ────────────────────────────
 // Last, because every gain above has just been pointed at its new target and
 // a branch coming back should already be ramping before its edge lands.
 // Every wait allows for the release ramp finishing first: setTargetAtTime
 // approaches its target and never arrives, so cutting an edge the moment the
 // number reaches zero would truncate the glide and click.
 // Three time constants of the release glide is 95%, which still leaves a
 // -30dB step at the moment the edge goes. Nine is -78dB, i.e. nothing.
 const settle=Math.max(0.5, rel*3+0.2);
 const revWant=revAmt>0.0005;
 if(revWant) _fxNeedRev(chain);
 _fxGateBranch(chain,'rev',chain.revRet,chain.wet, revWant && !!chain.rev,
               settle+FX_REV_SEC+0.2, FX_REV_RET);
 // A dub delay at 0.95 feedback takes forty repeats to fall out of earshot,
 // and the repeat length is itself a parameter, so the wait is computed from
 // both rather than guessed at.
 const fbv=Math.min(0.95, v('feedback')*0.95);
 const reps=fbv<=0.02 ? 2 : Math.min(40, Math.log(0.002)/Math.log(fbv));
 _fxGateBranch(chain,'dly',chain.dlyRet,chain.wet, dlyAmt>0.0005,
               Math.min(14, Math.min(3.9,_fxDivSec(v('dtime')))*reps+0.3+settle), 1);
 _fxGateBranch(chain,'drv',chain.drvWet,chain.postDrive, drv>0.0005, settle+0.08);
 _fxGateBranch(chain,'iso',chain.isoWet,chain.postIso,  isoOn,          settle+0.08);
 _fxGateBranch(chain,'fmt',chain.fmtWet,chain.postFmt,  talkOn,         settle+0.08);
 _fxGateBranch(chain,'ring',chain.ringAmt,chain.postRing, rng>0.001,    settle+0.08);
 _fxIdleCheck(ch);
 if(MODNAT.attached[ch]){ nat.active=chain.active?1:0; _modNativeMfxSync(ch, nat); }
}

function fxApplyAll(){ FX_CHANNELS.forEach(fxApplyChannel); }
function _fxMix(ch, eng){
 var L=eng ? _fxEngSends(ch) : fxSends[ch]; var m=L && L.mix;
 return (m==null || !isFinite(m)) ? 1 : Math.max(0, Math.min(1, m));
}
function _fxApplyMix(ch){
 var chain=fxChains[ch]; if(!chain || !chain.wet) return;
 var t=chain.ctx.currentTime, m=_fxMix(ch, true);
 chain.wet.gain.setTargetAtTime(m, t, 0.015);
 // Only while the chain is in: out of it, byp is the whole signal at 1.
 if(chain.active && chain.byp){ chain.byp.gain.cancelScheduledValues(t); chain.byp.gain.setTargetAtTime(1-m, t, 0.015); }
}
function _webFxState(prev, F){
 const P0=(prev && prev.pad) || _FX_PAD_IDLE, P=(F && F.pad) || _FX_PAD_IDLE;
 const S0=(prev && prev.sends) || {}, S=(F && F.sends) || {};
 // The release tail is the engine's: it starts when the pad is let go by a
 // lift (tail), lasts the release, and the next apply after it is back to
 // normal smoothing. The timer is not cancelled by a re-touch, as it never was.
 if(P.engaged) _fxReleasing=false;
 else if(P0.engaged){
  const rel=_fxEngRelease();
  _fxReleasing = !!P.tail && rel>0.02;
  if(_fxReleasing) setTimeout(()=>{ _fxReleasing=false; }, Math.round(rel*1000)+40);
 }
 const J=JSON.stringify;
 const padRest=p=>J([p.engaged, p.x, p.y, p.targets, p.flt]);
 const changed=FX_CHANNELS.filter(ch=>J(S0[ch]||null)!==J(S[ch]||null));
 // A synth filter asked for on a part whose chain is not built yet (the
 // melody sequencer builds its bus the first time it plays): inserting is
 // idempotent, and applies every chain when it is done.
 const want=changed.filter(ch=>{
  const a=S0[ch]||{}, b=S[ch]||{};
  return !fxChains[ch] && (a.lmode!==b.lmode || a.lcut!==b.lcut || a.lres!==b.lres || a.ldrv!==b.ldrv);
 });
 if(want.length) fxInsertAll();
 if(padRest(P0)!==padRest(P) || J(prev && prev.stat)!==J(F && F.stat)){ fxApplyAll(); return; }
 const list=(J(P0.pos)!==J(P.pos)) ? P.targets.slice() : [];
 changed.forEach(ch=>{ if(list.indexOf(ch)<0) list.push(ch); });
 list.forEach(fxApplyChannel);
}

// ═══ patches ═══
const FX_FACTORY_PRESETS = [
 {name:'Filter Sweep', x:'cutoff',  y:'reso',    t:['drum','bass']},
 {name:'Tape Stop',    x:'warp',    y:'cutoff',  t:['drum','bass','chord','arp','mel','melgen']},
 {name:'Beat Repeat',  x:'stutter', y:'cutoff',  t:['drum']},
 {name:'Dub Delay',    x:'delay',   y:'feedback',t:['chord','arp']},
 // Time against amount — the Kaoss pad's most-used pairing by a distance.
 {name:'Delay Throw',  x:'dtime',   y:'delay',   t:['chord','arp','mel','melgen']},
 {name:'Filter Gate',  x:'lpsweep', y:'gate',    t:['drum','bass','chord']},
 {name:'HP Riser',     x:'hpsweep', y:'reverb',  t:['chord','arp','mel']},
 // The isolator is the one that turns a full mix into a part of itself.
 {name:'Isolator',    x:'iso',     y:'drive',   t:['drum','bass','chord','arp','mel','melgen']},
 {name:'Iso Delay',   x:'iso',     y:'delay',   t:['drum','chord','arp']},
 {name:'Decimator',   x:'srate',   y:'crush',   t:['drum','bass','chord']},
 {name:'Audio Gate',  x:'gatepat', y:'lpsweep', t:['chord','arp','mel','melgen']},
 {name:'Gate & Verb', x:'gatepat', y:'reverb',  t:['chord','arp']},
 {name:'Grain',       x:'grain',   y:'grainlen',t:['chord','arp','mel','melgen']},
 {name:'Talk Box',    x:'talk',    y:'drive',   t:['chord','arp','mel']},
 // ── Sample patches. These need a clip on the pad (its ◈ Sample button);
 // without one the pad has nothing to move a read head through.
 {name:'Sample Scrub',  x:'smpscan',    y:'smppitch', t:['sampler']},
 {name:'Time Stretch',  x:'smpstretch', y:'smppitch', t:['sampler']},
 {name:'Reverse Sweep', x:'smpstretch', y:'lpsweep',  t:['sampler']},
 {name:'Grain Freeze',  x:'smpsize',    y:'smpstretch',t:['sampler']},
 {name:'Stutter Loop',  x:'smpwin',     y:'smpscan',  t:['sampler']},
 {name:'Glitch Grain',  x:'smpsize',    y:'smpwin',   t:['sampler']},
 {name:'Lo-Fi',        x:'crush',   y:'hpf',     t:['drum','bass']},
 {name:'Riser',        x:'hpf',     y:'reverb',  t:['chord','arp','mel']},
 {name:'Wobble',       x:'tremrate',y:'tremolo', t:['bass']},
 {name:'Ring Wash',    x:'ringmod', y:'reverb',  t:['mel','melgen']},
 {name:'Filter · Echo',x:'cutoff',  y:'delay',   t:FX_CHANNELS.slice()}
];

// ─────────────────────────────────────────────────────────────────────────────
function fxInsertAll(){
 if(fxChains.main) return;
 const chain = fxBuildChain(ctx, 'main');
 input.connect(chain.io); input.connect(chain.byp);
 chain.bus = input;
 fxApplyAll();
}
// No chain acts on Width: in mõdRïff it is a name with nothing behind it.
delete FX_PARAMS.width;
// In mõdRïff a part's own filter setting switches the ladder in. Nothing else does here, so an
// effect on the ladder brings it: the one chosen for the pad, or Ladder (as padfx.cpp does).
function ladderIn(F){
 if(F.sends && F.sends.main && ['ladder','ladres','laddrv'].some(function(k){ return _fxPadDriving('main', k); })) F.sends.main.lmode = Math.max(1, F.pad.flt || 0);
}
return {
 PARAMS: FX_PARAMS, DIVS: FX_DIVS, PRESETS: FX_FACTORY_PRESETS,
 ready: function(){ return fxEnsureWorklet(ctx).then(function(){ fxInsertAll(); return _fxWorkletReady; }); },
 chain: function(){ return fxChains.main; },
 // F: {sends:{main:{…}}, pad:{x,y,targets,engaged,tail,pos,flt}, stat:[{k,v}], release}, as mõdRïff's _fxAppState.
 state: function(F){ const prev = store['fx.modfx']; store['fx.modfx'] = JSON.parse(JSON.stringify(F)); ladderIn(store['fx.modfx']); if(fxChains.main) _webFxState(prev, store['fx.modfx']); },
 tempo: function(bpm){ store['transport.bpm'] = bpm; if(fxChains.main) fxApplyAll(); }
};
};
