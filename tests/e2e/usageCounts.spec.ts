import { expect, test } from '@playwright/test'

for (const width of [1280, 768]) {
  test(`Home and About support keyboard access to usage counts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/')
    const overflows = () => page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)
    expect(await overflows()).toBe(false)

    const privacyLink = page.getByRole('button', { name: 'Privacy and usage counts', exact: true })
    await privacyLink.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('#privacy-usage-counts')).toBeFocused()
    expect(await overflows()).toBe(false)

    const checkbox = page.getByRole('checkbox', { name: 'Send usage counts', exact: true })
    await expect(checkbox).toBeChecked()
    await expect(checkbox).toBeEnabled()
    await page.keyboard.press('Tab')
    await expect(checkbox).toBeFocused()
    await page.keyboard.press('Space')
    await expect(checkbox).not.toBeChecked()
  })
}
