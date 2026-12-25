import { grossToNet, taxLinesOf, type SalaryInput } from './salary'
import { periodAt, SALARY_PERIODS } from './salaryRules'

const [h2of2026, from2027] = SALARY_PERIODS

function net(input: Partial<SalaryInput> & { gross: number }) {
  return grossToNet({ dependents: 0, region: 1, period: h2of2026, ...input })
}

describe('grossToNet', () => {
  // Same inputs typed into TopCV's calculator (or its published examples), read 2026-12-25.
  it.each([
    [{ gross: 25_000_000 }, 2_625_000, 343_750, 22_031_250],
    [{ gross: 28_491_620 }, 2_991_620, 500_000, 25_000_000],
    [{ gross: 26_025_000, insuredSalary: 5_000_000 }, 525_000, 500_000, 25_000_000],
    [{ gross: 27_000_000, insuredSalary: 15_000_000 }, 1_575_000, 496_250, 24_928_750],
    [{ gross: 120_000_000, region: 4 as const }, 5_547_000, 20_185_900, 94_267_100],
    [{ gross: 200_000_000, region: 2 as const, dependents: 1 }, 5_753_000, 45_891_450, 148_355_550],
    [
      { gross: 123_456_789, region: 2 as const, dependents: 1, period: from2027 },
      5_823_000,
      19_280_137,
      98_353_652,
    ],
  ])('matches the reference calculator for %o', (input, insurance, tax, expected) => {
    const result = net(input)
    expect(result.insurance).toBe(insurance)
    expect(result.tax).toBe(tax)
    expect(result.net).toBe(expected)
  })

  it('stops social and health insurance at 20 × the reference level', () => {
    const atCap = net({ gross: 50_600_000 })
    const above = net({ gross: 50_600_100 })
    expect([atCap.social, atCap.health]).toEqual([4_048_000, 759_000])
    expect([above.social, above.health]).toEqual([4_048_000, 759_000])
    expect(net({ gross: 50_599_900 }).social).toBe(4_047_992)
    expect(above.unemployment).toBe(506_001)
  })

  it('stops unemployment insurance at 20 × the regional minimum wage of the period', () => {
    const at = (period: typeof h2of2026) =>
      ([1, 2, 3, 4] as const).map(
        (region) => net({ gross: 500_000_000, region, period }).unemployment,
      )
    expect(at(h2of2026)).toEqual([1_062_000, 946_000, 828_000, 740_000])
    expect(at(from2027)).toEqual([1_140_000, 1_016_000, 890_000, 808_000])
  })

  it('charges no tax until income passes the deductions', () => {
    expect(net({ gross: 17_318_436 }).tax).toBe(0)
    expect(net({ gross: 5_000_000 })).toMatchObject({ taxableIncome: 0, tax: 0, net: 4_475_000 })
    expect(net({ gross: 24_000_000, dependents: 1 }).tax).toBe(0)
    expect(net({ gross: 24_000_000 }).tax).toBeGreaterThan(0)
  })

  it('always adds up to the gross salary', () => {
    for (let gross = 1; gross < 400_000_000; gross += 1_234_567) {
      const r = net({ gross, dependents: gross % 3 })
      expect(r.net + r.tax + r.social + r.health + r.unemployment).toBe(gross)
    }
  })
})

describe('taxLinesOf', () => {
  it.each([
    [0, 0, 0],
    [10_000_000, 1, 500_000],
    [30_000_000, 2, 2_500_000],
    [60_000_000, 3, 8_500_000],
    [100_000_000, 4, 20_500_000],
    [100_000_100, 5, 20_500_035],
  ])('splits %d into brackets', (income, count, tax) => {
    const lines = taxLinesOf(income)
    expect(lines).toHaveLength(count)
    expect(lines.reduce((sum, line) => sum + line.tax, 0)).toBe(tax)
    expect(lines.reduce((sum, line) => sum + line.amount, 0)).toBe(income)
  })
})

describe('periodAt', () => {
  it('switches at midnight in Vietnam, not in UTC', () => {
    expect(periodAt(new Date('2026-12-31T16:59:59Z'))).toBe(h2of2026)
    expect(periodAt(new Date('2026-12-31T17:00:00Z'))).toBe(from2027)
  })
})
