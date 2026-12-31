// Same-origin, opt-in note transport. Each message has a finite duration,
// including when the sender closes. Times use the shared epoch in ms.
(function (root) {
  'use strict';
  const channel = 'mod-suite.notes.v1';
  const now = () => performance.timeOrigin + performance.now();
  function open(receive) {
    // A portable build pairs its own embedded frames with a private MessageChannel.
    if (!root.modSequencerPort && (!root.BroadcastChannel || location.origin === 'null')) return null;
    let port;
    try { port = root.modSequencerPort || new BroadcastChannel(channel); } catch { return null; }
    const id = Math.random().toString(36).slice(2), peers = new Map();
    const send = data => port.postMessage({ ...data, id });
    const announce = () => send({ type: 'ready', target: receive.target });
    port.onmessage = ({ data: m }) => {
      if (!m || typeof m.id !== 'string') return;
      if (m.type === 'ready') peers.set(m.id, { target: m.target, time: now() });
      if (m.type === 'bye') peers.delete(m.id);
      if (!receive) return;
      if (m.type === 'query') announce();
      if ((m.type === 'stop' || m.type === 'bye') && receive.stop) receive.stop(m.id);
      if (m.type !== 'note' || m.target !== receive.target) return;
      const delay = m.at - now();
      if (Number.isInteger(m.key) && m.key >= 0 && m.key < 128 &&
          Number.isInteger(m.channel) && m.channel >= 1 && m.channel <= 16 &&
          Number.isFinite(m.velocity) && m.velocity > 0 && m.velocity <= 1 &&
          Number.isFinite(m.ms) && m.ms > 0 && m.ms <= 20000 &&
          delay >= -80 && delay < 1000) receive.play(m, Math.max(0, delay));
    };
    if (receive) announce(); else send({ type: 'query' });
    const timer = receive ? setInterval(announce, 1500) : 0;
    return {
      active(target) {
        for (const [id, p] of peers) if (now() - p.time > 5300) peers.delete(id);
        return [...peers.values()].some(p => p.target === target);
      },
      note(target, key, velocity, channel, delay, ms) {
        send({ type: 'note', target, key, velocity, channel, at: now() + delay, ms });
      },
      stop() { send({ type: 'stop' }); },
      close() { clearInterval(timer); send({ type: 'bye' }); if (root.modSequencerPort) port.onmessage = null; else port.close(); }
    };
  }
  // One owner per Web MIDI connection. Expose the same finite-note API
  // as a peer route, translated into channel messages on a selected port.
  function midiOutput(status){
    let access=null,port=null;
    const pending=new Map(),touched=new Set();
    function panic(){
      // clear also discards queued note-offs. Follow it with explicit offs
      // only for notes this sender touched, leaving unrelated channels alone.
      const old=port;
      if(old){
        try{old.clear?.()}catch{}
        for(const k of touched)try{old.send([128+(k>>7),k&127,0])}catch{}
      }
      pending.clear();touched.clear();
    }
    function lost(){
      panic();port=null;
      status('MIDI output lost. Reconnect in Routing.');
    }
    function release(until){
      if(!port)return;
      for(const [k,e] of pending)if(e.end<=until){
        try{port.send([128+(k>>7),k&127,0],e.end)}
        catch{lost();return}
        pending.delete(k);
      }
    }
    function note(key,v,ch,at,ms){
      if(!port||!Number.isInteger(key)||key<0||key>127||
          !Number.isInteger(v)||v<1||v>127||!Number.isInteger(ch)||ch<1||ch>16||
          !Number.isFinite(at)||!Number.isFinite(ms)||ms<=0)return;
      const k=(ch-1)*128+key;
      release(at);
      if(!port)return;
      try{
        // Re-articulate the same channel/pitch. Its older gate must not end
        // the new note. Equal pitches on different channels are independent.
        if(pending.has(k))port.send([128+ch-1,key,0],at);
        port.send([144+ch-1,key,v],at);
        pending.set(k,{end:at+ms});touched.add(k);
      }catch{lost()}
    }
    async function connect(update){
      if(!navigator.requestMIDIAccess)throw Error('Web MIDI unavailable. Try Chrome on Mac.');
      if(!access)access=await navigator.requestMIDIAccess({sysex:false});
      access.onstatechange=()=>{
        if(port&&(port.state==='disconnected'||access.outputs.get(port.id)!==port))lost();
        update([...access.outputs.values()].filter(o=>o.state!=='disconnected'),port?.id);
      };
      access.onstatechange();
    }
    function select(id){
      panic();const next=access?.outputs.get(id);
      port=next&&next.state!=='disconnected'?next:null;
    }
    return {connect,select,panic,note,release,get port(){return port}};
  }
  root.ModMux = { open, midiOutput };
})(window);
