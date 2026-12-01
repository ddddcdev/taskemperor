import { describe, expect, it } from 'vitest'
import { clampWidth, MAX_WIDTH, MIN_WIDTH } from './width'

describe('card width', () => {
  it('stays within its bounds, in whole pixels', () => {
    expect(clampWidth(10)).toBe(MIN_WIDTH)
    expect(clampWidth(5000)).toBe(MAX_WIDTH)
    expect(clampWidth(412.6)).toBe(413)
  })
})
