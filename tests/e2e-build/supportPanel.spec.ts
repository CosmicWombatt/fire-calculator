import { expect } from '@playwright/test'

import { editDebtRecyclingInputs, editFireInputs, waitForCurrent } from './calculatorActions'
import { test } from './network'

test('loading and calculating with the support panel makes no requests to Ko-fi', async ({ page, requests }) => {
  for (const [path, edit] of [
    ['/fire', editFireInputs],
    ['/debt-recycling', editDebtRecyclingInputs],
  ] as const) {
    await page.goto(path)
    await waitForCurrent(page)
    await expect(page.locator('.support-panel')).toBeVisible()
    await edit(page)
    await page.locator(':focus').blur()
    await waitForCurrent(page)
  }

  await page.goto('/about')
  await expect(page.locator('.support-panel')).toBeVisible()
  const koFiRequests = requests.filter(({ url }) => {
    const hostname = new URL(url).hostname.replace(/\.$/, '')
    return hostname === 'ko-fi.com' || hostname.endsWith('.ko-fi.com')
  })
  expect(koFiRequests).toEqual([])
})
