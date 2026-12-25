import {
  CAP_MULTIPLE,
  DEDUCTION,
  INSURANCE_PERCENT,
  TAX_BRACKETS,
  type Region,
  type SalaryPeriod,
} from './salaryRules'

export interface SalaryInput {
  /** Monthly gross salary, đồng. */
  gross: number
  /** Salary the insurance is paid on; the whole gross when left out. */
  insuredSalary?: number
  dependents: number
  region: Region
  period: SalaryPeriod
}

export interface TaxLine {
  percent: number
  from: number
  /** Infinity for the last bracket. */
  upTo: number
  /** Part of the taxable income that falls in this bracket. */
  amount: number
  tax: number
}

export interface SalaryResult {
  gross: number
  social: number
  health: number
  unemployment: number
  insurance: number
  /** Highest salary each insurance is charged on. */
  caps: { socialHealth: number; unemployment: number }
  incomeBeforeTax: number
  selfDeduction: number
  dependentDeduction: number
  taxableIncome: number
  taxLines: TaxLine[]
  tax: number
  net: number
}

/** Whole đồng, half up. Multiplying before dividing keeps the product exact (percent ≤ 1 decimal). */
function percentOf(amount: number, percent: number) {
  return Math.round((amount * (percent * 10)) / 1000)
}

export function insuranceCaps(period: SalaryPeriod, region: Region) {
  return {
    socialHealth: CAP_MULTIPLE * period.referenceLevel,
    unemployment: CAP_MULTIPLE * period.regionalMinimum[region],
  }
}

export function taxLinesOf(taxableIncome: number): TaxLine[] {
  const lines: TaxLine[] = []
  let from = 0
  for (const { upTo, percent } of TAX_BRACKETS) {
    if (taxableIncome <= from) break
    const amount = Math.min(taxableIncome, upTo) - from
    lines.push({ percent, from, upTo, amount, tax: percentOf(amount, percent) })
    from = upTo
  }
  return lines
}

/** Monthly gross → net for a resident employee on a contract of three months or more. */
export function grossToNet(input: SalaryInput): SalaryResult {
  const { gross, dependents, region, period } = input
  const insuredSalary = input.insuredSalary ?? gross
  const caps = insuranceCaps(period, region)

  const socialHealthBase = Math.min(insuredSalary, caps.socialHealth)
  const social = percentOf(socialHealthBase, INSURANCE_PERCENT.social)
  const health = percentOf(socialHealthBase, INSURANCE_PERCENT.health)
  const unemployment = percentOf(
    Math.min(insuredSalary, caps.unemployment),
    INSURANCE_PERCENT.unemployment,
  )
  const insurance = social + health + unemployment

  const incomeBeforeTax = gross - insurance
  const dependentDeduction = dependents * DEDUCTION.dependent
  const taxableIncome = Math.max(0, incomeBeforeTax - DEDUCTION.self - dependentDeduction)
  const taxLines = taxLinesOf(taxableIncome)
  const tax = taxLines.reduce((sum, line) => sum + line.tax, 0)

  return {
    gross,
    social,
    health,
    unemployment,
    insurance,
    caps,
    incomeBeforeTax,
    selfDeduction: DEDUCTION.self,
    dependentDeduction,
    taxableIncome,
    taxLines,
    tax,
    net: incomeBeforeTax - tax,
  }
}
