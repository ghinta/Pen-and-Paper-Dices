import test from 'node:test'
import assert from 'node:assert/strict'
import { devices, webkit, expect } from '@playwright/test'
import { preview } from 'vite'

test(
  'mobile WebKit reopens the installed site and rolls with the server stopped',
  { timeout: 60000 },
  async (t) => {
    const base = '/Pen-and-Paper-Dices/'
    const url = 'http://127.0.0.1:4173' + base
    const server = await preview({ base, preview: { port: 4173, strictPort: true, host: '127.0.0.1' } })
    let stopped = false
    t.after(async () => {
      if (!stopped) await server.close()
    })
    const context = await webkit.launchPersistentContext('', {
      ...devices['iPhone 13'],
      reducedMotion: 'no-preference',
      headless: true,
    })
    t.after(() => context.close())
    const page = context.pages()[0] || (await context.newPage())
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.setDefaultTimeout(7500)
    const button = (name) => page.getByRole('button', { name, exact: true })
    const settled = async () => {
      await expect(page.getByRole('button', { name: /Nochmal/ })).toBeVisible({ timeout: 7500 })
      await expect(page.locator('canvas[aria-label]')).toHaveAttribute('data-render', 'physics')
      return Number(await page.locator('.result b').innerText())
    }
    await page.goto(url)
    await expect(button('Offline bereit')).toBeVisible({ timeout: 10000 })
    await expect(page.locator('.roll')).toBeInViewport({ ratio: 1 })
    await page.getByRole('button', { name: 'Vorteil', exact: true }).click()
    await page.locator('.roll').click()
    const first = await settled()
    const pair = (await page.locator('.result span').innerText()).match(/\d+/g).map(Number)
    assert.equal(first, Math.max(...pair))

    // Make a fresh top-level navigation, excluding HTTP cache reuse via a
    // unique query string. The service worker must also serve its 3D worker.
    await page.goto('about:blank')
    await server.close()
    stopped = true
    await assert.rejects(fetch(url))
    await page.goto(url + '?offline-test=1')
    await expect(button('Offline bereit')).toBeVisible()
    await button('W100').click()
    await page.locator('.roll').click()
    const percentile = await settled()
    assert.ok(percentile >= 1 && percentile <= 100)
    const digits = (await page.locator('.result span').innerText()).match(/\d+/g).map(Number)
    assert.equal(percentile, digits[0] + digits[1] || 100)

    await button('W6').click()
    await button('Anzahl erhöhen').click()
    await page.getByRole('switch', { name: 'Mischen' }).click()
    await button('W8').click()
    await button('Bonus / Malus erhöhen').click()
    await page.locator('.roll').click()
    const sum = await settled()
    const parts = (await page.locator('.result span').innerText()).match(/\d+/g).map(Number)
    assert.equal(parts.length, 4)
    assert.equal(
      sum,
      parts.reduce((a, b) => a + b, 0),
    )
    await button('Verlauf öffnen').click()
    await expect(page.locator('.entry')).toHaveCount(3)
    assert.deepEqual(errors, [])
  },
)
