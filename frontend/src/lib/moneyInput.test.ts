import { caretAfterDigits, digitsOf } from './moneyInput'

describe('digitsOf', () => {
  it.each([
    ['25.000.000 đ', '25000000'],
    ['025', '25'],
    ['0', '0'],
    ['abc', ''],
    ['1234567890123', '123456789012'],
  ])('%s → %s', (text, digits) => expect(digitsOf(text)).toBe(digits))
})

describe('caretAfterDigits', () => {
  it('skips the separators', () => {
    expect(caretAfterDigits('1.234.567', 0)).toBe(0)
    expect(caretAfterDigits('1.234.567', 1)).toBe(1)
    expect(caretAfterDigits('1.234.567', 2)).toBe(3)
    expect(caretAfterDigits('1.234.567', 9)).toBe(9)
  })
})
