// Run from the repository root with node build/modsequencer-portable.mjs <output.html>.
import {readFileSync,writeFileSync} from 'node:fs';
const read=p=>readFileSync(p,'utf8');
const quote=s=>JSON.stringify(s).replaceAll('<','\\u003c');
function inline(dir){
  return read(dir+'/index.html')
    .replace(/<link rel="stylesheet" href="([^"]+)">/g,(_,f)=>'<style>'+read(dir+'/'+f)+'</style>')
    .replace(/<script src="\/[^"]+"><\/script>\n?/g,'')   // the site's own scripts: web limits, visit counter
    .replace(/<script src="([^"]+)"><\/script>/g,(_,f)=>'<script>'+read(dir+'/'+f).replace(/<\/script/gi,'<\\/script')+'</script>');
}
const instrument=inline('modsinth')
  .replace(/<script defer src="[^"]+"><\/script>|<link [^>]+>|<img [^>]+>|<a [^>]+>[^<]*<\/a>|@font-face[^}]+}/g,'')
  .replace('<head>',()=>'<head><script>window.modSequencerEmbedded=true;window.modSequencerPort=parent.synthPort;window.MS_DSP_SOURCE='+quote(read('modsinth/engine/dsp.js'))+';<\/script>');
const embed=`<style>
#instrumentPanel{position:fixed;inset:0;z-index:99;background:#161b34;}
#instrumentPanel iframe{display:block;width:100%;height:calc(100% - 48px);border:0}
#instrumentPanel button{margin:7px 12px;color:var(--lit)}
#instrumentPanel span{color:var(--sub);font-size:12px}
</style>
<div id="instrumentPanel" hidden><button id="back">← mõdSëquencer</button><span>Tap modMux to receive notes</span><iframe title="mõdSïnth" id="instrumentFrame"></iframe></div>
<script>
const pair=new MessageChannel();
window.modSequencerPort=pair.port1;window.synthPort=pair.port2;
const panel=document.getElementById('instrumentPanel'),frameEl=document.getElementById('instrumentFrame');
window.openSinth=function(){
  panel.hidden=false;
  if(!frameEl.srcdoc)frameEl.srcdoc=${quote(instrument)};
  else frameEl.contentWindow.dispatchEvent(new Event('resize'));
};
document.getElementById('back').onclick=function(){panel.hidden=true};
</script>`;
const html=inline('modsequencer').replace('<body>',()=>'<body>'+embed);
writeFileSync(process.argv[2]||'modSequencer.html',html);
