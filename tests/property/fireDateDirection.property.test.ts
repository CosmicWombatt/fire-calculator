import { expect, it } from 'vitest'

import { calculateFirePlan, FireInputValidationError } from '../../src/model/calculateFirePlan'
import type { FireInputs, ISODate } from '../../src/types/inputs'
import { allFireScenarios, inputs, mortgage, person, rng } from '../helpers/fireScenarioRegistry'

interface Variant {
  name: string
  change: (inputs: FireInputs) => void
  measure: (inputs: FireInputs) => number
  allowZeroRegistryMeasure?: boolean
}

function buildWorkingHouseholds() {
  const random = rng(16_101)
  const draw = (min: number, max: number) => min + random() * (max - min)
  const dayMs = 86_400_000
  const firstBirthDay = Date.UTC(1968, 0, 1) / dayMs
  const afterLastBirthDay = Date.UTC(1973, 0, 1) / dayMs

  return Array.from({ length: 16 }, (_, index) => {
    const single = index % 2 === 0
    const people = Array.from({ length: single ? 1 : 2 }, (_, personIndex) => {
      const birthDate = new Date(Math.floor(draw(firstBirthDay, afterLastBirthDay)) * dayMs)
        .toISOString().slice(0, 10)
      return {
        ...person(`person-${personIndex + 1}`, birthDate, Math.floor(draw(95_000, 360_000))),
        annualSalaryExcludingSuper: Math.floor(single ? draw(145_000, 205_000) : draw(115_000, 175_000)),
      }
    })
    const household = inputs({ asOfDate: '2026-07-01', people })
    household.household.relationshipStatus = single ? 'single' : 'couple'
    household.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = draw(0.04, 0.08)
    household.assumptions.superNominalReturnAfterFeesBeforeTax = draw(0.05, 0.08)
    household.assumptions.incomeReturnShare = draw(0.3, 0.6)
    household.assumptions.frankingCreditRate = draw(0, 0.4)
    household.nonSuper.balance = Math.floor(draw(45_000, 180_000))
    household.expenses = [{
      id: 'living',
      name: 'Living',
      annualAmount: Math.floor(single ? draw(57_000, 80_000) : draw(83_000, 106_000)),
    }]
    if (index % 4 >= 2) {
      household.debts = [mortgage({
        mortgageAtRetirement: index % 8 < 4 ? 'pay_off' : 'continue_repayments',
        currentPrincipalBalance: Math.floor(draw(120_000, 260_000)),
        scheduledMonthlyRepaymentExcludingFees: Math.floor(draw(1_600, 2_400)),
        annualInterestRate: 0.05,
      })]
    }

    return {
      id: `working-${index + 1}`,
      source: 'generated' as const,
      build: () => structuredClone(household),
    }
  })
}

const generatedHouseholds = buildWorkingHouseholds()

function validatedPlan(inputs: FireInputs, context: string, skipped: string[]) {
  try {
    const plan = calculateFirePlan(inputs)
    if (plan.validation.authoritativeRetirementSimulationValidated === false) {
      const reason = plan.warnings.find(({ code }) => code === 'AUTHORITATIVE_SIMULATION_INCONSISTENCY')
      throw new Error(`${context}: ${reason?.message ?? 'Authoritative retirement simulation validation failed'}`)
    }
    return plan
  } catch (error) {
    if (!(error instanceof FireInputValidationError)) throw error
    const reasons = error.errors.map(({ path, message }) => `${path}: ${message}`).join(', ')
    skipped.push(`${context}: ${reasons}`)
    return undefined
  }
}

function noLaterThan(left: ISODate | null, right: ISODate | null): boolean {
  return right === null || (left !== null && left <= right)
}

function annualExpenses(inputs: FireInputs): number {
  return inputs.expenses.reduce((total, { annualAmount }) => total + annualAmount, 0)
}

// minMoved is about half the moves measured when the test was written (37, 9, 15 and 17).
function checkDirection(direction: 'no earlier' | 'no later', variants: Variant[], minMoved: number) {
  const comparisons = variants.map((variant) => ({ ...variant, registryCount: 0, moved: 0 }))
  const registrySkipped: string[] = []
  const generatedSkipped: string[] = []
  let laterGeneratedBases = 0
  const variantNames = variants.map(({ name }) => name).join(', ')

  for (const { id, source, build } of [...allFireScenarios, ...generatedHouseholds]) {
    const generated = source === 'generated'
    const skipped = generated ? generatedSkipped : registrySkipped
    const baseInputs = build()
    const base = validatedPlan(baseInputs, `${id} base for ${variantNames}`, skipped)
    if (base === undefined) continue
    if (generated && base.fireDate !== null && base.fireDate > base.projectionStartDate) {
      laterGeneratedBases++
    }

    for (const variant of comparisons) {
      const context = `${id}, ${variant.name}`
      const variantInputs = structuredClone(baseInputs)
      variant.change(variantInputs)
      const baseMeasure = variant.measure(baseInputs)
      // The registry includes households with zero expenses, which scaling leaves at zero.
      if (generated || !variant.allowZeroRegistryMeasure || baseMeasure !== 0) {
        expect(variant.measure(variantInputs), `${context}: changed input`).toBeGreaterThan(baseMeasure)
      }

      const changed = validatedPlan(variantInputs, context, skipped)
      if (changed === undefined) continue

      for (const field of ['fireDate', 'financialIndependenceDate'] as const) {
        const baseDate = base[field]
        const variantDate = changed[field]
        const inOrder = direction === 'no later'
          ? noLaterThan(variantDate, baseDate)
          : noLaterThan(baseDate, variantDate)
        if (!inOrder) {
          const details = generated
            ? `\nBase inputs: ${JSON.stringify(baseInputs)}\nVariant inputs: ${JSON.stringify(variantInputs)}`
            : ''
          throw new Error(`${context}, ${field}: base=${baseDate}, variant=${variantDate}${details}`)
        }
      }
      if (!generated) variant.registryCount++
      if (changed.fireDate !== base.fireDate) variant.moved++
    }
  }

  for (const { name, registryCount } of comparisons) {
    expect(registryCount, `${name}: registry scenarios compared; skipped: ${registrySkipped.join('; ')}`)
      .toBeGreaterThanOrEqual(25)
  }
  expect(generatedSkipped, 'generated households with input-validation errors').toEqual([])
  expect(laterGeneratedBases, 'generated bases reaching FIRE after the projection start month')
    .toBeGreaterThanOrEqual(10)
  const moved = comparisons.map(({ name, moved }) => `${name}: ${moved}`).join(', ')
  expect(comparisons.reduce((total, variant) => total + variant.moved, 0), `FIRE dates moved (${moved})`)
    .toBeGreaterThanOrEqual(minMoved)
}

it('more spending never brings the FIRE date earlier', () => {
  checkDirection('no earlier', [
    {
      name: 'all expenses increased by 10%',
      measure: annualExpenses,
      allowZeroRegistryMeasure: true,
      change: (inputs) => {
        for (const expense of inputs.expenses) expense.annualAmount *= 1.10
      },
    },
    {
      name: 'extra $1,200 annual expense',
      measure: annualExpenses,
      change: (inputs) => {
        inputs.expenses.push({ id: 'direction-extra', name: 'Extra', annualAmount: 1_200 })
      },
    },
  ], 18)
}, 60_000)

it('a higher non-super return never pushes the FIRE date later', () => {
  checkDirection('no later', [{
    name: 'non-super return increased by 1 percentage point',
    measure: (inputs) => inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax,
    change: (inputs) => {
      inputs.assumptions.nonSuperNominalReturnAfterFeesBeforeTax += 0.01
    },
  }], 4)
}, 60_000)

it('a higher super return never pushes the FIRE date later', () => {
  checkDirection('no later', [{
    name: 'super return increased by 1 percentage point',
    measure: (inputs) => inputs.assumptions.superNominalReturnAfterFeesBeforeTax,
    change: (inputs) => {
      inputs.assumptions.superNominalReturnAfterFeesBeforeTax += 0.01
    },
  }], 7)
}, 60_000)

it('more starting non-super never pushes the FIRE date later', () => {
  checkDirection('no later', [{
    name: 'starting non-super increased by $50,000',
    measure: (inputs) => inputs.nonSuper.balance,
    change: (inputs) => {
      inputs.nonSuper.balance += 50_000
    },
  }], 8)
}, 60_000)
