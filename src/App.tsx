import { useEffect } from 'react'
import { Practice } from './screens/Practice'
import { preloadSounds } from './sound'

export function App() {
  useEffect(preloadSounds, [])
  return <Practice onHome={() => {}} />
}
