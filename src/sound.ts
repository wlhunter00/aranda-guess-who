import { Howl, Howler } from 'howler'
import { useSyncExternalStore } from 'react'

const NAMES = ['flip', 'unflip', 'deal', 'reveal', 'turn', 'win', 'lose', 'click', 'yes', 'no'] as const
export type SoundName = (typeof NAMES)[number]

const VOLUME: Partial<Record<SoundName, number>> = { deal: 0.5, click: 0.5, flip: 0.8, unflip: 0.7 }
const KEY = 'agw:muted'

let muted = false
try {
  muted = localStorage.getItem(KEY) === '1'
} catch {
  // storage can be unavailable in private modes
}
Howler.mute(muted)

const sounds = new Map<SoundName, Howl>()
function get(name: SoundName) {
  let howl = sounds.get(name)
  if (!howl) {
    howl = new Howl({ src: [`/sounds/${name}.wav`], volume: VOLUME[name] ?? 0.7 })
    sounds.set(name, howl)
  }
  return howl
}

export function preloadSounds() {
  NAMES.forEach(get)
}

export function play(name: SoundName, rate = 1) {
  if (muted) return
  const howl = get(name)
  const id = howl.play()
  if (rate !== 1) howl.rate(rate, id)
}

const listeners = new Set<() => void>()
export function setMuted(value: boolean) {
  muted = value
  Howler.mute(value)
  try {
    localStorage.setItem(KEY, value ? '1' : '0')
  } catch {
    // ignore
  }
  listeners.forEach((l) => l())
}

export function useMuted() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => muted,
  )
}
