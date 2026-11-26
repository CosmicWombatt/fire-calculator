import { useEffect, useMemo, useRef, useState } from 'react'

import type { FireInputs, FireResult, InputValidationError } from '../../engine'
import {
  CalculationController,
  effectivePhase,
  emptyCalculationSnapshot,
  pendingAnnouncement,
  type CalculationSnapshot,
} from './calculationLifecycle'
import { calculateFirePlanInWorker } from './fireCalculationClient'
import { prepareFireInputs, type HouseholdDraft } from './householdDraft'

function announceResult(result: FireResult): string {
  return result.fireDate === null
    ? 'Results updated. No FIRE date was found before the target age.'
    : `Results updated. FIRE date is ${result.fireDate}.`
}

export function useFireCalculation(
  baseInputs: FireInputs,
  draft: HouseholdDraft,
): CalculationSnapshot<FireResult, InputValidationError, FireInputs> & { discardResult: () => void } {
  const draftKey = JSON.stringify(draft)
  const preparation = useMemo(() => prepareFireInputs(baseInputs, draft), [baseInputs, draft])
  const [snapshot, setSnapshot] = useState(() =>
    emptyCalculationSnapshot<FireResult, InputValidationError, FireInputs>(
      preparation.valid ? undefined : preparation.errors,
    ),
  )
  const controllerRef = useRef<CalculationController<FireInputs, FireResult, InputValidationError> | null>(null)
  const submitImmediately = useRef(true)

  useEffect(() => {
    const controller = new CalculationController<FireInputs, FireResult, InputValidationError>({
      calculate: calculateFirePlanInWorker,
      onChange: setSnapshot,
      resultAnnouncement: announceResult,
    })
    controllerRef.current = controller
    submitImmediately.current = true

    return () => {
      controller.destroy()
      controllerRef.current = null
    }
  }, [])

  useEffect(() => {
    const immediate = submitImmediately.current
    submitImmediately.current = false
    controllerRef.current?.submit(preparation, draftKey, { immediate })
  }, [preparation, draftKey])

  const discardResult = () => {
    submitImmediately.current = true
    controllerRef.current?.discardResult()
  }

  const phase = effectivePhase(snapshot, draftKey)
  const hasResult = snapshot.result !== null
  return {
    ...snapshot,
    phase,
    isStale: hasResult && phase !== 'current',
    announcement: phase === 'current' ? snapshot.announcement : pendingAnnouncement(phase, hasResult),
    discardResult,
  }
}
