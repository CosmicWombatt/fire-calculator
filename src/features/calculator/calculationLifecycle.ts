export type CalculationPhase =
  | 'current'
  | 'debouncing'
  | 'calculating'
  | 'invalid'
  | 'error'

export class NoWorkersError extends Error {
  readonly kind = 'no-workers'
}

export const noWorkersMessage = "This browser can't run the calculation. The calculators need Web Workers, which this browser doesn't support or has turned off. They work in current versions of Chrome, Edge, Firefox and Safari."

export interface CalculationSnapshot<Result, ValidationError, Input> {
  phase: CalculationPhase
  isStale: boolean
  result: Result | null
  resultKey: string | null
  resultInputs: Input | null
  validationErrors: readonly ValidationError[]
  calculationError: string | null
  calculationErrorKind: 'no-workers' | 'unexpected' | null
  lastCalculationDurationMs: number | null
  announcement: string
}

export type CalculationSubmission<Input, ValidationError> =
  | { valid: true; inputs: Input }
  | { valid: false; errors: readonly ValidationError[] }

export interface CalculationControllerOptions<Input, Result, ValidationError> {
  calculate: (inputs: Input) => Result | Promise<Result>
  onChange: (snapshot: CalculationSnapshot<Result, ValidationError, Input>) => void
  resultAnnouncement: (result: Result) => string
  debounceMs?: number
  now?: () => number
}

export function effectivePhase(
  snapshot: Pick<CalculationSnapshot<unknown, unknown, unknown>, 'phase' | 'result' | 'resultKey'>,
  currentKey: string,
): CalculationPhase {
  if (snapshot.phase !== 'current' || snapshot.resultKey === currentKey) {
    return snapshot.phase
  }

  return snapshot.result === null ? 'calculating' : 'debouncing'
}

export function pendingAnnouncement(
  phase: Exclude<CalculationPhase, 'current'>,
  hasResult: boolean,
): string {
  switch (phase) {
    case 'debouncing':
      return hasResult ? 'Update pending. Previous results are shown.' : 'Calculating results.'
    case 'calculating':
      return hasResult ? 'Calculating. Previous results are shown.' : 'Calculating results.'
    case 'invalid':
      return hasResult ? 'Inputs need attention. Previous results are shown.' : 'Inputs need attention.'
    case 'error':
      return hasResult
        ? 'Calculation failed. Previous results are still shown.'
        : "The calculation couldn't be completed."
  }
}

export function emptyCalculationSnapshot<Result, ValidationError, Input = unknown>(
  validationErrors?: readonly ValidationError[],
): CalculationSnapshot<Result, ValidationError, Input> {
  const phase = validationErrors === undefined ? 'calculating' : 'invalid'
  return {
    phase,
    isStale: false,
    result: null,
    resultKey: null,
    resultInputs: null,
    validationErrors: validationErrors ?? [],
    calculationError: null,
    calculationErrorKind: null,
    lastCalculationDurationMs: null,
    announcement: pendingAnnouncement(phase, false),
  }
}

export class CalculationController<Input, Result, ValidationError> {
  private readonly options: CalculationControllerOptions<Input, Result, ValidationError>
  private snapshot = emptyCalculationSnapshot<Result, ValidationError, Input>()
  private requestId = 0
  private debounceTimer: ReturnType<typeof setTimeout> | undefined
  private readonly debounceMs: number
  private readonly now: () => number

  constructor(options: CalculationControllerOptions<Input, Result, ValidationError>) {
    this.options = options
    this.debounceMs = options.debounceMs ?? 220
    this.now = options.now ?? (() => performance.now())
  }

  getSnapshot(): CalculationSnapshot<Result, ValidationError, Input> {
    return this.snapshot
  }

  submit(
    submission: CalculationSubmission<Input, ValidationError>,
    key: string,
    { immediate = false } = {},
  ): void {
    this.destroy()
    const requestId = this.requestId

    if (!submission.valid) {
      this.publishPending('invalid', {
        validationErrors: submission.errors,
        calculationError: null,
      })
      return
    }

    const start = () => {
      this.publishPending('calculating', { validationErrors: [], calculationError: null })
      void this.calculate(submission.inputs, key, requestId)
    }

    if (immediate) {
      start()
    } else {
      this.publishPending('debouncing', { validationErrors: [], calculationError: null })
      this.debounceTimer = setTimeout(start, this.debounceMs)
    }
  }

  discardResult(): void {
    this.destroy()
    this.publishPending('calculating', {
      result: null,
      resultKey: null,
      resultInputs: null,
      validationErrors: [],
      calculationError: null,
    })
  }

  destroy(): void {
    ++this.requestId
    clearTimeout(this.debounceTimer)
    this.debounceTimer = undefined
  }

  private async calculate(inputs: Input, key: string, requestId: number): Promise<void> {
    if (requestId !== this.requestId) return
    const startedAt = this.now()
    try {
      const result = await this.options.calculate(inputs)
      if (requestId !== this.requestId) return
      this.snapshot = {
        phase: 'current',
        isStale: false,
        result,
        resultKey: key,
        resultInputs: inputs,
        validationErrors: [],
        calculationError: null,
        calculationErrorKind: null,
        lastCalculationDurationMs: this.now() - startedAt,
        announcement: this.options.resultAnnouncement(result),
      }
      this.options.onChange(this.snapshot)
    } catch (error: unknown) {
      if (requestId !== this.requestId) return
      this.publishPending('error', {
        calculationError: error instanceof Error ? error.message : 'Calculation failed.',
        calculationErrorKind: error instanceof NoWorkersError ? error.kind : 'unexpected',
      })
    }
  }

  private publishPending(
    phase: Exclude<CalculationPhase, 'current'>,
    update: Partial<CalculationSnapshot<Result, ValidationError, Input>>,
  ): void {
    const next = { ...this.snapshot, calculationErrorKind: null, ...update }
    const hasResult = next.result !== null
    this.snapshot = {
      ...next,
      phase,
      isStale: hasResult,
      announcement: pendingAnnouncement(phase, hasResult),
    }
    this.options.onChange(this.snapshot)
  }
}
