import { expect, test } from 'vitest'
import { readSettings } from './settings'

test('stored settings are taken over as far as they make sense', () => {
  const defaults = { scheme: 'system', color: 'green', size: 'normal', seconds: 30 }
  for (const nonsense of [null, '', 'x', 'null', '[]', '{"scheme":"toString","color":3,"seconds":-1}']) expect(readSettings(nonsense)).toEqual(defaults)
  expect(readSettings('{"scheme":"dark","color":"blue","old":1}')).toEqual({ ...defaults, scheme: 'dark', color: 'blue' })
  expect(readSettings('{"size":"large","seconds":120}')).toEqual({ ...defaults, size: 'large', seconds: 120 })
})
