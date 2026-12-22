/* ═══════════════════════════════════════════════════════
   mõdStäff inside its iPhone, iPad and Mac app (modriff repo, ios/apps/modstaff).
   On the web this returns at once. A web view has no Web MIDI, no downloads and no print
   dialog, so in the app those go to the system instead: CoreMIDI, the share sheet and the
   system's own print sheet. It also opens MIDI and MusicXML files sent to the app from Files,
   Mail or AirDrop. Plugins are called by name (ModShell). Loaded after io.js, whose
   deliverFile() and printDocument() it replaces, and before boot.js, which asks for MIDI.
   ═══════════════════════════════════════════════════════ */
(function(){
  'use strict';
  const C=window.Capacitor;
  if(window.__modApp!=='modstaff'||!C||!C.nativePromise) return;
  const call=(plugin,method,args)=>C.nativePromise(plugin,method,args||{});
  const warn=e=>console.warn('mõdStäff native',e&&e.message||e);

  // Heard with the ring switch on silent, as a music app should be.
  try{ if(navigator.audioSession) navigator.audioSession.type='playback'; }catch(e){}

  // ── Files out ──
  function base64(blob){
    return new Promise((resolve,reject)=>{
      const r=new FileReader();
      r.onload=()=>resolve(r.result.slice(r.result.indexOf(',')+1));
      r.onerror=()=>reject(r.error);
      r.readAsDataURL(blob);
    });
  }
  window.deliverFile=async function(blob,filename){
    try{ await call('ModEngine','shareFile',{name:filename,data:await base64(blob)}); return 'shared'; }
    catch(e){ warn(e); toast('Could not share the file.','err'); return 'cancelled'; }
  };
  window.printDocument=function(html){
    const name=(projects.find(p=>p.id===currentProjId)||{}).name||'Score';
    call('ModStaffFiles','print',{html,name}).catch(e=>{ warn(e); toast('Could not open the print dialog.','err'); });
  };

  // ── Files in ──
  function bytes(b64){ return Uint8Array.from(atob(b64),c=>c.charCodeAt(0)); }
  async function openFile(f){
    const data=bytes(f.data), base=f.name.replace(/\.[^.]+$/,'');
    try{
      if(/\.midi?$/i.test(f.name)) importToProject(base,midiToData(parseMIDI(data.buffer)));
      else if(/\.mxl$/i.test(f.name)) importToProject(base,parseMusicXML(await unzipMXL(data.buffer)));
      else importToProject(base,parseMusicXML(new TextDecoder().decode(data)));
      toast('Opened '+f.name);
    }catch(e){ sheetTell('Could not open '+f.name,e.message); warn(e); }
  }
  async function takeOpened(){
    const r=await call('ModStaffFiles','takeOpened');
    const files=(r&&r.files)||[];
    if(!files.length) return;
    window.__openedFile=true;
    if(tourActive) endTour();
    for(const f of files) await openFile(f);
  }
  // Once the song list is up (boot.js runs after this file); a file that arrives later is announced.
  window.addEventListener('load',()=>{
    C.addListener('ModStaffFiles','opened',()=>takeOpened().catch(warn));
    takeOpened().catch(warn);
  });

  // ── MIDI: the part of Web MIDI that audio.js uses ──
  navigator.requestMIDIAccess=async function(){
    const access={inputs:new Map(),onstatechange:null};
    const sync=list=>{
      const now=new Map(), fresh=[];
      for(const d of list||[]){
        // CoreMIDI's network session is always there, with nothing plugged in.
        if(/^(network )?session \d+$/i.test(d.name)) continue;
        const id=String(d.id), had=access.inputs.get(id);
        const port=had||{id,name:d.name,type:'input',state:'connected',onmidimessage:null};
        if(!had) fresh.push(port);
        now.set(id,port);
      }
      access.inputs=now;
      return fresh;
    };
    sync((await call('ModMidi','start')).inputs);
    C.addListener('ModMidi','midimessage',ev=>{
      const p=access.inputs.get(String(ev.portId));
      if(p&&p.onmidimessage) p.onmidimessage({data:ev.data});
    });
    C.addListener('ModMidi','statechange',ev=>{
      for(const port of sync(ev.inputs)) if(access.onstatechange) access.onstatechange({port});
      if(!access.inputs.size){ const pill=document.getElementById('midi-pill'); pill.textContent='Not connected'; pill.classList.remove('on'); }
    });
    return access;
  };

  // ── Wording ──
  // The Songs panel talks about a browser on the web.
  const saved=document.querySelector('#panel-proj .sec'); if(saved) saved.textContent='Saved on this device';
  const backup=document.querySelector('#panel-proj [onclick="saveProjectToFile()"] small');
  if(backup) backup.textContent='The safe backup: it survives deleting the app or changing phones.';
  // Every sound is inside the app, so there is nothing to save for offline.
  const off=document.getElementById('offline-sec'); if(off) off.remove();
  const rec=document.getElementById('midi-pill');
  if(rec){
    const row=document.createElement('button');
    row.className='mrow';
    row.innerHTML='<span class="mico">⌁</span><span class="mtxt">Connect a Bluetooth MIDI keyboard</span>';
    row.onclick=()=>{ closeSheet(); call('ModMidi','openBluetooth').catch(warn); };
    rec.closest('.mlist').appendChild(row);
  }
  const more=document.querySelector('#sheet-menu .suite-links');
  if(more){
    const p=document.createElement('div');
    p.className='hint'; p.style.marginTop='12px';
    p.innerHTML='No account and no ads. Your songs stay on this device. <a href="https://modriff.com/privacy.html" target="_blank" rel="noopener">Privacy</a>';
    more.after(p);
  }
})();
