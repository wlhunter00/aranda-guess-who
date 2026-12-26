/* Dev-only page (/theme-gallery.html, optional ?gen=red) showing every theme piece side by side. */
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/600.css'
import '@fontsource/barlow-condensed/700.css'
import '../styles.css'
import './theme.css'
import './gallery.css'
import { CARDS, GENERATIONS, deckFor, type Generation } from '../../shared/cards'
import { MysteryCard } from '../components/MysteryCard'
import { BubbleTitle, QuestionMark, Star, THEMES, type ThemeName } from '.'

function StaticTile({ id }: { id: string }) {
  const card = CARDS[id]
  return (
    <span className={`tile gallery-tile${id.startsWith('wild:') ? ' is-wild' : ''}`}>
      <span className="tile-face">
        <img src={`/${card.img}`} alt="" />
        <span className="tile-name">{card.name}</span>
      </span>
    </span>
  )
}

function Section({ theme }: { theme: ThemeName }) {
  const t = THEMES[theme]
  const gen: Generation = theme === 'wild' ? 'grey' : theme
  const ids = theme === 'wild' ? ['wild:will', 'wild:lenox'] : deckFor(gen, false).slice(0, 4)
  return (
    <section className="gallery-section table-surface" data-theme={theme} data-testid={`theme-${theme}`}>
      <BubbleTitle className="gallery-title" lines={[t.label, 'Mystery Cards']} scale={[1, 0.72]} />
      <div className="gallery-row">
        {ids.map((id) => (
          <StaticTile key={id} id={id} />
        ))}
        {theme !== 'wild' && <StaticTile id="wild:will" />}
      </div>
      <div className="gallery-row gallery-cards">
        <div className="gallery-card">
          <MysteryCard id={ids[0]} hidden label="Card back" />
        </div>
        <div className="gallery-card">
          <MysteryCard id={ids[1]} foil label="Mystery card" />
        </div>
        {theme !== 'wild' && (
          <div className="gallery-card">
            <MysteryCard id="wild:lenox" foil label="Wild mystery card" />
          </div>
        )}
      </div>
      <div className="gallery-row gallery-deco">
        <Star /> <QuestionMark /> <Star />
        <span className="pill">Your turn</span>
        <button className="btn btn-primary">Guess</button>
        <button className="btn">Rematch</button>
        <span className="cutline gallery-cut">Cut line</span>
      </div>
      <div className="gallery-row gallery-swatches">
        {[t.tableLo, t.table, t.tableHi, t.logoLo, t.logo, t.logoHi, t.logoOutline, t.star, t.accent, t.plate].map((c, i) => (
          <i key={i} style={{ background: c }} title={c} />
        ))}
      </div>
    </section>
  )
}

const only = new URLSearchParams(location.search).get('gen') as ThemeName | null
const shown: ThemeName[] = only && only in THEMES ? [only] : [...GENERATIONS, 'wild']

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main className={`gallery${only ? ' is-single' : ''}`}>
      {shown.map((theme) => (
        <Section key={theme} theme={theme} />
      ))}
    </main>
  </StrictMode>,
)
