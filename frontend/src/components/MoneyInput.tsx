import { useLayoutEffect, useRef } from 'react'
import { localeOf, useLang } from '../lib/i18n'
import { caretAfterDigits, digitsOf } from '../lib/moneyInput'

interface Props {
  id: string
  /** Digits only; an empty string is an empty box. */
  value: string
  onChange: (digits: string) => void
  describedBy?: string
}

/** Text box for an amount in đồng, grouped by thousands while typing. */
export function MoneyInput({ id, value, onChange, describedBy }: Props) {
  const { lang } = useLang()
  const ref = useRef<HTMLInputElement>(null)
  const caretDigits = useRef<number | null>(null)
  const shown = value ? Number(value).toLocaleString(localeOf(lang)) : ''

  // Regrouping rewrites the text, which would throw the caret to the end.
  useLayoutEffect(() => {
    if (caretDigits.current === null || !ref.current) return
    const caret = caretAfterDigits(ref.current.value, caretDigits.current)
    ref.current.setSelectionRange(caret, caret)
    caretDigits.current = null
  })

  return (
    <div className="relative">
      <input
        ref={ref}
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={shown}
        aria-describedby={describedBy}
        onChange={(event) => {
          const { value: text, selectionStart } = event.target
          caretDigits.current = text
            .slice(0, selectionStart ?? text.length)
            .replace(/\D/g, '').length
          onChange(digitsOf(text))
        }}
        className="input pr-10 text-lg font-semibold tabular-nums"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted"
      >
        ₫
      </span>
    </div>
  )
}
