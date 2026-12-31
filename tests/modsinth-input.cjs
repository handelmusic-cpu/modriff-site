// Run the actual input callbacks without a browser or a MIDI device.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const source = fs.readFileSync(__dirname + '/../modsinth/studio.js', 'utf8');
const start = source.indexOf('  var midiVoices =');
const end = source.indexOf("  $('midi').addEventListener", start);
assert(start > 0 && end > start);
const channel = {add(){}}, button = {classList:{toggle(){}}}, calls = [];
const target = {eng:{}}, A = {id:'A'}, B = {id:'B'};
const access = {inputs:new Map([['A',A],['B',B]])};
const env = {
  saved:{}, Option:function(){}, $:id=>id==='midi-channel'?channel:button,
  cur:()=>target, navigator:{requestMIDIAccess:async()=>access},
  start(){}, save(){}, status(){}, stillHeld:n=>env.midiHeld(target,n),
  noteOn:(tr,n,v)=>calls.push(['on',n,v]), noteOff:(tr,n)=>calls.push(['off',n])
};
vm.runInNewContext(source.slice(start,end),env);
const send = (port,...data)=>port.onmidimessage({data,target:port});
env.midi();
setImmediate(()=>{
  channel.value='10'; channel.onchange();
  send(A,144,60,100);assert.equal(calls.length,0);
  send(A,153,60,127);send(A,185,64,127);send(A,153,60,0);
  assert.deepEqual(calls,[['on',60,1]]);
  send(A,185,64,0); assert.deepEqual(calls.pop(),['off',60]);
  send(A,153,62,100);send(B,153,62,70);send(A,137,62,0);
  assert.equal(calls.at(-1)[0],'on');
  access.inputs.delete('B');access.onstatechange();assert.deepEqual(calls.pop(),['off',62]);
  send(A,153,61,99);channel.value='16';channel.onchange();
  assert.deepEqual(calls.pop(),['off',61]);
  send(A,159,64,1);send(A,191,123,0);assert.deepEqual(calls.pop(),['off',64]);
  console.log('modSinth MIDI channel, sustain, note-off, disconnect and panic checks passed');
});
