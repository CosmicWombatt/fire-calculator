export const SOLVER_MONETARY_TOLERANCE = 1
export const SOLVER_MAX_ITERATIONS = 100
export const SOLVER_MAX_BRACKET_EXPANSIONS = 256

export type MonotonicFeasibilityPredicate = (value: number) => boolean

export interface BisectionSolverResult {
  solution: number
  lowerInfeasibleBound: number
  upperFeasibleBound: number
  iterations: number
  bracketExpansions: number
  tolerance: number
}

export class SolverBracketError extends Error {
  readonly direction: 'positive' | 'negative'
  readonly bracketExpansions: number
  readonly lastTestedBound: number

  constructor(
    direction: 'positive' | 'negative',
    bracketExpansions: number,
    lastTestedBound: number,
  ) {
    super(
      `Unable to bracket a ${direction} feasibility boundary after ${bracketExpansions} expansions`,
    )
    this.name = 'SolverBracketError'
    this.direction = direction
    this.bracketExpansions = bracketExpansions
    this.lastTestedBound = lastTestedBound
  }
}

export class SolverConvergenceError extends Error {
  readonly iterations: number
  readonly lowerInfeasibleBound: number
  readonly upperFeasibleBound: number

  constructor(
    iterations: number,
    lowerInfeasibleBound: number,
    upperFeasibleBound: number,
  ) {
    super(`Bisection did not converge within ${iterations} iterations`)
    this.name = 'SolverConvergenceError'
    this.iterations = iterations
    this.lowerInfeasibleBound = lowerInfeasibleBound
    this.upperFeasibleBound = upperFeasibleBound
  }
}

/** Finds the minimum feasible signed value to within the fixed $1 interval. */
export function solveMinimumFeasible(
  isFeasible: MonotonicFeasibilityPredicate,
): BisectionSolverResult {
  const zeroIsFeasible = isFeasible(0)
  const bracket = zeroIsFeasible
    ? expandNegativeBracket(isFeasible)
    : expandPositiveBracket(isFeasible)
  let lowerInfeasibleBound = bracket.lowerInfeasibleBound
  let upperFeasibleBound = bracket.upperFeasibleBound
  let iterations = 0

  while (
    upperFeasibleBound - lowerInfeasibleBound >
      SOLVER_MONETARY_TOLERANCE &&
    iterations < SOLVER_MAX_ITERATIONS
  ) {
    const midpoint =
      lowerInfeasibleBound +
      (upperFeasibleBound - lowerInfeasibleBound) / 2

    if (!Number.isFinite(midpoint)) {
      throw new SolverConvergenceError(
        iterations,
        lowerInfeasibleBound,
        upperFeasibleBound,
      )
    }

    if (isFeasible(midpoint)) {
      upperFeasibleBound = midpoint
    } else {
      lowerInfeasibleBound = midpoint
    }
    iterations += 1
  }

  if (
    upperFeasibleBound - lowerInfeasibleBound >
    SOLVER_MONETARY_TOLERANCE
  ) {
    throw new SolverConvergenceError(
      iterations,
      lowerInfeasibleBound,
      upperFeasibleBound,
    )
  }

  return {
    solution: upperFeasibleBound,
    lowerInfeasibleBound,
    upperFeasibleBound,
    iterations,
    bracketExpansions: bracket.bracketExpansions,
    tolerance: SOLVER_MONETARY_TOLERANCE,
  }
}

interface Bracket {
  lowerInfeasibleBound: number
  upperFeasibleBound: number
  bracketExpansions: number
}

function expandPositiveBracket(
  isFeasible: MonotonicFeasibilityPredicate,
): Bracket {
  let lowerInfeasibleBound = 0
  let upperCandidate = 1

  for (
    let expansions = 1;
    expansions <= SOLVER_MAX_BRACKET_EXPANSIONS;
    expansions += 1
  ) {
    if (isFeasible(upperCandidate)) {
      return {
        lowerInfeasibleBound,
        upperFeasibleBound: upperCandidate,
        bracketExpansions: expansions,
      }
    }

    lowerInfeasibleBound = upperCandidate
    upperCandidate *= 2
    if (!Number.isFinite(upperCandidate)) break
  }

  throw new SolverBracketError(
    'positive',
    SOLVER_MAX_BRACKET_EXPANSIONS,
    lowerInfeasibleBound,
  )
}

function expandNegativeBracket(
  isFeasible: MonotonicFeasibilityPredicate,
): Bracket {
  let upperFeasibleBound = 0
  let lowerCandidate = -1

  for (
    let expansions = 1;
    expansions <= SOLVER_MAX_BRACKET_EXPANSIONS;
    expansions += 1
  ) {
    if (!isFeasible(lowerCandidate)) {
      return {
        lowerInfeasibleBound: lowerCandidate,
        upperFeasibleBound,
        bracketExpansions: expansions,
      }
    }

    upperFeasibleBound = lowerCandidate
    lowerCandidate *= 2
    if (!Number.isFinite(lowerCandidate)) break
  }

  throw new SolverBracketError(
    'negative',
    SOLVER_MAX_BRACKET_EXPANSIONS,
    upperFeasibleBound,
  )
}
