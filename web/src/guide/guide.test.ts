import { expect, test } from 'vitest'

const files = import.meta.glob<string>('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

test('buttons named in the guide exist in the app', () => {
  const app = Object.entries(files).filter(([path]) => !/\/guide\/|^\.\/|\.test\./.test(path)).map(([, text]) => text).join('\n')
  const named = [...files['./Guide.tsx'].matchAll(/<B>([^{<]+)<\/B>/g)].map(m => m[1])
  expect(named.length).toBeGreaterThan(30)
  expect(named.filter(name => !["'", '`', '>'].some(before => app.includes(before + name)))).toEqual([])
})
