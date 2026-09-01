import type { ISODate } from '../types/inputs'
import type { RetirementRuleResolver } from './retirementSimulation'

/**
 * Shares immutable dated rule resolutions across independent candidate runs.
 * It does not cache or share any financial simulation state.
 */
export function memoizeRetirementRuleResolver(
  rules: RetirementRuleResolver,
): RetirementRuleResolver {
  const memoize = <T>(resolve: (date: ISODate) => T) => {
    const cache = new Map<ISODate, T>()
    return (date: ISODate): T => {
      const cached = cache.get(date)
      if (cached !== undefined) return cached
      const resolution = resolve(date)
      cache.set(date, resolution)
      return resolution
    }
  }
  return {
    resolveSuper: memoize((date) => rules.resolveSuper(date)),
    resolvePension: memoize((date) => rules.resolvePension(date)),
    ...(rules.resolveTax === undefined
      ? {}
      : { resolveTax: memoize((date) => rules.resolveTax!(date)) }),
    ...(rules.resolveMedicare === undefined
      ? {}
      : { resolveMedicare: memoize((date) => rules.resolveMedicare!(date)) }),
  }
}
