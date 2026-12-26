import raw from '../public/cards/cards.json'

export type Generation = 'grey' | 'red' | 'yellow' | 'blue'
export interface Card {
  id: string
  name: string
  img: string
}

export const GENERATIONS: Generation[] = ['grey', 'red', 'yellow', 'blue']
export const GENERATION_LABEL: Record<Generation, string> = { grey: 'Grey', red: 'Red', yellow: 'Yellow', blue: 'Blue' }

const decks = raw as Record<Generation | 'wild', Card[]>

export const CARDS: Record<string, Card> = Object.fromEntries(
  Object.values(decks)
    .flat()
    .map((c) => [c.id, c]),
)

export const isWild = (id: string) => id.startsWith('wild:')

/** Card ids on the board for a generation, in printed order; wild cards go last. */
export function deckFor(generation: Generation, wild: boolean): string[] {
  return [...decks[generation], ...(wild ? decks.wild : [])].map((c) => c.id)
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
