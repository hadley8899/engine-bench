import { expect, test } from '@playwright/test'
import { openMode, openSection } from './layout'

type DrawProbe = { calls: number; suppress: boolean }

test('profile live Golf before and after the cutaway changes', async ({ page, browser }) => {
  const baselineURL = process.env.CUTAWAY_BASELINE_URL
  test.skip(!baselineURL, 'Set CUTAWAY_BASELINE_URL to profile against a baseline server')
  await page.addInitScript(() => {
    const probe = { calls: 0, suppress: false }
    Object.assign(window, { cutawayDrawProbe: probe })
    for (const method of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements'] as const) {
      const original = WebGL2RenderingContext.prototype[method]
      Object.defineProperty(WebGL2RenderingContext.prototype, method, {
        value: new Proxy(original, {
          apply(draw, context, args) {
            probe.calls++
            if (!probe.suppress) return Reflect.apply(draw, context, args)
          },
        }),
      })
    }
  })
  for (const [build, url] of [['before', baselineURL!], ['after', '/']] as const) {
    await page.goto(url)
    await openSection(page, 'Starting build')
    await page.getByRole('button', { name: /Golf GTI/ }).first().click()
    await openMode(page, 'Bench')
    await expect(page.getByTestId('engine-view').locator('canvas')).toBeVisible()
    await page.getByRole('button', { name: 'Start engine', exact: true }).click()
    await expect(page.getByTestId('engine-status')).toHaveText('RUNNING')
    for (const suppress of [false, true]) {
      const result = await page.evaluate(async (suppress) => {
        const probe = (window as Window & { cutawayDrawProbe: DrawProbe }).cutawayDrawProbe
        probe.suppress = suppress
        await new Promise((resolve) => setTimeout(resolve, 1600))
        probe.calls = 0
        const start = performance.now()
        const intervals: number[] = []
        let previous = start
        while (previous - start < 3000) {
          const now = await new Promise<number>(requestAnimationFrame)
          if (now <= previous) continue
          intervals.push(now - previous)
          previous = now
        }
        intervals.sort((a, b) => a - b)
        return {
          fps: Math.round(intervals.length * 1000 / (previous - start)),
          p95ms: Math.round(intervals[Math.floor(intervals.length * 0.95)]),
          callsPerFrame: Math.round(probe.calls / intervals.length),
        }
      }, suppress)
      expect(result.callsPerFrame).toBeGreaterThan(0)
      console.log(JSON.stringify({ browser: browser.version(), build, suppressDraws: suppress, ...result }))
    }
    await page.getByRole('button', { name: 'Emergency stop' }).click()
  }
})
