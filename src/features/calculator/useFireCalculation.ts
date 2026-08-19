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
): CalculationSnapshot<FireResult, InputValidationError> {
  const initialResultRef = useRef<FireResult | null>(null)
  if (initialResultRef.current === null) {
    const prepared = prepareFireInputs(baseInputs, draft)
    initialResultRef.current = calculateFirePlan(
      prepared.valid ? prepared.inputs : baseInputs,
    )
  }

  const [snapshot, setSnapshot] = useState<
    CalculationSnapshot<FireResult, InputValidationError>
  >({
    phase: 'current',
    isStale: false,
    result: initialResultRef.current,
    validationErrors: [],
    calculationError: null,
    lastCalculationDurationMs: null,
    announcement: 'Model current.',
  })
  const controllerRef = useRef<
    CalculationController<FireInputs, FireResult, InputValidationError> | null
  >(null)
  const initialDraftKeyRef = useRef(JSON.stringify(draft))
  const hasChangedRef = useRef(false)

  useEffect(() => {
    const controller = new CalculationController({
      initialResult: initialResultRef.current!,
      calculate: calculateFirePlanInWorker,
      onChange: setSnapshot,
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

  return snapshot
}
