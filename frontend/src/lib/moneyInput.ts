/** Digits only, at most 12 of them (hundreds of billions of đồng): "25.000.000 đ" → "25000000". */
export function digitsOf(text: string) {
  return text
    .replace(/\D/g, '')
    .replace(/^0+(?=\d)/, '')
    .slice(0, 12)
}

/** Position just after the `count`-th digit of `text`, to keep the caret while separators move. */
export function caretAfterDigits(text: string, count: number) {
  if (count <= 0) return 0
  let seen = 0
  for (let i = 0; i < text.length; i++) {
    if (/\d/.test(text[i]) && ++seen === count) return i + 1
  }
  return text.length
}
