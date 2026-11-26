export const productReturnDefaults = {
  version: '2026-08-26',
  reference: [
    {
      name: 'Betashares Diversified All Growth ETF (DHHF)',
      url: 'https://www.betashares.com.au/fund/diversified-all-growth-etf/',
    },
    {
      name: 'DHHF factsheet',
      url: 'https://www.betashares.com.au/files/factsheets/DHHF-Factsheet.pdf',
    },
  ],
  note: 'These are editable example assumptions and not recommendations.',
  values: {
    nonSuperNominalReturnAfterFeesBeforeTax: 0.055,
    superNominalReturnAfterFeesBeforeTax: 0.065,
    incomeReturnShare: 0.35,
    frankingCreditRate: 0.17,
  },
} as const
