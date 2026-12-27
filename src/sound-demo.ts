// Test page for the sounds: open /sounds.html while `npm run dev` is running.
import { SOUND_NAMES, play, preloadSounds, setMusic, setMuted, type SoundName } from './sound'

const USED_FOR: Record<SoundName, string> = {
  flip: 'tile flips down',
  unflip: 'tile flips back up',
  deal: 'one tile dealt in',
  select: 'card picked',
  question: 'question asked',
  yes: 'answer: yes',
  no: 'answer: no',
  turn: 'turn changes',
  reveal: 'mystery card reveal',
  win: 'you win',
  lose: 'you lose',
  click: 'button tap',
  tick: 'last seconds of a turn',
  timeup: 'turn ran out of time',
}

function button(parent: string, label: string, hint: string, onClick: (b: HTMLButtonElement) => void) {
  const b = document.createElement('button')
  b.innerHTML = `${label}<small>${hint}</small>`
  b.addEventListener('click', () => onClick(b))
  document.getElementById(parent)!.append(b)
  return b
}

function toggle(label: string, hint: string, key: string, set: (on: boolean) => void) {
  let on = localStorage.getItem(key) === '1'
  const b = button('controls', label, hint, () => {
    on = !on
    set(on)
    b.setAttribute('aria-pressed', String(on))
  })
  b.className = 'toggle'
  b.setAttribute('aria-pressed', String(on))
}

preloadSounds()
for (const name of SOUND_NAMES) button('effects', name, USED_FOR[name], () => play(name))

button('sequences', 'deal 24', 'board fans in', () => {
  for (let i = 0; i < 24; i += 2) setTimeout(() => play('deal', 0.9 + (i / 24) * 0.4), i * 45)
})
button('sequences', 'ripple', '6 tiles drop at once', () => {
  for (let i = 0; i < 6; i++) setTimeout(() => play('flip'), i * 70)
})
button('sequences', 'a turn', 'question, yes, flips, turn', () => {
  play('question')
  setTimeout(() => play('yes'), 1100)
  for (let i = 0; i < 4; i++) setTimeout(() => play('flip'), 2100 + i * 70)
  setTimeout(() => play('turn'), 3100)
})

toggle('mute', 'effects and music', 'agw:muted', setMuted)
toggle('music', 'optional loop', 'agw:music', setMusic)
