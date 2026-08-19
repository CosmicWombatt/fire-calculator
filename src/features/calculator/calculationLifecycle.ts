export type CalculationPhase =
  | 'current'
  | 'debouncing'
  | 'calculating'
  | 'invalid'
  | 'error'

export interface CalculationSnapshot<Result, ValidationError> {
  phase: CalculationPhase
  isStale: boolean
  result: Result | null
  validationErrors: readonly ValidationError[]
  calculationError: string | null
  lastCalculationDurationMs: number | null
  announcement: string
}

export type CalculationSubmission<Input, ValidationError> =
  | { valid: true; inputs: Input }
  | { valid: false; errors: readonly ValidationError[] }

export interface CalculationControllerOptions<Input, Result, ValidationError> {
  initialResult: Result | null
  calculate: (inputs: Input) => Result | Promise<Result>
  onChange: (snapshot: CalculationSnapshot<Result, ValidationError>) => void
  resultAnnouncement: (result: Result) => string
  debounceMs?: number
  now?: () => number
}

export class CalculationController<Input, Result, ValidationError> {
  private readonly options: CalculationControllerOptions<
    Input,
    Result,
    ValidationError
  >
  private snapshot: CalculationSnapshot<Result, ValidationError>
  private requestId = 0
  private debounceTimer: ReturnType<typeof setTimeout> | undefined
  private calculationTimer: ReturnType<typeof setTimeout> | undefined
  private readonly debounceMs: number
  private readonly now: () => number

  constructor(
    options: CalculationControllerOptions<Input, Result, ValidationError>,
  ) {
    this.options = options
    this.debounceMs = options.debounceMs ?? 220
    this.now = options.now ?? (() => performance.now())
    this.snapshot = {
      phase: 'current',
      isStale: false,
      result: options.initialResult,
      validationErrors: [],
      calculationError: null,
      lastCalculationDurationMs: null,
      announcement: 'Results are up to date.',
    }
  }

  getSnapshot(): CalculationSnapshot<Result, ValidationError> {
    return this.snapshot
  }

  submit(submission: CalculationSubmission<Input, ValidationError>): void {
    const requestId = ++this.requestId
    this.clearTimers()

    if (!submission.valid) {
      this.publish({
        phase: 'invalid',
        validationErrors: submission.errors,
        calculationError: null,
        announcement: 'Inputs need attention. Previous results are shown.',
      })
      return
    }

    this.publish({
      phase: 'debouncing',
      validationErrors: [],
      calculationError: null,
      announcement: 'Update pending. Previous results are shown.',
    })

    this.debounceTimer = setTimeout(() => {
      if (requestId !== this.requestId) return
      this.publish({
        phase: 'calculating',
        announcement: 'Calculating. Previous results are shown.',
      })

      // A separate task gives the browser an opportunity to paint the
      // calculating state before synchronous engine work begins.
      this.calculationTimer = setTimeout(() => {
        if (requestId !== this.requestId) return
        const startedAt = this.now()

        Promise.resolve()
          .then(() => this.options.calculate(submission.inputs))
          .then((result) => {
            if (requestId !== this.requestId) return
            this.snapshot = {
              phase: 'current',
              isStale: false,
              result,
              validationErrors: [],
              calculationError: null,
              lastCalculationDurationMs: this.now() - startedAt,
              announcement: this.options.resultAnnouncement(result),
            }
            this.options.onChange(this.snapshot)
          })
          .catch((error: unknown) => {
            if (requestId !== this.requestId) return
            this.publish({
              phase: 'error',
              calculationError:
                error instanceof Error ? error.message : 'Calculation failed.',
              announcement:
                'Calculation failed. Previous results are still shown.',
            })
          })
      }, 0)
    }, this.debounceMs)
  }

  destroy(): void {
    ++this.requestId
    this.clearTimers()
  }

  private publish(
    update: Partial<CalculationSnapshot<Result, ValidationError>> &
      Pick<CalculationSnapshot<Result, ValidationError>, 'phase' | 'announcement'>,
  ): void {
    this.snapshot = { ...this.snapshot, ...update, isStale: true }
    this.options.onChange(this.snapshot)
  }

  private clearTimers(): void {
    if (this.debounceTimer !== undefined) clearTimeout(this.debounceTimer)
    if (this.calculationTimer !== undefined) clearTimeout(this.calculationTimer)
    this.debounceTimer = undefined
    this.calculationTimer = undefined
  }
}
