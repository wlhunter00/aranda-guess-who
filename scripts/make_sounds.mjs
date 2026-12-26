// Generates the game's sound effects into public/sounds/*.wav.
// Blips come from jsfxr; the card, chime and result sounds are synthesised here.
import fs from 'node:fs'
import jsfxr from 'jsfxr'

const SR = 44100
const OUT = 'public/sounds'
fs.mkdirSync(OUT, { recursive: true })

function wav(samples) {
  const peak = Math.max(1e-6, ...samples.map(Math.abs))
  const gain = peak > 0.95 ? 0.95 / peak : 1
  const buf = Buffer.alloc(44 + samples.length * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVEfmt ', 8)
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22)
  buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34)
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((s, i) => buf.writeInt16LE(Math.round(s * gain * 32767), 44 + i * 2))
  return buf
}

// deterministic noise so the files do not change between runs
let seed = 1234567
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1

function render(seconds, fn) {
  const n = Math.floor(seconds * SR)
  const out = new Array(n)
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i)
  return out
}
function lowpass(x, cutoff) {
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR)
  let y = 0
  return x.map((v) => (y += a * (v - y)))
}
const mix = (...tracks) => {
  const n = Math.max(...tracks.map((t) => t.length))
  return Array.from({ length: n }, (_, i) => tracks.reduce((s, t) => s + (t[i] ?? 0), 0))
}
const delay = (x, seconds) => new Array(Math.floor(seconds * SR)).fill(0).concat(x)

// a plastic tile knocking down: filtered noise click plus a short low thump
const knock = (thump, bright, len) =>
  mix(
    lowpass(render(len, (t) => rnd() * Math.exp(-t * 70)), bright).map((v) => v * 0.9),
    render(len, (t) => Math.sin(2 * Math.PI * (thump + 60 * Math.exp(-t * 40)) * t) * Math.exp(-t * 32) * 0.8),
  )
// a soft bell: fundamental plus two quiet partials
const bell = (f, len, vol = 0.5) =>
  render(len, (t) => {
    const env = Math.min(1, t * 400) * Math.exp(-t * (5 / len))
    return (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2 * t) + 0.12 * Math.sin(2 * Math.PI * f * 3.01 * t)) * env * vol
  })
const whoosh = (len) => {
  const noise = render(len, () => rnd())
  let y = 0
  return noise.map((v, i) => {
    const p = i / noise.length
    const a = 1 - Math.exp((-2 * Math.PI * (300 + 3500 * p * p)) / SR)
    y += a * (v - y)
    return y * Math.sin(Math.PI * p) ** 2 * 0.7
  })
}

const N = { C5: 523.25, D5: 587.33, E5: 659.25, G5: 783.99, A5: 880, C6: 1046.5, E6: 1318.5, G4: 392, Eb4: 311.13, C4: 261.63, Bb3: 233.08 }

const sounds = {
  flip: knock(110, 2600, 0.16),
  unflip: knock(190, 5200, 0.11).map((v) => v * 0.7),
  deal: knock(240, 6500, 0.06).map((v) => v * 0.45),
  reveal: mix(whoosh(0.5), delay(bell(N.E5, 0.7, 0.35), 0.32), delay(bell(N.A5, 0.8, 0.35), 0.42), delay(bell(N.E6, 0.9, 0.25), 0.52)),
  turn: mix(bell(N.E5, 0.35, 0.4), delay(bell(N.A5, 0.6, 0.4), 0.12)),
  win: mix(...[N.C5, N.E5, N.G5, N.C6, N.E6].map((f, i) => delay(bell(f, i === 4 ? 1.4 : 0.6, 0.38), i * 0.1)), delay(bell(N.C5, 1.4, 0.2), 0.4), delay(bell(N.G5, 1.4, 0.2), 0.4)),
  lose: mix(...[N.G4, N.Eb4, N.C4, N.Bb3].map((f, i) => delay(bell(f, i === 3 ? 1.1 : 0.5, 0.4), i * 0.17))),
}
for (const [name, samples] of Object.entries(sounds)) fs.writeFileSync(`${OUT}/${name}.wav`, wav(samples))

// jsfxr blips with fixed parameters
function blip(overrides) {
  const p = new jsfxr.Params()
  Object.assign(p, { wave_type: 2, p_env_attack: 0, p_env_sustain: 0.08, p_env_punch: 0.2, p_env_decay: 0.22, p_base_freq: 0.4, p_lpf_freq: 0.9, sound_vol: 0.22, sample_rate: SR, sample_size: 16 }, overrides)
  return Buffer.from(new jsfxr.SoundEffect(p).generate().wav)
}
fs.writeFileSync(`${OUT}/click.wav`, blip({ p_base_freq: 0.5, p_env_sustain: 0.02, p_env_decay: 0.1, p_env_punch: 0 }))
fs.writeFileSync(`${OUT}/yes.wav`, blip({ p_base_freq: 0.42, p_arp_mod: 0.45, p_arp_speed: 0.55, p_env_sustain: 0.12, p_env_decay: 0.3 }))
fs.writeFileSync(`${OUT}/no.wav`, blip({ p_base_freq: 0.3, p_arp_mod: -0.3, p_arp_speed: 0.55, p_env_sustain: 0.12, p_env_decay: 0.3 }))
console.log(fs.readdirSync(OUT).join(' '))
