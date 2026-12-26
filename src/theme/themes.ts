import { useEffect } from 'react'
import type { Generation } from '../../shared/cards'

export type ThemeName = Generation | 'wild'

/** The colours a theme needs outside CSS (canvas, meta tags). CSS reads the same values from tokens.css. */
export interface Theme {
  label: string
  table: string
  tableHi: string
  tableLo: string
  onTable: string
  logo: string
  logoHi: string
  logoLo: string
  logoOutline: string
  logoRim: string
  star: string
  accent: string
  plate: string
  /** browser chrome colour on phones */
  themeColor: string
  confetti: string[]
}

export const THEMES: Record<ThemeName, Theme> = {
  grey: {
    label: 'Grey Batch',
    table: '#4b4649', tableHi: '#625c60', tableLo: '#2c282b', onTable: '#ffffff',
    logo: '#b9bac2', logoHi: '#f4f4f7', logoLo: '#7c7d88', logoOutline: '#1f1c1f', logoRim: '#6f696d',
    star: '#b4b5bd', accent: '#ffd23f', plate: '#3a3538',
    themeColor: '#4b4649',
    confetti: ['#f4f4f7', '#b9bac2', '#7c7d88', '#ffd23f', '#ffffff', '#ffc531'],
  },
  red: {
    label: 'Red Batch',
    table: '#dc484a', tableHi: '#ee6461', tableLo: '#a92a30', onTable: '#ffffff',
    logo: '#ee3d38', logoHi: '#ff9a8f', logoLo: '#b3161b', logoOutline: '#4a0d12', logoRim: '#ffffff',
    star: '#ffd23f', accent: '#ffd23f', plate: '#b8292f',
    themeColor: '#dc484a',
    confetti: ['#ee3d38', '#ff9a8f', '#ffd23f', '#ffffff', '#b3161b', '#fff3b0'],
  },
  yellow: {
    label: 'Yellow Batch',
    table: '#efcf62', tableHi: '#f8e08a', tableLo: '#d7a934', onTable: '#3a2606',
    logo: '#ffc928', logoHi: '#fff3b0', logoLo: '#f59a0c', logoOutline: '#8a3d00', logoRim: '#fff6d8',
    star: '#fff0a0', accent: '#d9482b', plate: '#f3c63f',
    themeColor: '#efcf62',
    confetti: ['#ffc928', '#f59a0c', '#fff3b0', '#d9482b', '#ffffff', '#8a3d00'],
  },
  blue: {
    label: 'Blue Batch',
    table: '#2f5fae', tableHi: '#4a7fd0', tableLo: '#173b7c', onTable: '#ffffff',
    logo: '#6cb8f2', logoHi: '#d6efff', logoLo: '#2f7fd6', logoOutline: '#0f2a5c', logoRim: '#5b8fd6',
    star: '#ffc531', accent: '#ffd23f', plate: '#23498f',
    themeColor: '#2f5fae',
    confetti: ['#6cb8f2', '#d6efff', '#ffc531', '#ffffff', '#2f7fd6', '#fff0a8'],
  },
  wild: {
    label: 'Wild Cards',
    table: '#0b0b0d', tableHi: '#1b1b20', tableLo: '#000000', onTable: '#ffffff',
    logo: '#6f7078', logoHi: '#e8e8ee', logoLo: '#2b2c31', logoOutline: '#000000', logoRim: '#4a4a50',
    star: '#ffc531', accent: '#ffc531', plate: '#0b0b0d',
    themeColor: '#0b0b0d',
    confetti: ['#ffc531', '#fff0a8', '#ffffff', '#6f7078', '#e8930c', '#e8e8ee'],
  },
}

/** The whole table takes the colour of the generation being played. */
export function useTheme(generation: Generation) {
  useEffect(() => {
    document.documentElement.dataset.gen = generation
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEMES[generation].themeColor)
  }, [generation])
}
