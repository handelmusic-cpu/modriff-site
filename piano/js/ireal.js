/* mõdKeys: iReal Pro charts. Reading an irealb:// link is mõdRïff's own reader
   (play/index.html, the _ireal* functions), copied here unchanged so both apps read
   charts the same way; a chart is stored in mõdRïff's shape:
   {title, composer, style, key, ts, bpm, pl, secs: [{n, b: [[chord, ...], ...]}]}.
   toSong turns one into a mõdKeys tune whose right hand plays the chords. */
(function (root) {
function _irealObfusc50(s){const n=s.split("");for(let i=0;i<5;i++){n[49-i]=s[i];n[i]=s[49-i]}for(let i=10;i<24;i++){n[49-i]=s[i];n[i]=s[49-i]}return n.join("")}function _irealUnscramble(s){let r="",p;while(s.length>50){p=s.substring(0,50);s=s.substring(50);r+=s.length<2?p:_irealObfusc50(p)}return r+s}const _IREAL_MUSIC_PREFIX="1r34LbKcu7";function _irealParseMusic(raw){let measures=[],startRepeatLocation=null,endRepeatLocation=null,lastChord=null,codaLocation=null,segnoLocation=null,timeSignature=null,thirdEndingImminent=false,dcAlCodaImminent=false,dsAlCodaImminent=false,fineLocation=null,dcAlFineImminent=false,pendingSection=null;const cur=()=>measures[measures.length-1];const claim=(m,fresh)=>{if(pendingSection&&m&&!m.sec&&(fresh||m.length===0)){m.sec=pendingSection;pendingSection=null}};const copyBar=m=>(m||[]).slice();function createNewMeasure(){if(measures.length===0||cur().length!==0)measures.push([])}function repeatEverythingToEndRepeatLocation(){if(!endRepeatLocation)endRepeatLocation=measures.length;measures.push(...measures.slice(startRepeatLocation,endRepeatLocation));createNewMeasure()}function repeatRemainingEndings(){if(thirdEndingImminent){repeatEverythingToEndRepeatLocation();thirdEndingImminent=false}if(dcAlFineImminent){measures.push(...measures.slice(0,fineLocation));dcAlFineImminent=false}if(dcAlCodaImminent){measures.push(...measures.slice(0,codaLocation));dcAlCodaImminent=false}if(dsAlCodaImminent){measures.push(...measures.slice(segnoLocation,codaLocation));dsAlCodaImminent=false}}const rules=[{token:"XyQ"},{token:/^\*(\w)/,op:m=>{pendingSection=m[1]}},{token:/^<(.*?)>/,op:m=>{const t=m[1].toLowerCase();if(t==="d.c. al 3rd ending")thirdEndingImminent=true;if(t==="d.c. al fine")dcAlFineImminent=true;if(t==="d.c. al coda")dcAlCodaImminent=true;if(t==="d.s. al coda")dsAlCodaImminent=true;if(t==="fine")fineLocation=measures.length}},{token:/^T(\d+)/,op:m=>{timeSignature=m[1]}},{token:"x",op:()=>{const was=cur(),c=copyBar(measures[measures.length-2]);if(was&&was.sec)c.sec=was.sec;measures[measures.length-1]=c;claim(c,true)}},{token:"Kcl",op:()=>{const c=copyBar(cur());measures.push(c)}},{token:"r|XyQ",op:()=>{const a=copyBar(measures[measures.length-3]),b=copyBar(measures[measures.length-2]);if(cur()&&cur().sec)a.sec=cur().sec;measures[measures.length-1]=a;claim(a,true);measures.push(b)}},{token:/^Y+/},{token:"n",op:()=>{if(measures.length===0)measures.push([]);claim(cur());cur().push(null)}},{token:"p"},{token:"U"},{token:"S",op:()=>{segnoLocation=measures.length-1}},{token:"Q",op:()=>{codaLocation=measures.length}},{token:"{",op:()=>{createNewMeasure();startRepeatLocation=measures.length-1;endRepeatLocation=null}},{token:"}",op:repeatEverythingToEndRepeatLocation},{token:"LZ|",op:createNewMeasure},{token:"|",op:createNewMeasure},{token:"LZ",op:createNewMeasure},{token:"[",op:createNewMeasure},{token:"]",op:repeatRemainingEndings},{token:/^N(\d)/,op:m=>{if(parseInt(m[1])===1)endRepeatLocation=measures.length-1}},{token:"Z",op:repeatRemainingEndings},{token:/^[A-GW]{1}[\+\-\^\dhob#suadlt]*(\/[A-G][#b]?)?/,op:m=>{if(measures.length===0)measures.push([]);let chord=m[0];if(chord.startsWith("W")&&lastChord)chord=chord.replace("W",lastChord);else lastChord=chord.split("/")[0];claim(cur());cur().push(chord)}}];let s=raw||"";outer:while(s.length){for(const r of rules){if(typeof r.token==="string"){if(s.startsWith(r.token)){if(r.op)r.op();s=s.substring(r.token.length).trim();continue outer}}else{const m=s.match(r.token);if(m){if(r.op)r.op(m);s=s.substring(m[0].length).trim();continue outer}}}if(s.length>1)s=s.substring(1);else break}return{measures:measures.filter(x=>x.length!==0),timeSignature,raw}}function _irealMakeSong(data){const parts=data.split(/=+/).filter(x=>x!="");let title,composer,style,key,transpose,music,compStyle,bpm,repeats=null;if(parts.length===7)[title,composer,style,key,music,bpm,repeats]=parts;if(parts.length===8&&parts[4].startsWith(_IREAL_MUSIC_PREFIX))[title,composer,style,key,music,compStyle,bpm,repeats]=parts;if(parts.length===8&&parts[5].startsWith(_IREAL_MUSIC_PREFIX))[title,composer,style,key,transpose,music,bpm,repeats]=parts;if(parts.length===9)[title,composer,style,key,transpose,music,compStyle,bpm,repeats]=parts;return{title,composer,style,key,transpose:transpose?parseInt(transpose):null,music:_irealParseMusic(_irealUnscramble(String(music||"").split(_IREAL_MUSIC_PREFIX)[1]||"")),compStyle,bpm:bpm?parseInt(bpm):null,repeats:repeats?parseInt(repeats):null}}function _irealReadPlaylist(link){const m=/.*?irealb:\/\/([^"]*)/.exec(link);if(!m)throw new Error("No irealb:// link");const parts=decodeURIComponent(m[1]).split("===");return{name:parts.length>1?parts.pop():void 0,songs:parts.map(_irealMakeSong)}}function _irealSecName(c){return c==="i"?"Intro":c==="v"||c==="V"?"Verse":String(c||"A").toUpperCase()}
function _irealStoreSong(song,playlist){const secs=[];const anyMark=song.music.measures.some(m=>m.sec);song.music.measures.forEach((m,i)=>{if(m.sec||!secs.length)secs.push({n:m.sec?_irealSecName(m.sec):anyMark?"Intro":"A",b:[]});secs[secs.length-1].b.push(m.slice())});return{title:String(song.title||"Untitled").trim(),composer:String(song.composer||"").trim(),style:String(song.style||"").trim(),key:String(song.key||"C"),ts:song.music.timeSignature||"44",bpm:song.bpm||0,pl:playlist||"",secs}}

  // Every chart in a piece of text (an exported .html file or a pasted link).
  function read(text) {
    var links = String(text || "").match(/irealb:\/\/[^"'\s<>]+/g) || [], out = [], failed = 0;
    links.forEach(function (link) {
      var pl; try { pl = _irealReadPlaylist(link); } catch (e) { failed++; return; }
      pl.songs.forEach(function (song) {
        try { var st = _irealStoreSong(song, pl.name); if (st.secs.length) out.push(st); else failed++; } catch (e) { failed++; }
      });
    });
    return { charts: out, failed: failed, links: links.length, old: /irealbook:\/\//.test(text || "") };
  }

  function slug(s) { return String(s).toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "chart"; }
  function hash(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function chartId(st) { return "chart-" + slug(st.title) + "-" + hash(st.title + "|" + st.composer); }

  // A chart as a tune. One bar of chords per bar; more than four chords in a bar
  // keeps the first four. The right hand is filled in by MK.arrange (song.chart).
  function toSong(st, MK) {
    var t = String(st.ts || "44"), num = parseInt(t.length > 2 ? t.slice(0, -1) : t[0], 10), den = parseInt(t.length > 2 ? t.slice(-1) : t[1], 10);
    if (!num || !den) { num = 4; den = 4; }
    var full = num * 4 / den, rh = [], ch = [];
    (st.secs || []).forEach(function (sec) {
      (sec.b || []).forEach(function (bar) {
        var syms = (bar || []).slice(0, Math.max(1, Math.min(4, Math.round(full)))).map(function (c) { return c && MK.chord(c) ? c : "-"; });
        if (!syms.length) syms = ["-"];
        ch.push(syms.join(" "));
        MK.parts(full).forEach(function (v) { rh.push(["r", v]); });
      });
    });
    var bpm = +st.bpm || 0; if (!bpm) bpm = 96; bpm = Math.max(60, Math.min(160, bpm));
    return { id: chartId(st), title: st.title, by: [st.composer, st.style].filter(Boolean).join(" · ") || "iReal Pro chart",
      time: [num, den], tempo: bpm, rh: rh, ch: ch.join(" | "), chart: true, key: st.key };
  }

  var api = { read: read, toSong: toSong, chartId: chartId };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MKIReal = api;
})(this);
