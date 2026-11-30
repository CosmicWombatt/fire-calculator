import { expect, test, type Page } from '@playwright/test'

import { CALCULATOR_STORAGE_KEY, serializeCalculatorDraft } from '../../src/features/calculator/calculatorPersistence'
import { exampleInputs } from '../../src/features/calculator/exampleInputs'
import { householdDraftFromInputs, type HouseholdDraft } from '../../src/features/calculator/householdDraft'
import { openAllDisclosures, openDebtRecycling, openFirePlanner, unlinkedDescriptions, waitForCurrent } from './a11yHelpers'

const navigation = (page: Page) => page.getByRole('navigation', { name: 'Calculator sections' })
const goToPlan = (page: Page) => navigation(page).getByRole('button', { name: 'Your plan', exact: true }).click()
const strategy = (page: Page, name: string) => page.getByRole('radiogroup', { name, exact: true })
const toggle = (page: Page, name: string) => page.getByRole('group', { name, exact: true })
  .getByRole('radio', { name: 'On', exact: true })
const on = (page: Page, name: string) => strategy(page, name).getByRole('radio', { name: 'On', exact: true })
const off = (page: Page, name: string) => strategy(page, name).getByRole('radio', { name: 'Off', exact: true })

test('the audit skips disclosure content while checking summaries, field rows and missing references', async ({ page }) => {
  await page.setContent(`
    <div class="field-row">
      <input aria-describedby="missing-help">
      <details open>
        <summary><span class="field-help">Summary help</span></summary>
        <p class="field-help">Expanded detail</p>
      </details>
    </div>
    <fieldset>
      <legend>Returns</legend>
      <details class="returns-note" open><summary>Methodology</summary><p>Expanded methodology</p></details>
    </fieldset>
    <details open>
      <summary>Advanced fields</summary>
      <div class="field-row"><input><p class="field-help">Field help</p></div>
    </details>
  `)
  expect(await unlinkedDescriptions(page)).toEqual([
    'span.field-help "Summary help"',
    'p.field-help "Field help"',
    'input "" [aria-describedby] references missing #missing-help',
  ])
})

async function seedDraft(page: Page, draft: HouseholdDraft): Promise<void> {
  await page.addInitScript(({ key, saved }) => localStorage.setItem(key, saved), {
    key: CALCULATOR_STORAGE_KEY,
    saved: serializeCalculatorDraft(draft),
  })
}

async function audit(page: Page): Promise<void> {
  await openAllDisclosures(page)
  expect.soft(await unlinkedDescriptions(page)).toEqual([])
}

async function visitFireSections(page: Page, check?: () => Promise<void>): Promise<void> {
  const sections = navigation(page).getByRole('button')
  await expect(sections).toHaveCount(7)
  for (const section of await sections.all()) {
    const name = await section.innerText()
    await test.step(name, async () => {
      await section.click()
      await expect(section).toHaveAttribute('aria-current', 'step')
      await openAllDisclosures(page)
      await check?.()
      expect.soft(await unlinkedDescriptions(page)).toEqual([])
    })
  }
}

test('FIRE descriptions in all sections with Debt recycling enabled', async ({ page }) => {
  await openFirePlanner(page)
  await goToPlan(page)
  await toggle(page, 'Extra super contributions').check()
  await toggle(page, 'Work longer after reaching financial independence').check()
  await on(page, 'Debt recycling').check()
  // Exercise the annual equivalent and the conditional inflation helper.
  await navigation(page).getByRole('button', { name: 'Spending', exact: true }).click()
  await page.getByLabel('Frequency', { exact: true }).selectOption('monthly')
  await page.getByLabel('Amount', { exact: true }).fill('6500')
  await openAllDisclosures(page)
  await page.getByRole('radio', { name: 'Custom', exact: true }).check()
  await waitForCurrent(page)
  await visitFireSections(page)
})

test('FIRE descriptions in Your plan with Prioritise offset enabled', async ({ page }) => {
  await openFirePlanner(page)
  await goToPlan(page)
  await on(page, 'Prioritise offset').check()
  await toggle(page, 'Work longer after reaching financial independence').check()
  await audit(page)
  for (const name of ['Extra super contributions', 'Work longer after reaching financial independence']) {
    await page.getByRole('group', { name, exact: true }).getByRole('radio', { name: 'Off', exact: true }).check()
  }
  await audit(page)
})

test('FIRE invalid numeric drafts expose each existing validation message', async ({ page }) => {
  const draft = householdDraftFromInputs(exampleInputs)
  draft.extraSuperContributionsEnabled = true
  draft.additionalWorkEnabled = true
  for (const person of draft.people) {
    Object.assign(person, {
      superBalance: 'abc', annualSalaryExcludingSuper: 'abc', annualBonus: 'abc',
      annualSalarySacrifice: 'abc', annualTaxDeductions: 'abc', employerSuperRate: 'abc',
      realSalaryGrowth: 'abc',
    })
  }
  Object.assign(draft, {
    nonSuperBalance: 'abc', currentUnrealisedCapitalGain: 'abc',
    nonSuperOwnershipShareForPrimaryPerson: 'abc',
  })
  for (const expense of draft.expenses) {
    Object.assign(expense, {
      amount: 'abc', inflationMultiplier: 'abc', retirementMultiplier: 'abc',
      inflationBehaviour: 'custom', customInflationPercent: 'abc', retirementPercent: 'abc',
    })
  }
  for (const field of Object.keys(draft.assumptions) as (keyof typeof draft.assumptions)[]) {
    draft.assumptions[field] = 'abc'
  }
  Object.assign(draft.mortgage!, {
    debtRecyclingEnabled: true, currentPrincipalBalance: 'abc',
    scheduledMonthlyRepaymentExcludingFees: 'abc', annualInterestRate: 'abc', annualFees: 'abc',
    currentOffsetBalance: 'abc', minimumRingfencedOffsetBalance: 'abc',
    currentDeductibleDebt: 'abc', currentDebtRecycledInvestmentsBalance: 'abc',
  })
  await seedDraft(page, draft)
  await openFirePlanner(page)
  await visitFireSections(page, async () => {
    const inputs = page.locator('.input-panel input[inputmode="decimal"]')
    for (const input of await inputs.all()) {
      await expect(input).toHaveValue('abc')
      await expect(input).toHaveAttribute('aria-invalid', 'true')
    }
    for (const input of await page.locator('input[aria-invalid="true"]').all()) {
      const { id, unit } = await input.evaluate((element) => ({
        id: element.id,
        unit: element.closest<HTMLElement>('.numeric-control')?.dataset.unit,
      }))
      const error = /-(employer-super-rate|salary-growth)$/.test(id)
        ? /Enter a percentage or leave this blank\./
        : unit === '%' ? /Enter a percentage\./
          : /^expense-.*-amount$/.test(id) ? /Enter an amount\./ : /Enter a number\./
      await expect(input).toHaveAccessibleDescription(error)
    }
  })
})

test('Debt Recycling couple descriptions before and after invalid edits', async ({ page }) => {
  await openDebtRecycling(page)
  await page.getByRole('group', { name: 'Household type' }).getByRole('radio', { name: 'Couple' }).check()
  await waitForCurrent(page)
  await audit(page)

  const messages = new Map([
    ['yourTaxableIncome', 'Taxable income must be zero or more.'],
    ['partnerTaxableIncome', 'Partner taxable income must be zero or more.'],
    ['currentLoanBalance', 'Home loan balance must be greater than zero.'],
    ['annualInterestRatePercent', 'Interest rate is outside the supported range.'],
    ['monthlyRepayment', 'Monthly repayment must be greater than zero.'],
    ['currentOffsetBalance', 'Offset balance must be zero or more.'],
    ['monthlyExcessCash', 'Monthly excess cash must be zero or more.'],
    ['expectedInvestmentReturnPercent', 'Investment return is outside the supported range.'],
    ['incomeReturnSharePercent', 'Income share is outside the supported range.'],
    ['frankingCreditRatePercent', 'Franking credits is outside the supported range.'],
    ['inflationPercent', 'Inflation is outside the supported range.'],
  ])
  const fields = page.locator('.dr-inputs input[inputmode="decimal"]')
  await expect(fields).toHaveCount(messages.size)
  for (const field of await fields.all()) await field.fill('abc')
  for (const [id, message] of messages) {
    const field = fields.and(page.locator(`#dr-${id}`))
    await expect(field).toHaveAttribute('aria-invalid', 'true')
    await expect(field).toHaveAccessibleDescription(new RegExp(message.replace(/\.$/, '\\.')))
  }
  await audit(page)
})

for (const [width, height] of [[1440, 900], [768, 1024]]) {
  test(`each disabled On option explains which strategy to turn off at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await openFirePlanner(page)
    await goToPlan(page)
    for (const [active, disabled] of [
      ['Debt recycling', 'Prioritise offset'],
      ['Prioritise offset', 'Debt recycling'],
    ]) {
      const reason = `Turn off ${active} to use ${disabled}.`
      await off(page, active).focus()
      await page.keyboard.press('ArrowRight')
      await expect(on(page, active)).toBeChecked()
      await expect(on(page, disabled)).toBeDisabled()
      await expect(on(page, disabled)).toHaveAccessibleDescription(reason)
      await expect(strategy(page, disabled)).toHaveAccessibleDescription(new RegExp(reason.replace(/\.$/, '\\.')))
      const note = page.getByText(reason, { exact: true })
      await expect(note).toBeVisible()
      const controlBox = (await strategy(page, disabled).boundingBox())!
      const noteBox = (await note.boundingBox())!
      expect(noteBox.y).toBeGreaterThanOrEqual(controlBox.y + controlBox.height)
      expect(noteBox.x + noteBox.width).toBeLessThanOrEqual(width)
      await page.keyboard.press('ArrowLeft')
      await expect(off(page, active)).toBeFocused()
      await expect(note).toHaveCount(0)
      await expect(on(page, disabled)).toBeEnabled()
    }
  })
}

test('a restored strategy conflict describes both radiogroups', async ({ page }) => {
  const draft = householdDraftFromInputs(exampleInputs)
  draft.mortgage!.debtRecyclingEnabled = true
  draft.mortgage!.prioritiseOffsetDuringAccumulation = true
  await seedDraft(page, draft)
  await openFirePlanner(page)
  await goToPlan(page)

  for (const name of ['Prioritise offset', 'Debt recycling']) {
    await expect(strategy(page, name)).toHaveAttribute('aria-describedby', /\bmortgage-working-strategy-error\b/)
  }
  await audit(page)
})
