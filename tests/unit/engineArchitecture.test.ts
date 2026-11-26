import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

import { preProcessFile } from 'typescript'
import { describe, expect, it } from 'vitest'

import {
  calculateFirePlan,
  FireInputValidationError,
  validateInputs,
  type FireInputs,
  type FireResult,
} from '../../src/engine'

const ROOT = resolve(import.meta.dirname, '../..')
const CALCULATION_DIRECTORIES = ['model', 'tax', 'super', 'pension']

const ENGINE_DIRECTORIES = [...CALCULATION_DIRECTORIES, 'rules', 'types']

function engineSourceFiles(directories = ENGINE_DIRECTORIES): string[] {
  const files = directories.flatMap((directory) =>
    filesRecursively(resolve(ROOT, 'src', directory)),
  )
  if (directories === ENGINE_DIRECTORIES) files.push(resolve(ROOT, 'src', 'engine.ts'))
  return files.filter((path) => path.endsWith('.ts'))
}

function filesRecursively(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = resolve(directory, entry)
    return statSync(path).isDirectory() ? filesRecursively(path) : [path]
  })
}

function validInputs(): FireInputs {
  return {
    asOfDate: '2026-08-01',
    household: {
      relationshipStatus: 'single',
      homeownership: 'homeowner',
      assumeAgePensionResidenceEligible: false,
    },
    assumptions: {
      inflation: 0,
      nonSuperNominalReturnAfterFeesBeforeTax: 0,
      superNominalReturnAfterFeesBeforeTax: 0,
      incomeReturnShare: 0,
      frankingCreditRate: 0,
      targetAge: 68,
      targetEndingBalanceReal: 0,
      retirementCashReserveMonths: 0,
      additionalWorkAfterFireMonths: 0,
    },
    people: [
      {
        id: 'person-a',
        dateOfBirth: '1960-01-15',
        superBalance: 0,
        annualSalaryExcludingSuper: 0,
        annualBonus: 0,
        annualSalarySacrifice: 0,
        annualTaxDeductions: 0,
        bonusQualifiesForSuper: false,
      },
    ],
    nonSuper: {
      balance: 100,
      ownershipShareByPerson: { "person-a": 1 },
      futureAdditionsOwnershipShareByPerson: { "person-a": 1 },
    },
    expenses: [],
    debts: [],
  }
}

describe('public calculation-engine architecture', () => {
  it('exposes the small UI-facing runtime API', () => {
    expect(typeof calculateFirePlan).toBe('function')
    expect(typeof validateInputs).toBe('function')
    expect(FireInputValidationError.prototype).toBeInstanceOf(Error)

    const result: FireResult = calculateFirePlan(validInputs())
    expect(result.fireDate).toBe('2026-08-01')
  })

  it('keeps every financial-engine directory independent of React', () => {
    const reactImport = /(?:from\s+|import\s*\()['"](?:react|react-dom)(?:\/[^'"]*)?['"]/

    for (const path of engineSourceFiles()) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(reactImport)
    }
  })

  it('requires model, tax, super and pension code to use resolved rules', () => {
    const datedRuleFile = /(?:^|\/)rules\/(?:[^/]+\/)*\d{4}(?:-\d{2}){1,2}(?:[./]|$)/
    for (const path of engineSourceFiles(CALCULATION_DIRECTORIES)) {
      const { importedFiles } = preProcessFile(readFileSync(path, 'utf8'), true, true)
      for (const { fileName } of importedFiles) {
        expect(fileName, path).not.toMatch(datedRuleFile)
      }
    }
  })

  it('contains no DOM, persistence, URL-state, or network API usage', () => {
    const forbiddenApi =
      /\b(?:window|document|navigator|localStorage|sessionStorage|indexedDB|XMLHttpRequest|WebSocket|EventSource)\b|\bfetch\s*\(/

    for (const path of engineSourceFiles()) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(forbiddenApi)
    }
  })

  it('scans the public entry point and shared types as engine source', () => {
    const files = engineSourceFiles()
    expect(files).toContain(resolve(ROOT, 'src', 'engine.ts'))
    expect(files.some((path) => path.includes(`${resolve(ROOT, 'src', 'types')}`))).toBe(true)
  })

  it('contains no clock, randomness, logging or URL API usage', () => {
    // MODEL §21: results depend only on inputs and rule data, and inputs are never logged.
    const forbiddenApi =
      /\bDate\.now\s*\(|(?<![\w.])Date\s*\(|\bnew\s+Date\b|\bperformance\.|\bMath\.random\s*\(|\bcrypto\.|\bconsole\.|\bnew\s+URL\s*\(|\bURL\.(?:parse|canParse|createObjectURL)\b|\bURLSearchParams\b|\blocation\.|\b(?:setTimeout|setInterval|setImmediate|queueMicrotask|requestAnimationFrame)\s*\(/

    for (const path of engineSourceFiles()) {
      expect(readFileSync(path, 'utf8'), path).not.toMatch(forbiddenApi)
    }
  })

  it('executes through the public boundary without DOM or network access', () => {
    expect('document' in globalThis).toBe(false)
    expect('window' in globalThis).toBe(false)

    const originalFetch = globalThis.fetch
    let requests = 0
    globalThis.fetch = (() => {
      requests += 1
      throw new Error('unexpected network request')
    }) as typeof fetch

    try {
      const result = calculateFirePlan(validInputs())
      expect(result.validation.authoritativeRetirementSimulationValidated).toBe(true)
      expect(requests).toBe(0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
