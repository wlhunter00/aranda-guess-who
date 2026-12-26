// Renders /og.html to public/og.jpg (the link preview image). Run with `npm run og`.
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({ server: { port: 5198 } })
await server.listen()
const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.goto('http://localhost:5198/og.html', { waitUntil: 'networkidle' })
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: 'public/og.jpg', quality: 90 })
await browser.close()
await server.close()
