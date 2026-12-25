import { mulberry32 } from './random.js?v=2ff7d3c5';

// An era is a whole look: which scenes suit calm, ordinary and loud parts, the colours, what the
// picture is seen through, and where the dials start.
export const eras = {
  Vintage: {
    finish: 'Film', glow: 0.25, chaos: 0.05, palettes: ['Tape', 'Sepia', 'Ember', 'Lamp'],
    moods: [
      ['Oil Lamp', 'Ink', 'Tape', 'Strings', 'Fern'],
      ['Oil Lamp', 'Kaleido', 'Lissajous', 'VU meters', 'Scope'],
      ['Kaleido', 'Speaker', 'VU meters', 'Bloom', 'Oil Lamp']
    ]
  },
  Retro: {
    finish: 'Tube', glow: 0.45, chaos: 0.2, palettes: ['Arcade', 'Sunset', 'Phosphor', 'Dusk'],
    moods: [
      ['Starfield', 'Drift Lines', 'Pipes', 'Spectrogram'],
      ['Pipes', 'Plasma', 'Night Drive', 'Drift Lines', 'Meltdown'],
      ['Meltdown', 'Night Drive', 'Plasma', 'Laser', 'Meter bridge']
    ]
  },
  Modern: {
    finish: 'Clean', glow: 0.3, chaos: 0.1, palettes: ['Studio', 'Reef', 'Mono', 'Candy'],
    moods: [
      ['Ink', 'Halo', 'Tide', 'Water', 'Ribbon'],
      ['Chrome', 'Swarm', 'Ink', 'Orbit', 'Murmuration'],
      ['Chrome', 'Swarm', 'Pulse', 'Prism', 'Meltdown']
    ]
  },
  Future: {
    finish: 'Lens', glow: 0.5, chaos: 0.15, palettes: ['Neon', 'Ice', 'Dusk', 'Solar'],
    moods: [
      ['Black Hole', 'Starfield', 'Swarm'],
      ['Cathedral', 'Black Hole', 'Swarm', 'Chrome'],
      ['Cathedral', 'Meltdown', 'Laser', 'Chrome', 'Prism']
    ]
  }
};

// The dials and finish for one press of an era or of Surprise me, varied a little each time.
export function dress(name, seed) {
  const era = eras[name], random = mulberry32(seed), near = (v, d) => +Math.max(0, Math.min(1, v + (random() - 0.5) * d)).toFixed(2);
  return {
    era: name, finish: era.finish, glow: near(era.glow, 0.3), chaos: near(era.chaos, 0.2),
    palette: era.palettes[Math.floor(random() * era.palettes.length)], seed: 1 + Math.floor(random() * 9999)
  };
}
