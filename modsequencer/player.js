/* Adapted from modRiff's Digital 1 (LIN) kit, sqTn and sqNs. No samples. */
function createPlayer(status) {
  let ctx, out, noise, timer, start, thru, tempo, project, running=false, seed, generation=0, clock, shift=0;
  const mux=window.ModMux.open(), output=window.ModMux.midiOutput(status);
  // A worker keeps pumping if a silent MIDI-only tab loses focus. Events are
  // still dated on the audio clock. Fall back if the site blocks blob workers.
  const horizon=.15;
  let worker;
  function tick(){
    if (!worker) {
      try {
        const url=URL.createObjectURL(new Blob(['onmessage=e=>{clearInterval(self.clock);if(e.data)self.clock=setInterval(()=>postMessage(1),20)}'],{type:'text/javascript'}));
        worker=new Worker(url);URL.revokeObjectURL(url);
        worker.onmessage=pump;
        worker.onerror=()=>{worker.terminate();worker=null;if(running)timer=setInterval(pump,20)};
      } catch {}
    }
    if(worker)worker.postMessage(true);else timer=setInterval(pump,20);
  }
  function ready(){
    if(!ctx){
      ctx=new AudioContext({latencyHint:'interactive'});clock=window.ModMux.clock(ctx);
      noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate);
      const a=noise.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
    }
    if(ctx.state!=='running')ctx.resume();
    if(!out){
      out=ctx.createGain();out.gain.value=.45;
      const limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-8;limiter.ratio.value=12;
      out.connect(limiter).connect(ctx.destination);
    }
  }
  function sound(h,t,seconds){
    // Keep Digital 1's natural envelopes at the default setting.
    const scale=h.noteLength==null?1:h.noteLength/78;
    const v=h.v/127, mult=2**((h.key-(Step.roots[h.d]||69))/12);
    function envelope(source,dur,level,filter,attack=0){
      dur=Math.max(.002,dur*scale);
      const g=ctx.createGain(),gain=g.gain;
      if(attack){gain.setValueAtTime(0,t);gain.linearRampToValueAtTime(level,t+attack)}
      else gain.setValueAtTime(level,t);
      gain.exponentialRampToValueAtTime(.0001,t+dur);
      (filter?source.connect(filter):source).connect(g).connect(out);
      source.start(t);source.stop(t+dur+.012);
    }
    function tone(freq,dur,level,type='sine',end){
      const o=ctx.createOscillator();o.type=type;o.frequency.setValueAtTime(freq*mult,t);
      if(end)o.frequency.exponentialRampToValueAtTime(end*mult,t+Math.max(.002,dur*scale));
      envelope(o,dur,level);
    }
    function hiss(dur,freq,level){
      const s=ctx.createBufferSource(),f=ctx.createBiquadFilter();s.buffer=noise;s.loop=true;
      f.type='bandpass';f.frequency.value=Math.min(ctx.sampleRate*.45,freq*mult);f.Q.value=1.2;
      envelope(s,dur,level,f);
    }
    switch(h.d){
      case 0:tone(60,.36,1.3*v,'sine',.15);hiss(.04,200,.5*v);break;
      case 1:hiss(.16,2000,.9*v);tone(300,.04,.8*v,'square');break;
      case 2:hiss(.024,12000,.76*v);break;
      case 3:hiss(.46,9000,.62*v);tone(8500,.32,.14*v,'sawtooth');break;
      case 4:tone(600,.06,.4*v,'sine',.1);hiss(.04,1500,.3*v);break;
      case 5:tone(400,.13,.8*v,'sine',.5);hiss(.04,1500,.3*v);break;
      default:{
        const o=ctx.createOscillator(),g=ctx.createGain();o.type='triangle';o.frequency.value=440*mult;
        g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(.47*v,t+.003);
        g.gain.setTargetAtTime(.22*v,t+.003,.08);g.gain.setTargetAtTime(0,t+Math.max(.004,seconds),.018);
        o.connect(g).connect(out);o.start(t);o.stop(t+seconds+.13);
      }
    }
  }
  function send(h,t,seconds){
    const at=clock.toPerf(t),now=performance.now();
    if(h.l.out==='local')sound(h,t,seconds);
    if(h.l.out==='sinth')mux?.note('sinth',h.key,h.v/127,h.l.ch,Math.max(0,at-now),seconds*1000);
    if(h.l.out==='midi')output.note(h.key,h.v,h.l.ch,Math.max(now,at+shift),seconds*1000);
  }
  function beat(){return running?(ctx.currentTime-start)*tempo/60:0}
  function pump(){
    if(!running)return;
    clock.sample();
    if(tempo!==project.bpm){
      start=ctx.currentTime-beat()*60/project.bpm; tempo=project.bpm;
    }
    const next=beat()+horizon*tempo/60;
    thru=Math.max(thru,beat()-.025*tempo/60);
    if(next<=thru)return;
    for(const h of Step.events(project,thru,next,seed)){
      const t=start+h.at*60/tempo;
      send(h,Math.max(ctx.currentTime,t),h.gate*60/tempo);
    }
    output.release(performance.now()+horizon*1000-1); thru=next;
  }
  function stop(all){
    generation++; running=false;clearInterval(timer);worker?.postMessage(false);mux?.stop();
    if(out){
      const old=out;out=null;old.gain.setTargetAtTime(0,ctx.currentTime,.004);
      setTimeout(()=>old.disconnect(),50);
    }
    output.panic(all===true);
  }
  async function play(p){
    stop();ready();const g=generation;await ctx.resume();await clock.settle();if(g!==generation)return;
    running=true;project=p;tempo=p.bpm;
    // Room for an early MIDI offset, and for what a Stop could not call back.
    start=Math.max(ctx.currentTime+.06+Math.max(0,-shift)/1000,output.quiet?clock.toAudio(output.quiet)+.005:0);thru=0;
    seed=Math.floor(Math.random()*2147483647);tick();pump();
  }
  const midi=output.connect;
  window.addEventListener('pagehide',()=>stop());
  return {play,stop,beat,midi,use(p){project=p},set shift(ms){shift=ms},preview(d,key){ready();sound({d,key,v:90},ctx.currentTime,.16)},
    select(id){stop();output.select(id)},get playing(){return running},get midiPort(){return output.port},
    get connected(){return mux?.active('sinth')},get seed(){return seed??0}};
}
