import { useState, type ReactNode } from 'react'
import { MoneyInput } from '../components/MoneyInput'
import { localeOf, useLang } from '../lib/i18n'
import { grossToNet, insuranceCaps, type SalaryResult } from '../lib/salary'
import {
  DEDUCTION,
  INSURANCE_PERCENT,
  periodAt,
  SALARY_PERIODS,
  type Region,
  type SalaryPeriod,
} from '../lib/salaryRules'
import { useDocumentTitle } from '../lib/useDocumentTitle'

const REGIONS: { value: Region; label: string }[] = [
  { value: 1, label: 'I' },
  { value: 2, label: 'II' },
  { value: 3, label: 'III' },
  { value: 4, label: 'IV' },
]
const MAX_DEPENDENTS = 10

function useMoney() {
  const { lang } = useLang()
  return (amount: number) => `${amount.toLocaleString(localeOf(lang))} ₫`
}

/** "2027-01-01" → "01/01/2027", the order both interface languages use. */
function shortDate(day: string) {
  return day.split('-').reverse().join('/')
}

export function SalaryPage() {
  const { t } = useLang()
  const money = useMoney()
  useDocumentTitle(t('Tính lương gross sang net'))

  const [gross, setGross] = useState('')
  const [customInsured, setCustomInsured] = useState(false)
  const [insured, setInsured] = useState('')
  const [dependents, setDependents] = useState(0)
  const [region, setRegion] = useState<Region>(1)
  const [period, setPeriod] = useState<SalaryPeriod>(() => periodAt())

  const grossAmount = Number(gross)
  const ready = grossAmount > 0 && (!customInsured || insured !== '')
  const insuredSalary = customInsured ? Number(insured) : grossAmount
  const result = ready
    ? grossToNet({ gross: grossAmount, insuredSalary, dependents, region, period })
    : null
  const belowMinimum = ready && insuredSalary < period.regionalMinimum[region]

  function periodLabel({ from, to }: SalaryPeriod) {
    return to
      ? t('{from} đến {to}', { from: shortDate(from), to: shortDate(to) })
      : t('Từ {from}', { from: shortDate(from) })
  }

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="text-3xl font-extrabold sm:text-4xl">{t('Tính lương gross sang net')}</h1>
      <p className="mt-2 text-muted">
        {t('Nhập lương gross mỗi tháng để xem số tiền thực nhận và từng khoản bị trừ.')}
      </p>

      <div className="mt-8 grid items-start gap-6 lg:grid-cols-[5fr_7fr]">
        <form className="card space-y-6 p-5 sm:p-6" onSubmit={(event) => event.preventDefault()}>
          <div>
            <label htmlFor="gross" className="mb-2 block text-sm font-semibold">
              {t('Lương gross mỗi tháng')}
            </label>
            <MoneyInput id="gross" value={gross} onChange={setGross} />
            {/* The full result sits below the form on small screens; keep the answer in view. */}
            {result && (
              <p aria-hidden="true" className="mt-3 flex justify-between font-semibold lg:hidden">
                <span>{t('Lương net')}</span>
                <span className="text-primary tabular-nums">{money(result.net)}</span>
              </p>
            )}
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t('Lương đóng bảo hiểm')}</legend>
            <div className="space-y-2">
              <Choice
                name="insured"
                checked={!customInsured}
                onSelect={() => setCustomInsured(false)}
              >
                {t('Bằng lương gross')}
              </Choice>
              <Choice
                name="insured"
                checked={customInsured}
                onSelect={() => setCustomInsured(true)}
              >
                {t('Mức khác')}
              </Choice>
            </div>
            {customInsured && (
              <div className="mt-3">
                <label htmlFor="insured-salary" className="mb-2 block text-sm text-muted">
                  {t('Mức lương ghi trên hồ sơ bảo hiểm')}
                </label>
                <MoneyInput id="insured-salary" value={insured} onChange={setInsured} />
              </div>
            )}
          </fieldset>

          <div>
            <label htmlFor="dependents" className="mb-2 block text-sm font-semibold">
              {t('Số người phụ thuộc')}
            </label>
            <select
              id="dependents"
              value={dependents}
              onChange={(event) => setDependents(Number(event.target.value))}
              className="input"
            >
              {Array.from({ length: MAX_DEPENDENTS + 1 }, (_, n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <fieldset>
            <legend className="mb-2 text-sm font-semibold">
              {t('Vùng nơi công ty hoạt động')}
            </legend>
            <div className="grid grid-cols-4 gap-2">
              {REGIONS.map(({ value, label }) => (
                <label
                  key={value}
                  className={`cursor-pointer rounded-xl border px-3 py-2.5 text-center text-sm font-semibold transition has-focus-visible:ring-4 has-focus-visible:ring-primary/30 ${
                    region === value
                      ? 'border-primary bg-primary-soft text-primary-dark'
                      : 'border-line text-muted hover:text-ink'
                  }`}
                >
                  <input
                    type="radio"
                    name="region"
                    className="sr-only"
                    checked={region === value}
                    onChange={() => setRegion(value)}
                    aria-label={t('Vùng {name}', { name: label })}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted">
              {t('Vùng chỉ ảnh hưởng khi lương đóng bảo hiểm trên {cap}.', {
                cap: money(insuranceCaps(period, region).unemployment),
              })}
            </p>
          </fieldset>

          <div>
            <label htmlFor="period" className="mb-2 block text-sm font-semibold">
              {t('Quy định áp dụng')}
            </label>
            <select
              id="period"
              value={period.id}
              onChange={(event) => {
                const next = SALARY_PERIODS.find(({ id }) => id === event.target.value)
                if (next) setPeriod(next)
              }}
              className="input"
            >
              {SALARY_PERIODS.map((item) => (
                <option key={item.id} value={item.id}>
                  {periodLabel(item)}
                </option>
              ))}
            </select>
          </div>
        </form>

        {result ? (
          <Result
            result={result}
            warning={
              belowMinimum
                ? t('Lương đóng bảo hiểm thấp hơn lương tối thiểu vùng ({min}).', {
                    min: money(period.regionalMinimum[region]),
                  })
                : null
            }
          />
        ) : (
          <p className="card p-6 text-muted">
            {customInsured && grossAmount > 0
              ? t('Nhập mức lương đóng bảo hiểm để xem kết quả.')
              : t('Kết quả hiện ở đây khi bạn nhập lương gross.')}
          </p>
        )}
      </div>

      <Rules period={period} />
    </div>
  )
}

function Choice(props: {
  name: string
  checked: boolean
  onSelect: () => void
  children: ReactNode
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3">
      <input
        type="radio"
        name={props.name}
        checked={props.checked}
        onChange={props.onSelect}
        className="h-4 w-4 accent-primary"
      />
      {props.children}
    </label>
  )
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-4 py-2 ${strong ? 'font-semibold' : ''}`}
    >
      <dt className={strong ? '' : 'text-muted'}>{label}</dt>
      <dd className="whitespace-nowrap tabular-nums">{value}</dd>
    </div>
  )
}

function Result({ result, warning }: { result: SalaryResult; warning: string | null }) {
  const { t, lang } = useLang()
  const rate = (percent: number) => percent.toLocaleString(localeOf(lang))
  const money = useMoney()
  const minus = (amount: number) => (amount ? `−${money(amount)}` : money(0))
  const millions = (amount: number) => amount / 1_000_000

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <div aria-live="polite">
          <h2 className="text-sm font-semibold text-muted">{t('Lương net mỗi tháng')}</h2>
          <p className="mt-1 text-4xl font-extrabold text-primary tabular-nums sm:text-5xl">
            {money(result.net)}
          </p>
        </div>
        {warning && (
          <p className="mt-4 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">
            {warning}
          </p>
        )}

        <dl className="mt-5 divide-y divide-line">
          <Row label={t('Lương gross')} value={money(result.gross)} strong />
          <Row
            label={t('Bảo hiểm xã hội ({rate}%)', { rate: rate(INSURANCE_PERCENT.social) })}
            value={minus(result.social)}
          />
          <Row
            label={t('Bảo hiểm y tế ({rate}%)', { rate: rate(INSURANCE_PERCENT.health) })}
            value={minus(result.health)}
          />
          <Row
            label={t('Bảo hiểm thất nghiệp ({rate}%)', {
              rate: rate(INSURANCE_PERCENT.unemployment),
            })}
            value={minus(result.unemployment)}
          />
          <Row label={t('Thuế thu nhập cá nhân')} value={minus(result.tax)} />
          <Row label={t('Lương net')} value={money(result.net)} strong />
        </dl>
      </section>

      <section className="card p-5 sm:p-6">
        <h2 className="text-lg font-bold">{t('Cách tính thuế')}</h2>
        <dl className="mt-3 divide-y divide-line">
          <Row label={t('Thu nhập sau khi trừ bảo hiểm')} value={money(result.incomeBeforeTax)} />
          <Row label={t('Giảm trừ bản thân')} value={minus(result.selfDeduction)} />
          <Row label={t('Giảm trừ người phụ thuộc')} value={minus(result.dependentDeduction)} />
          <Row label={t('Thu nhập tính thuế')} value={money(result.taxableIncome)} strong />
        </dl>

        {result.taxLines.length === 0 ? (
          <p className="mt-4 text-sm text-muted">{t('Thu nhập này chưa phải nộp thuế.')}</p>
        ) : (
          <table className="mt-5 w-full text-sm tabular-nums">
            <thead>
              <tr className="border-b border-line text-left text-muted">
                <th className="py-2 font-semibold">{t('Phần thu nhập')}</th>
                <th className="py-2 text-right font-semibold">{t('Thuế suất')}</th>
                <th className="py-2 text-right font-semibold">{t('Tiền thuế')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.taxLines.map((line) => (
                <tr key={line.percent}>
                  <td className="py-2 pr-2">
                    {line.upTo === Infinity
                      ? t('Trên {from} triệu', { from: millions(line.from) })
                      : line.from === 0
                        ? t('Đến {to} triệu', { to: millions(line.upTo) })
                        : t('Trên {from} đến {to} triệu', {
                            from: millions(line.from),
                            to: millions(line.upTo),
                          })}
                  </td>
                  <td className="py-2 text-right">{line.percent}%</td>
                  <td className="py-2 text-right whitespace-nowrap">{money(line.tax)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}

function Rules({ period }: { period: SalaryPeriod }) {
  const { t } = useLang()
  const money = useMoney()
  return (
    <section className="mt-10 text-sm text-muted">
      <h2 className="text-lg font-bold text-ink">{t('Căn cứ tính')}</h2>
      <ul className="mt-3 list-disc space-y-2 pl-5">
        <li>
          {t('Thuế 5 bậc, giảm trừ bản thân {self} và mỗi người phụ thuộc {dependent}:', {
            self: money(DEDUCTION.self),
            dependent: money(DEDUCTION.dependent),
          })}{' '}
          {t('Luật Thuế thu nhập cá nhân 109/2025/QH15.')}
        </li>
        <li>
          {t(
            'Bảo hiểm xã hội và y tế tính trên tối đa {cap}, bằng 20 lần mức tham chiếu {level}:',
            {
              cap: money(insuranceCaps(period, 1).socialHealth),
              level: money(period.referenceLevel),
            },
          )}{' '}
          {t(period.referenceSource)}.
        </li>
        <li>
          {t('Bảo hiểm thất nghiệp tính trên tối đa 20 lần lương tối thiểu vùng:')}{' '}
          {t(period.minimumSource)}.
        </li>
        <li>
          {t(
            'Áp dụng cho người Việt Nam cư trú, hợp đồng từ 3 tháng trở lên. Phụ cấp miễn thuế, thử việc và khoản giảm trừ khác chưa được tính.',
          )}
        </li>
      </ul>
    </section>
  )
}
