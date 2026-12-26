import { useEffect } from 'react'
import type { Generation } from '../shared/cards'

const THEME_COLOR: Record<Generation, string> = { grey: '#3f4047', red: '#c93a34', yellow: '#f0b429', blue: '#2f6fd0' }

/** The whole table takes the colour of the generation being played. */
export function useTheme(generation: Generation) {
  useEffect(() => {
    document.documentElement.dataset.gen = generation
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[generation])
  }, [generation])
}
