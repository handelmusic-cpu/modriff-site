#!/usr/bin/env python3
"""Cuts mõdRïff's effects (its mõdFX pad: parameters, worklet, chain, patches) out of the
modriff repo's index.html, word for word, and wraps them for one stereo input.

Run by build/sync-apps.sh modfxy:  make-engine.py <modriff/index.html> <modfxy/engine/fx.js> <revision>
Every cut is found by the text it starts and ends at, and a missing one stops the script, so a
change in mõdRïff can fail here but can't quietly leave a hole."""
import pathlib, sys

src = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')


def cut(start, end):
    a = src.find('\n' + start)
    if a < 0: sys.exit(f'modfxy: "{start}" not found in modriff/index.html')
    if src.find('\n' + start, a + 1) >= 0: sys.exit(f'modfxy: "{start}" is there twice')
    b = src.find('\n' + end, a + 1)
    if b < 0: sys.exit(f'modfxy: no "{end}" after "{start}"')
    return src[a + 1:b + 1]


def function(name):
    """A top-level function: up to the first line that is only its closing brace (or its one line)."""
    a = src.find(f'\nfunction {name}(')
    if a < 0: sys.exit(f'modfxy: function {name} not found')
    line = src[a + 1:src.index('\n', a + 1) + 1]
    if line.rstrip().endswith('}') and line.count('{') == line.count('}'): return line
    return src[a + 1:src.index('\n}\n', a) + 3]


parts = [
    ('parameters', cut('const FX_PARAMS = {', '// ── Per-channel state ──')),
    ('the buffer effects worklet', cut('const FX_WORKLET_SRC = `', '`;') + '`;\n'),
    ('the chain', cut('let _fxWorkletReady=false', '// ── Insert every chain between its part bus')),
    ('the drive curve\'s make-up and the pan law', function('_curveRmsGain') + function('_mixPanComp')),
    ('reading the state', cut('var _FX_PAD_IDLE = {', '// What the app sends: its')),
    ('', function('_fxStatNeutral')),
    ('', cut('function fxValue(ch, key){', '// How long the effect takes to fall back')),
    ('', function('_fxPadDriving')),
    ('applying it', cut('// ── An idle branch leaves the graph', 'function fxApplyAll(){')),
    ('', function('fxApplyAll') + function('_fxMix') + function('_fxApplyMix') + function('_webFxState')),
    ('patches', cut('const FX_FACTORY_PRESETS = [', 'const FX_PRESET_KEY=')),
]
body = '\n'.join((f'// ═══ {name} ═══\n' if name else '') + text for name, text in parts)

head = '''/* mõdRïff's own effects for mõdFXY. Generated: do not edit.
   Copied from modriff/index.html (%s) by build/sync-apps.sh modfxy; the wrapper is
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
'''
tail = '''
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
'''
pathlib.Path(sys.argv[2]).write_text(head % sys.argv[3] + body + tail, encoding='utf-8')
