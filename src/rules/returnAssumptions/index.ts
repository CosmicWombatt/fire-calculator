import { returnAssumptions2026 } from './2026'
import { deriveReturnAssumptions } from './derive'

export const currentReturnAssumptions = returnAssumptions2026
export const currentReturnFigures = deriveReturnAssumptions(currentReturnAssumptions)
