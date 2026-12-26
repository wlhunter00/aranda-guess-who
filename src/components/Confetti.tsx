import { useEffect, useRef } from 'react'

const COLORS = ['#ffd23f', '#e4572e', '#2f6fd0', '#3ab795', '#ffffff', '#c93a34']

/** One burst of confetti on a canvas above everything; removes itself from the frame loop when done. */
export function Confetti() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const ratio = Math.min(2, window.devicePixelRatio || 1)
    const w = (canvas.width = window.innerWidth * ratio)
    const h = (canvas.height = window.innerHeight * ratio)
    const pieces = Array.from({ length: 150 }, (_, i) => {
      const fromLeft = i % 2 === 0
      const angle = (fromLeft ? -Math.PI / 3 : (-2 * Math.PI) / 3) + (Math.random() - 0.5) * 0.9
      const speed = (9 + Math.random() * 13) * ratio
      return {
        x: fromLeft ? 0 : w,
        y: h * 0.72,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: (6 + Math.random() * 7) * ratio,
        spin: Math.random() * Math.PI,
        vspin: (Math.random() - 0.5) * 0.4,
        color: COLORS[i % COLORS.length],
      }
    })
    let frame = 0
    let raf = 0
    const tick = () => {
      frame++
      ctx.clearRect(0, 0, w, h)
      let alive = false
      for (const p of pieces) {
        p.vy += 0.32 * ratio
        p.vx *= 0.99
        p.x += p.vx
        p.y += p.vy
        p.spin += p.vspin
        if (p.y < h + 40) alive = true
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.spin)
        ctx.globalAlpha = Math.max(0, 1 - frame / 260)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, (-p.size * Math.cos(p.spin * 2)) / 4, p.size, (p.size * Math.cos(p.spin * 2)) / 2 + 2)
        ctx.restore()
      }
      if (alive && frame < 260) raf = requestAnimationFrame(tick)
      else ctx.clearRect(0, 0, w, h)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [])
  return <canvas ref={ref} className="confetti" aria-hidden />
}
