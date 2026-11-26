import type { FireInputs, MortgageInput, PersonInputs } from '../../src/types/inputs'
import { firePlanInputs } from './firePlanInputs'

export interface FireScenario {
  id: string
  source: 'golden' | 'property'
  title: string
  build: () => FireInputs
}

export function rng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    return state / 2 ** 32
  }
}

export function person(
  id: string,
  dateOfBirth: string,
  superBalance = 0,
): PersonInputs {
  return {
    id,
    dateOfBirth,
    superBalance,
    annualSalaryExcludingSuper: 0,
    annualBonus: 0,
    annualSalarySacrifice: 0,
    annualTaxDeductions: 0,
    bonusQualifiesForSuper: false,
  }
}

export function inputs(overrides: Partial<FireInputs> = {}): FireInputs {
  const defaults = firePlanInputs()
  const result: FireInputs = {
    ...defaults,
    assumptions: {
      ...defaults.assumptions,
      inflation: 0.025,
      nonSuperNominalReturnAfterFeesBeforeTax: 0.05,
      superNominalReturnAfterFeesBeforeTax: 0.06,
      targetAge: 70,
    },
    nonSuper: { ...defaults.nonSuper, balance: 50_000 },
    ...overrides,
  }
  if (overrides.people !== undefined && overrides.nonSuper === undefined) {
    result.nonSuper.ownershipShareByPerson = Object.fromEntries(
      result.people.map((person) => [person.id, 1 / result.people.length]),
    )
    result.nonSuper.futureAdditionsOwnershipShareByPerson = { ...result.nonSuper.ownershipShareByPerson }
  }
  return result
}

export function mortgage(overrides: Partial<MortgageInput> = {}): MortgageInput {
  return {
    id: 'mortgage',
    name: 'Synthetic mortgage',
    type: 'mortgage',
    currentPrincipalBalance: 1_000,
    scheduledMonthlyRepaymentExcludingFees: 110,
    annualInterestRate: 0.12,
    annualFees: 120,
    repaymentType: 'principalAndInterest',
    currentOffsetBalance: 0,
    minimumRingfencedOffsetBalance: 0,
    prioritiseOffsetDuringAccumulation: overrides.mortgageAtRetirement === 'pay_off',
    mortgageAtRetirement: 'continue_repayments',
    ...overrides,
  }
}

function goldenInputs(people: PersonInputs[], targetAge: number): FireInputs {
  const model = firePlanInputs()
  model.household.relationshipStatus = people.length === 1 ? 'single' : 'couple'
  model.assumptions.targetAge = targetAge
  model.people = people
  model.nonSuper = {
    balance: 0,
    ownershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
    futureAdditionsOwnershipShareByPerson: Object.fromEntries(people.map(({ id }) => [id, 1 / people.length])),
  }
  return model
}

function continuedMortgageHousehold(offset: number): FireInputs {
  const model = goldenInputs([person('single', '1960-01-15')], 68)
  model.nonSuper.balance = 10_000
  model.debts = [mortgage({
    currentOffsetBalance: offset,
    minimumRingfencedOffsetBalance: offset,
  })]
  return model
}

export const goldenFireScenarios = [
  {
    id: 'golden-1',
    source: 'golden',
    title: 'scenario 1: a single person reaches FIRE before age 60 without a mortgage',
    build: () => goldenInputs([person('single', '1990-01-15')], 61),
  },
  {
    id: 'golden-2-3',
    source: 'golden',
    title: 'scenarios 2 and 3: a couple FIREs before 60 and shares an access month',
    build: () => goldenInputs(
      [person('a', '1990-01-05'), person('b', '1990-01-20')],
      61,
    ),
  },
  {
    id: 'golden-4',
    source: 'golden',
    title: 'scenario 4: a three-year age gap keeps the younger spouse locked',
    build: () => goldenInputs(
      [person('older', '1966-08-15'), person('younger', '1969-08-15')],
      61,
    ),
  },
  {
    id: 'golden-7',
    source: 'golden',
    title: 'scenarios 7 and 8: continued mortgage interest uses only the minimum offset',
    build: () => continuedMortgageHousehold(0),
  },
  {
    id: 'golden-8',
    source: 'golden',
    title: 'scenarios 7 and 8: continued mortgage interest uses only the minimum offset',
    build: () => continuedMortgageHousehold(400),
  },
  {
    id: 'golden-16-18-47',
    source: 'golden',
    title: 'scenarios 16–18 and 47: opening payoff uses accessible assets and preserves offset',
    build: () => {
      const modelInputs = goldenInputs([person('single', '1960-01-15')], 68)
      modelInputs.nonSuper.balance = 2_000
      modelInputs.debts = [mortgage({
        mortgageAtRetirement: 'pay_off',
        currentOffsetBalance: 400,
        minimumRingfencedOffsetBalance: 400,
      })]
      return modelInputs
    },
  },
  {
    id: 'golden-40',
    source: 'golden',
    title: 'scenario 40: a positive target legacy is independently preserved',
    build: () => {
      const modelInputs = goldenInputs([person('single', '1960-01-15')], 68)
      modelInputs.nonSuper.balance = 500
      modelInputs.assumptions.targetEndingBalanceReal = 500
      return modelInputs
    },
  },
  {
    id: 'golden-h5',
    source: 'golden',
    title: 'hardening H5: pay_off with retained excess offset matches the reference search',
    build: () => {
      const modelInputs = goldenInputs([person('single', '1960-01-15')], 68)
      modelInputs.people[0]!.annualSalaryExcludingSuper = 12_000
      modelInputs.nonSuper.balance = 0
      modelInputs.debts = [mortgage({
        mortgageAtRetirement: 'pay_off',
        currentOffsetBalance: 900,
        minimumRingfencedOffsetBalance: 400,
      })]
      return modelInputs
    },
  },
] as const satisfies readonly FireScenario[]

export function buildGoldenFireScenario(id: (typeof goldenFireScenarios)[number]['id']): FireInputs {
  const scenario = goldenFireScenarios.find((scenario) => scenario.id === id)
  if (scenario === undefined) throw new Error(`Unknown golden FIRE scenario: ${id}`)
  return scenario.build()
}

export function finiteValueHouseholds(): FireInputs[] {
  const random = rng(22_001)
  return Array.from({ length: 12 }, () => {
    const model = inputs()
    model.nonSuper.balance = 20_000 + Math.floor(random() * 180_000)
    model.expenses = [
      {
        id: 'living',
        name: 'Living',
        annualAmount: Math.floor(random() * 24_000),
        inflationMultiplier: random() < 0.25 ? 0 : 1,
      },
    ]
    model.assumptions.inflation = random() * 0.05
    model.assumptions.nonSuperNominalReturnAfterFeesBeforeTax = random() * 0.08
    model.assumptions.superNominalReturnAfterFeesBeforeTax =
      random() * 0.09
    model.people[0]!.superBalance = Math.floor(random() * 200_000)
    return model
  })
}

export function ringfencedOffsetHousehold(): FireInputs {
  const loan = mortgage({ currentOffsetBalance: 400, minimumRingfencedOffsetBalance: 400 })
  const model = inputs({
    debts: [loan],
    nonSuper: {
      balance: 2_000,
      ownershipShareByPerson: { 'person-a': 1 },
      futureAdditionsOwnershipShareByPerson: { 'person-a': 1 },
    },
  })
  return model
}

export function retirementContributionsHousehold(): FireInputs {
  const model = inputs()
  model.people[0]!.annualSalaryExcludingSuper = 120_000
  return model
}

export function additionalWorkHouseholds(): FireInputs[] {
  const random = rng(22_034)
  return Array.from({ length: 6 }, () => {
    const model = inputs()
    model.nonSuper.balance = 10_000 + Math.floor(random() * 90_000)
    model.people[0]!.annualSalaryExcludingSuper =
      60_000 + Math.floor(random() * 100_000)
    return model
  })
}

export function youngestTargetAgeHousehold(): FireInputs {
  const model = inputs()
  model.household.relationshipStatus = 'couple'
  model.people = [
    person('older', '1958-03-20'),
    person('youngest', '1960-11-25'),
  ]
  model.nonSuper.ownershipShareByPerson = { older: 0.5, youngest: 0.5 }
  model.nonSuper.futureAdditionsOwnershipShareByPerson = { older: 0.5, youngest: 0.5 }
  model.assumptions.targetAge = 70
  return model
}

export function longProjectionHousehold(): FireInputs {
  const model = inputs()
  model.people = [person('person-a', '1990-01-15', 25_000)]
  model.assumptions.targetAge = 100
  model.nonSuper.balance = 100_000
  model.people[0]!.annualSalaryExcludingSuper = 60_000
  return model
}

function generatedScenarios(
  idPrefix: string,
  title: string,
  households: FireInputs[],
): FireScenario[] {
  return households.map((household, index) => ({
    id: `${idPrefix}-${index}`,
    source: 'property',
    title,
    build: () => structuredClone(household),
  }))
}

export const propertyFireScenarios: readonly FireScenario[] = [
  ...generatedScenarios(
    'property-22001',
    'returns only finite numeric values for constrained synthetic households',
    finiteValueHouseholds(),
  ),
  {
    id: 'property-ringfenced-offset',
    source: 'property',
    title: 'never exposes or withdraws ring-fenced offset cash',
    build: ringfencedOffsetHousehold,
  },
  {
    id: 'property-retirement-contributions',
    source: 'property',
    title: 'stops super contributions throughout the returned retirement projection',
    build: retirementContributionsHousehold,
  },
  ...generatedScenarios(
    'property-22034',
    'keeps financial independence fixed and shifts FIRE for additional work',
    additionalWorkHouseholds(),
  ),
  {
    id: 'property-youngest-target-age',
    source: 'property',
    title: 'is deterministic and ends at the youngest person target-age month',
    build: youngestTargetAgeHousehold,
  },
  {
    id: 'property-long-projection',
    source: 'property',
    title: 'keeps long-projection balances and cash flows finite',
    build: longProjectionHousehold,
  },
]

export const allFireScenarios: readonly FireScenario[] = [
  ...goldenFireScenarios,
  ...propertyFireScenarios,
]
