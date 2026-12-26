/* Dev-only page (/og.html) drawing the 1200x630 link preview image; `npm run og` saves it to public/og.jpg. */
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow-condensed/700.css'
import './tokens.css'
import './theme.css'
import './og.css'
import { BubbleTitle } from './BubbleTitle'

const CARDS = [
  { gen: 'red', img: 'cards/red/bill.jpg', name: 'Bill' },
  { gen: 'yellow', img: 'cards/yellow/ally.jpg', name: 'Ally' },
  { gen: 'grey', img: 'cards/grey/rachel.jpg', name: 'Rachel' },
  { gen: 'wild', img: 'cards/wild/will.jpg', name: 'Will' },
  { gen: 'blue', img: 'cards/blue/amica.jpg', name: 'Amica' },
  { gen: 'red', img: 'cards/red/claudine.jpg', name: 'Claudine' },
  { gen: 'yellow', img: 'cards/yellow/bj.jpg', name: 'BJ' },
]

createRoot(document.getElementById('root')!).render(
  <main className="og">
    <div className="og-title">
      <BubbleTitle lines={['Aranda', 'Guess Who?']} scale={[0.82, 1]} />
      <p>The family face-off &middot; play 1v1 online</p>
    </div>
    {CARDS.map((card, i) => {
      const off = i - (CARDS.length - 1) / 2
      return (
        <figure key={card.img} className="og-card" data-theme={card.gen} style={{ left: 600 - 90 + off * 162, top: 350 + off * off * 9, rotate: `${off * 5}deg` }}>
          <img src={card.img} alt="" />
          <figcaption>{card.name}</figcaption>
        </figure>
      )
    })}
  </main>,
)
