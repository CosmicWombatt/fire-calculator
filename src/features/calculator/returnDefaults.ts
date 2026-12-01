import { currentReturnAssumptions } from '../../rules/returnAssumptions'

const { version, defaults } = currentReturnAssumptions

export const productReturnDefaults = {
  version,
  note: 'These are editable example assumptions and not recommendations.',
  values: {
    nonSuperNominalReturnAfterFeesBeforeTax: defaults.nonSuperNominalReturnAfterFeesBeforeTax,
    superNominalReturnAfterFeesBeforeTax: defaults.superNominalReturnAfterFeesBeforeTax,
    incomeReturnShare: defaults.incomeReturnShare,
    frankingCreditRate: defaults.frankingCreditRate,
  },
} as const
