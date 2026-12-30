import { vi } from 'vitest'

// Tests see the Turkish site, whatever the computer they run on; english.test.ts switches over.
vi.stubGlobal('navigator', { languages: ['tr'] })
