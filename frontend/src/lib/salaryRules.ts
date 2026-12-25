/**
 * Every figure the salary calculator uses, with its legal source and effective date.
 * To follow a new decree, add a period to `SALARY_PERIODS`; the calculation stays unchanged.
 * Figures last checked: 2026-12-25.
 */

export type Region = 1 | 2 | 3 | 4

export interface TaxBracket {
  /** Upper edge of the monthly taxable income (đồng), inclusive; Infinity for the last one. */
  upTo: number
  percent: number
}

export interface SalaryPeriod {
  id: string
  /** First day the figures apply, `YYYY-MM-DD` in Vietnam. */
  from: string
  /** Last known day, null while no later change has been published. */
  to: string | null
  /** Reference level (mức tham chiếu), equal to the base salary while that still exists. */
  referenceLevel: number
  regionalMinimum: Record<Region, number>
  /** Short names of the documents behind `referenceLevel` and `regionalMinimum`. */
  referenceSource: string
  minimumSource: string
}

/**
 * Employee contributions, as a percentage of the insured salary.
 * Social 8%: Law on Social Insurance 41/2024/QH15, art. 33. Health 1.5% (a third of 4.5%):
 * Decree 188/2025/NĐ-CP, art. 6. Unemployment 1%: Employment Law 74/2025/QH15, art. 33.
 */
export const INSURANCE_PERCENT = { social: 8, health: 1.5, unemployment: 1 } as const

/**
 * Social and health insurance stop at 20 × the reference level; unemployment insurance stops at
 * 20 × the regional minimum wage (same laws as above; the latter since 2026-01-01).
 */
export const CAP_MULTIPLE = 20

/**
 * Monthly deductions, đồng: Personal Income Tax Law 109/2025/QH15, art. 10 (and Resolution
 * 110/2025/UBTVQH15), from tax year 2026. Text: https://luatminhkhue.vn/van-ban/luat-thue-thu-nhap-ca-nhan-nam-2025.aspx
 */
export const DEDUCTION = { self: 15_500_000, dependent: 6_200_000 } as const

/** Progressive tax on salaries: Law 109/2025/QH15, art. 9; art. 29 applies it from tax year 2026. */
export const TAX_BRACKETS: readonly TaxBracket[] = [
  { upTo: 10_000_000, percent: 5 },
  { upTo: 30_000_000, percent: 10 },
  { upTo: 60_000_000, percent: 20 },
  { upTo: 100_000_000, percent: 30 },
  { upTo: Infinity, percent: 35 },
]

/** Oldest first. */
export const SALARY_PERIODS: readonly [SalaryPeriod, ...SalaryPeriod[]] = [
  {
    id: '2026-07',
    from: '2026-07-01',
    to: '2026-12-31',
    // https://hatinh.gov.vn/vi/bai-viet/chinh-thuc-tang-luong-co-so-len-2530000-dongthang-tu-0172026
    referenceLevel: 2_530_000,
    referenceSource: 'Nghị định 161/2026/NĐ-CP',
    regionalMinimum: { 1: 5_310_000, 2: 4_730_000, 3: 4_140_000, 4: 3_700_000 },
    minimumSource: 'Nghị định 293/2025/NĐ-CP',
  },
  {
    id: '2027-01',
    from: '2027-01-01',
    to: null,
    referenceLevel: 2_530_000,
    referenceSource: 'Nghị định 161/2026/NĐ-CP',
    // https://hcc.nghean.gov.vn/tin-tong-hop/nghi-dinh-so-399-2026-nd-cp-quy-dinh-muc-luong-toi-thieu-tu-01-01-2027-2829.html
    regionalMinimum: { 1: 5_700_000, 2: 5_080_000, 3: 4_450_000, 4: 4_040_000 },
    minimumSource: 'Nghị định 399/2026/NĐ-CP',
  },
]

/** The period in force at `now`, by the calendar in Vietnam (UTC+7, no daylight saving). */
export function periodAt(now: Date = new Date()): SalaryPeriod {
  const today = new Date(now.getTime() + 7 * 3_600_000).toISOString().slice(0, 10)
  return SALARY_PERIODS.findLast((period) => period.from <= today) ?? SALARY_PERIODS[0]
}
