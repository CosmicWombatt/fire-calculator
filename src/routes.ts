// UI_DESIGN §3 Routes
export const routes = {
  home: {
    path: '/',
    view: 'home',
    page: 'home',
    title: 'Ocker Calcs | Australian FIRE and debt recycling calculators',
    description: 'Free Australian calculators for exploring retirement and debt recycling with your own figures. Everything runs in your browser.',
  },
  fire: {
    path: '/fire',
    view: 'fire',
    page: 'fire',
    title: 'FIRE Planner | Ocker Calcs',
    description: 'Estimate when your household could retire, using Australian tax, super, Age Pension and mortgage rules. Free, and your figures stay on your device.',
  },
  'debt-recycling': {
    path: '/debt-recycling',
    view: 'debt-recycling',
    page: 'debt_recycling',
    title: 'Debt Recycling | Ocker Calcs',
    description: 'Compare prioritising your offset, investing directly and debt recycling under the same mortgage and investment assumptions. Free, and your figures stay on your device.',
  },
  about: {
    path: '/about',
    view: 'about',
    page: 'about',
    title: 'About | Ocker Calcs',
    description: 'What Ocker Calcs is, how its calculators work and how they have been checked.',
  },
  terms: {
    path: '/terms',
    view: 'terms',
    page: 'terms',
    title: 'Terms of use | Ocker Calcs',
    description: 'The terms for using Ocker Calcs, a free website of Australian financial calculators.',
  },
  privacy: {
    path: '/privacy',
    view: 'privacy',
    page: 'privacy',
    title: 'Privacy | Ocker Calcs',
    description: 'What Ocker Calcs saves on your device, what its usage counts send, and how to turn them off.',
  },
  changes: {
    path: '/changes',
    view: 'changes',
    page: 'changes',
    title: 'Changes | Ocker Calcs',
    description: 'Each release of Ocker Calcs, its calculator version, and whether it changed any results.',
  },
} as const

export type ProductView = keyof typeof routes

export function viewFromPath(pathname: string): ProductView {
  const path = pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
  return Object.values(routes).find((route) => route.path === path)?.view ?? routes.home.view
}

export function applyView(view: ProductView, historyAction: 'replace' | 'push'): void {
  const route = routes[view]
  document.title = route.title
  if (historyAction === 'replace') {
    window.history.replaceState({}, '', route.path)
  } else if (window.location.pathname !== route.path) {
    window.history.pushState({}, '', route.path)
  }
}
