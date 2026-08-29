import type {
  DebtRecyclingComparisonInput,
  InvestmentOwnership,
  RecyclingTrancheStrategy,
} from '../../types/debtRecycling'
import type { ISODate } from '../../types/inputs'
import { parseMoneyDraft, parsePercentDraft } from '../calculator/numericDraft'

export interface DebtRecyclingDraft {
  relationshipStatus: 'single' | 'couple'
  yourTaxableIncome: string
  partnerTaxableIncome: string
  currentLoanBalance: string
  annualInterestRatePercent: string
  monthlyRepayment: string
  currentOffsetBalance: string
  monthlyExcessCash: string
  expectedInvestmentReturnPercent: string
  incomeReturnSharePercent: string
  frankingCreditRatePercent: string
  inflationPercent: string
  directOwnership: 'you' | 'partner' | 'joint50'
  debtRecyclingOwnership: 'you' | 'partner' | 'joint50'
  trancheStrategy: '25000' | '50000' | '100000' | '200000' | 'ladder'
}

export interface DebtRecyclingDraftError {
  field: keyof DebtRecyclingDraft
  message: string
}

export type DebtRecyclingDraftSubmission =
  | { valid: true; input: DebtRecyclingComparisonInput }
  | { valid: false; errors: DebtRecyclingDraftError[] }

export const defaultDebtRecyclingDraft: DebtRecyclingDraft = {
  relationshipStatus: 'couple',
  yourTaxableIncome: '145000',
  partnerTaxableIncome: '105000',
  currentLoanBalance: '460000',
  annualInterestRatePercent: '5.8',
  monthlyRepayment: '3200',
  currentOffsetBalance: '30000',
  monthlyExcessCash: '2000',
  expectedInvestmentReturnPercent: '5.5',
  incomeReturnSharePercent: '35',
  frankingCreditRatePercent: '17',
  inflationPercent: '2.5',
  directOwnership: 'joint50',
  debtRecyclingOwnership: 'you',
  trancheStrategy: '50000',
}

function ownership(
  value: DebtRecyclingDraft['directOwnership'],
  relationshipStatus: DebtRecyclingDraft['relationshipStatus'],
): InvestmentOwnership {
  if (relationshipStatus === 'single' || value === 'you') {
    return { type: 'person', personId: 'you' }
  }
  if (value === 'partner') return { type: 'person', personId: 'partner' }
  return { type: 'joint50', personAId: 'you', personBId: 'partner' }
}

function trancheStrategy(
  value: DebtRecyclingDraft['trancheStrategy'],
): RecyclingTrancheStrategy {
  if (value === 'ladder') return { type: 'ladder' }
  return {
    type: 'fixed',
    trancheNominal: Number(value) as 25_000 | 50_000 | 100_000 | 200_000,
  }
}

export function debtRecyclingInputFromDraft(
  draft: DebtRecyclingDraft,
  asOfDate: ISODate,
): DebtRecyclingDraftSubmission {
  const errors: DebtRecyclingDraftError[] = []
  const money = (
    field: keyof DebtRecyclingDraft,
    minimum: number,
    label: string,
  ): number | null => {
    const parsed = parseMoneyDraft(String(draft[field]))
    if (!parsed.valid || parsed.value < minimum) {
      errors.push({ field, message: `${label} must be ${minimum === 0 ? 'zero or more' : 'greater than zero'}.` })
      return null
    }
    return parsed.value
  }
  const percent = (
    field: keyof DebtRecyclingDraft,
    minimum: number,
    maximum: number | null,
    label: string,
  ): number | null => {
    const parsed = parsePercentDraft(String(draft[field]))
    if (
      !parsed.valid ||
      parsed.value < minimum ||
      (maximum !== null && parsed.value > maximum)
    ) {
      errors.push({ field, message: `${label} is outside the supported range.` })
      return null
    }
    return parsed.value / 100
  }

  const yourIncome = money('yourTaxableIncome', 0, 'Taxable income')
  const partnerIncome = draft.relationshipStatus === 'couple'
    ? money('partnerTaxableIncome', 0, 'Partner taxable income')
    : 0
  const loan = money('currentLoanBalance', Number.MIN_VALUE, 'Home loan balance')
  const repayment = money('monthlyRepayment', Number.MIN_VALUE, 'Monthly repayment')
  const offset = money('currentOffsetBalance', 0, 'Offset balance')
  const excess = money('monthlyExcessCash', 0, 'Monthly excess cash')
  const rate = percent('annualInterestRatePercent', 0, null, 'Interest rate')
  const investmentReturn = percent('expectedInvestmentReturnPercent', -99.999, null, 'Investment return')
  const incomeShare = percent('incomeReturnSharePercent', 0, 100, 'Income share')
  const franking = percent('frankingCreditRatePercent', 0, 100, 'Franking credits')
  const inflation = percent('inflationPercent', -99.999, null, 'Inflation')

  if (
    loan !== null &&
    repayment !== null &&
    rate !== null &&
    repayment <= loan * (rate / 12)
  ) {
    errors.push({
      field: 'monthlyRepayment',
      message: 'This repayment is not enough to repay the loan at the entered interest rate.',
    })
  }
  if (errors.length > 0) return { valid: false, errors }

  return {
    valid: true,
    input: {
      asOfDate,
      relationshipStatus: draft.relationshipStatus,
      mortgage: {
        id: 'standalone-home-loan',
        name: 'Home loan',
        type: 'mortgage',
        currentPrincipalBalance: loan!,
        scheduledMonthlyRepaymentExcludingFees: repayment!,
        annualInterestRate: rate!,
        annualFees: 0,
        repaymentType: 'principalAndInterest',
        currentOffsetBalance: offset!,
        minimumRingfencedOffsetBalance: 0,
        mortgageAtRetirement: 'continue_repayments',
      },
      monthlyExcessCash: excess!,
      people: [
        { personId: 'you', taxableNonInvestmentIncome: yourIncome! },
        ...(draft.relationshipStatus === 'couple'
          ? [{ personId: 'partner', taxableNonInvestmentIncome: partnerIncome! }]
          : []),
      ],
      ownership: ownership(draft.directOwnership, draft.relationshipStatus),
      debtRecyclingOwnership: ownership(
        draft.debtRecyclingOwnership,
        draft.relationshipStatus,
      ),
      recyclingTrancheStrategy: trancheStrategy(draft.trancheStrategy),
      assumptions: {
        nonSuperNominalReturnAfterFeesBeforeTax: investmentReturn!,
        incomeReturnShare: incomeShare!,
        frankingCreditRate: franking!,
        inflation: inflation!,
      },
    },
  }
}
