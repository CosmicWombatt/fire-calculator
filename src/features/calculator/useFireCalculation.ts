import { useEffect, useRef, useState } from 'react'

import {
  calculateFirePlan,
  type FireInputs,
  type FireResult,
  type InputValidationError,
} from '../../engine'
import {
  CalculationController,
  type CalculationSnapshot,
} from './calculationLifecycle'
import { calculateFirePlanInWorker } from './fireCalculationClient'
import {
  prepareFireInputs,
  type HouseholdDraft,
} from './householdDraft'

function announceResult(result: FireResult): string {
  return result.fireDate === null
    ? 'Results updated. No FIRE date was found before the target age.'
    : `Results updated. FIRE date is ${result.fireDate}.`
}

export function useFireCalculation(
  baseInputs: FireInputs,
  draft: HouseholdDraft,
): CalculationSnapshot<FireResult, InputValidationError> & { hasModelledDraftResult: boolean } {
  const initialResultRef = useRef<FireResult | null>(null)
  const initialPreparationRef = useRef<ReturnType<typeof prepareFireInputs> | null>(null)
  if (initialResultRef.current === null) {
    const prepared = prepareFireInputs(baseInputs, draft)
    initialPreparationRef.current = prepared
    initialResultRef.current = calculateFirePlan(
      prepared.valid ? prepared.inputs : baseInputs,
    )
  }

  const initialPreparation = initialPreparationRef.current!
  const [snapshot, setSnapshot] = useState<
    CalculationSnapshot<FireResult, InputValidationError>
  >({
    phase: initialPreparation.valid ? 'current' : 'invalid',
    isStale: !initialPreparation.valid,
    result: initialResultRef.current,
    validationErrors: initialPreparation.valid ? [] : initialPreparation.errors,
    calculationError: null,
    lastCalculationDurationMs: null,
    announcement: initialPreparation.valid ? 'Model current.' : 'Inputs need attention. Results are unavailable for the restored draft.',
  })
  const [hasModelledDraftResult, setHasModelledDraftResult] = useState(initialPreparation.valid)
  const controllerRef = useRef<
    CalculationController<FireInputs, FireResult, InputValidationError> | null
  >(null)
  const initialDraftKeyRef = useRef(JSON.stringify(draft))
  const hasChangedRef = useRef(false)

  useEffect(() => {
    const controller = new CalculationController<FireInputs, FireResult, InputValidationError>({
      initialResult: initialResultRef.current!,
      calculate: calculateFirePlanInWorker,
      onChange: (nextSnapshot) => {
        setSnapshot(nextSnapshot)
        if (nextSnapshot.phase === 'current') setHasModelledDraftResult(true)
      },
      resultAnnouncement: announceResult,
    })
    controllerRef.current = controller
    return () => {
      controller.destroy()
      controllerRef.current = null
    }
  }, [])

  useEffect(() => {
    const draftKey = JSON.stringify(draft)
    if (!hasChangedRef.current && draftKey === initialDraftKeyRef.current) return
    hasChangedRef.current = true
    controllerRef.current?.submit(prepareFireInputs(baseInputs, draft))
  }, [baseInputs, draft])

  return { ...snapshot, hasModelledDraftResult }
}
