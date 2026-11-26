import { expect, type Page } from '@playwright/test'
import { investments, loanBalance, monthlyExcessCash, monthlyRepayment, salary } from './network'

export function waitForCurrent(page: Page) {
  return expect(page.getByText('Results up to date', { exact: true })).toBeVisible({ timeout: 15_000 })
}

export async function openFirePlanner(page: Page) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Open FIRE Planner' }).click()
}

export async function editInvestments(page: Page) {
  await page.getByRole('button', { name: /Investments/ }).click()
  await page.getByRole('textbox', { name: 'Investments outside super', exact: true }).fill(investments)
}

export function editLoanBalance(page: Page) {
  return page.getByLabel('Current home loan balance').fill(loanBalance)
}

export async function editFireInputs(page: Page) {
  await page.getByRole('button', { name: /Income & super/ }).click()
  await page.getByRole('region', { name: 'You', exact: true })
    .getByLabel('Salary before tax, excluding super').fill(salary)
  await editInvestments(page)
}

export async function editDebtRecyclingInputs(page: Page) {
  // The example repayment is too low to amortise the edited loan balance.
  await page.getByLabel('Required monthly mortgage repayment').fill(monthlyRepayment)
  await editLoanBalance(page)
  await page.getByLabel('Monthly excess cash').fill(monthlyExcessCash)
}
