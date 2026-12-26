import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['party/match.e2e.ts'], reporters: ['verbose'] },
})
