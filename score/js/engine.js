/* ═══════════════════════════════════════════════════════
   mõdStäff's sound inside its app: the app's own engine plays the band (modriff repo,
   native/modsynth/scorecore), so other apps' music goes on beside it. This is the part of
   Tone.js that the page uses, under Tone's own name, with the engine making the sound; the
   recordings are still decoded here. On the web this file does nothing. If the engine does
   not start, the real Tone comes back and the page plays for itself, as on the web.
   Loaded after audio.js, which makes no instrument before it is asked for one.
   ═══════════════════════════════════════════════════════ */
(function(){
  'use strict';
  const C=window.Capacitor, web=window.Tone;
  if(window.__modApp!=='modstaff'||!C||!C.nativePromise) return;
  const call=(method,args)=>C.nativePromise('ModEngine',method,args||{});
  const warn=e=>console.warn('mõdStäff sound',e&&e.message||e);
  function audioSession(type){ try{ if(navigator.audioSession) navigator.audioSession.type=type; }catch(e){ warn(e); } }
  audioSession('ambient');   // the page itself is silent: leave other apps' music alone

  let rate=48000, batch=[], ids=0;
  const up=call('start').then(r=>{
    rate=r&&r.sampleRate||rate;
    // The band has its own limiter; the engine's master passes it on as it is.
    [[0,1],[1,0],[2,1],[3,0],[4,1],[5,0],[8,0]].forEach(([i,v])=>queue({t:'master',i,v}));
    return true;
  }).catch(e=>{
    warn(e);
    audioSession('playback');   // heard with the ring switch on silent, as a music app should be
    transport.stop(); window.Tone=web;
    // audio.js makes them again with the real Tone.
    [_samplerCache,_drumCache].forEach(o=>Object.keys(o).forEach(k=>delete o[k]));
    _drumset=_clickSynth=_masterBus=null;
    return false;
  });
  function queue(m){
    m.part=0;
    if(batch.push(m)===1) up.then(ok=>{ const msgs=batch; batch=[]; if(ok) call('post',{msgs}).catch(warn); });
  }
  const now=()=>performance.now()/1000;
  const OP={note:0,drum:1,letGo:2};                               // ScoreOp, scorecore.h
  function ask(op,time,v,id){
    const ahead=(time==null?0:time-now()), m={t:'score',i:op,v,id};
    if(ahead>0){ m.atRel=Math.round(ahead*rate); m.ts=Date.now(); }
    queue(m);
  }

  // ── Pitches: a MIDI number, or a name as audio.js writes them ('C1', 'A#2') ──
  const STEP={C:0,D:2,E:4,F:5,G:7,A:9,B:11};
  function midi(n){
    if(typeof n==='number') return n;
    const [,s,acc,oct]=/^([A-G])(#|b)?(-?\d+)$/.exec(n);
    return STEP[s]+(acc==='#'?1:acc==='b'?-1:0)+12*(+oct+1);
  }
  const hz=n=>440*2**((midi(n)-69)/12), level=db=>10**((db||0)/20);

  // ── The clock that calls back a little early, with the exact moment ──
  const AHEAD=.1, PAUSED=.6;
  const transport={
    bpm:{value:120}, loop:false, loopStart:0, loopEnd:0,
    events:[], line:[], origin:0, timer:0, seen:0,
    get seconds(){
      if(!this.timer) return 0;
      const s=now()-this.origin;
      return s>=0?s:this.loop&&this.looped?s+this.loopEnd:0;      // the next time round is already being asked for
    },
    schedule(cb,at){ return this.scheduleRepeat(cb,0,at); },
    scheduleRepeat(cb,every,at){
      const e={id:++ids,cb,every,at:typeof at==='string'?this.seconds+parseFloat(at.slice(1)):at||0};
      this.events.push(e);
      if(this.timer) this.wait(e);
      return e.id;
    },
    wait(e){ let i=this.line.length; while(i&&this.line[i-1].at>e.at) i--; this.line.splice(i,0,e); },
    round(){ this.line=this.events.slice().sort((a,b)=>a.at-b.at); },   // sort keeps the order of equals
    clear(id){ const keep=e=>e.id!==id; this.events=this.events.filter(keep); this.line=this.line.filter(keep); },
    cancel(){ this.events=[]; this.line=[]; },
    start(){
      if(this.timer) return;
      this.origin=now()+AHEAD; this.seen=now(); this.looped=false; this.round();
      this.timer=setInterval(()=>this.pump(),25); this.pump();
    },
    stop(){ clearInterval(this.timer); this.timer=0; this.line=[]; },
    pump(){
      const t=now();
      if(t-this.seen>PAUSED) this.origin+=t-this.seen;             // the app was away: go on from there, not all at once
      this.seen=t;
      while(this.timer){
        const e=this.line[0], end=this.loop?this.loopEnd:Infinity;
        const at=this.origin+Math.min(e?e.at:Infinity,end);
        if(at>t+AHEAD) return;
        if(!e||e.at>=end-1e-6){ this.origin+=end; this.looped=true; this.round(); continue; }
        this.line.shift();
        if(e.every) this.wait(Object.assign({},e,{at:e.at+e.every}));
        try{ e.cb(at); }catch(x){ warn(x); }
      }
    },
  };

  // ── The recordings, one at a time: each is megabytes ──
  let line=up, sets=0;
  function pack(bytes){ let s=''; for(let i=0;i<bytes.length;i+=0x8000) s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000)); return btoa(s); }
  async function load(set,key,url){
    if(!await up) return;
    // In the app a sound file answers with status 0, not 200, although all of it arrives (Capacitor's file handler).
    // Taking that for a failure left every instrument silent. A missing file still fails, when it is decoded.
    const r=await fetch(url); if(!r.ok&&r.status!==0) throw new Error(url+' '+r.status);
    const buf=await new OfflineAudioContext(2,1,rate).decodeAudioData(await r.arrayBuffer());
    const a=buf.getChannelData(0), b=buf.getChannelData(buf.numberOfChannels>1?1:0), n=buf.length;
    let top=1; for(let i=0;i<n;i++) top=Math.max(top,Math.abs(a[i]),Math.abs(b[i]));
    const s=new Int16Array(n*2), k=32767/top;
    for(let i=0;i<n;i++){ s[i*2]=Math.round(a[i]*k); s[i*2+1]=Math.round(b[i]*k); }
    await call('scoreLoad',{set,key,rate:buf.sampleRate,gain:top*32768/32767,data:pack(new Uint8Array(s.buffer))});
  }

  class Node{ connect(to){ this.to=to; return this; } toDestination(){ return this; } }
  class Sampler extends Node{
    constructor(o){
      super();
      this.set=sets++; this.loaded=false; this.release=o.release; this.gain=level(o.volume);
      let got=0;
      Object.keys(o.urls).forEach(name=>{ line=line.then(()=>load(this.set,midi(name),o.baseUrl+o.urls[name])).then(()=>{ got++; },warn); });
      // One missing recording is covered by its neighbours; none at all is a set that failed.
      line=line.then(()=>{ if(got){ this.loaded=true; o.onload&&o.onload(); } else if(o.onerror) o.onerror(new Error('no recordings')); });
    }
    triggerAttackRelease(notes,dur,time,vel=1){ [].concat(notes).forEach(n=>ask(OP.note,time,[this.set,midi(n),dur,vel,this.gain,this.release],++ids)); }
    releaseAll(){ ask(OP.letGo,null,[]); }
  }
  // Every drum fades to nothing after its stroke (sustain 0 in audio.js), which is all the engine's drums do.
  class Drum extends Node{
    constructor(o){ super(); this.o=o; this.e=o.envelope; this.id=++ids; this.gain=level(o.volume); }
    hit(freq,dur,time,vel=1,id=this.id,decay=this.e.decay){
      ask(OP.drum,time,[freq,this.o.octaves||1,this.o.pitchDecay||0,this.e.attack,decay,this.e.release,dur,vel,this.gain,this.to&&this.to.highpass||0],id);
    }
  }
  class MembraneSynth extends Drum{ triggerAttackRelease(n,dur,time,vel){ this.hit(hz(n),dur,time,vel); } }
  class NoiseSynth extends Drum{ triggerAttackRelease(dur,time,vel){ this.hit(0,dur,time,vel); } }
  // Only heard if a set of recordings fails to load: plain tones, any number at once.
  class PolySynth extends Drum{
    constructor(voice,o){ super(o); }
    triggerAttackRelease(notes,dur,time,vel){ [].concat(notes).forEach(n=>this.hit(hz(n),dur,time,vel,++ids,Math.max(dur*2,this.e.decay))); }
    releaseAll(){ ask(OP.letGo,null,[]); }
  }
  class Filter extends Node{ constructor(freq){ super(); this.highpass=freq; } }

  window.Tone={
    start:()=>up, now, loaded:()=>line, getTransport:()=>transport, Transport:transport,
    Frequency:n=>({toNote:()=>n}),
    Limiter:Node, Filter, Sampler, MembraneSynth, NoiseSynth, PolySynth, Synth:null,
  };
})();
