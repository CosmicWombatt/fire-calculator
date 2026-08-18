import { describe, expect, it } from 'vitest'

import {
  SOLVER_MAX_ITERATIONS,
  SolverBracketError,
  SolverConvergenceError,
  solveMinimumFeasible,
} from '../../src/model/solver'

describe('solveMinimumFeasible', () => {
  it('solves a positive boundary', () => {
    const result = solveMinimumFeasible((value) => value >= 10)

    expect(result.solution).toBe(10)
    expect(result.lowerInfeasibleBound).toBe(9)
    expect(result.upperFeasibleBound).toBe(10)
  })

  it('solves a boundary at zero', () => {
    const result = solveMinimumFeasible((value) => value >= 0)

    expect(result).toMatchObject({
      solution: 0,
      lowerInfeasibleBound: -1,
      upperFeasibleBound: 0,
      tolerance: 1,
    })
  })

  it('solves a negative boundary', () => {
    const result = solveMinimumFeasible((value) => value >= -10)

    expect(result.solution).toBe(-10)
    expect(result.lowerInfeasibleBound).toBe(-11)
    expect(result.upperFeasibleBound).toBe(-10)
  })

  it('returns a feasible fractional solution within the $1 tolerance', () => {
    const boundary = 12.345
    const result = solveMinimumFeasible((value) => value >= boundary)

    expect(result.solution).toBeGreaterThanOrEqual(boundary)
    expect(result.solution - boundary).toBeLessThanOrEqual(1)
    expect(result.upperFeasibleBound - result.lowerInfeasibleBound).toBeLessThanOrEqual(
      1,
    )
  })

  it('expands bounds geometrically until it brackets the boundary', () => {
    const testedValues: number[] = []
    const result = solveMinimumFeasible((value) => {
      testedValues.push(value)
      return value >= 70
    })

    expect(testedValues.slice(0, 9)).toEqual([0, 1, 2, 4, 8, 16, 32, 64, 128])
    expect(result.bracketExpansions).toBe(8)
    expect(result.solution).toBe(70)
  })

  it('fails explicitly when no feasible positive boundary can be bracketed', () => {
    expect(() => solveMinimumFeasible(() => false)).toThrow(SolverBracketError)

    try {
      solveMinimumFeasible(() => false)
    } catch (error) {
      expect(error).toMatchObject({
        name: 'SolverBracketError',
        direction: 'positive',
      })
    }
  })

  it('fails explicitly when no infeasible negative boundary can be bracketed', () => {
    expect(() => solveMinimumFeasible(() => true)).toThrow(SolverBracketError)
  })

  it('protects against exceeding the maximum bisection iterations', () => {
    const unreachableWithinTolerance = 2 ** 102

    expect(() =>
      solveMinimumFeasible((value) => value >= unreachableWithinTolerance),
    ).toThrow(SolverConvergenceError)

    try {
      solveMinimumFeasible((value) => value >= unreachableWithinTolerance)
    } catch (error) {
      expect(error).toMatchObject({
        name: 'SolverConvergenceError',
        iterations: SOLVER_MAX_ITERATIONS,
      })
    }
  })
})
