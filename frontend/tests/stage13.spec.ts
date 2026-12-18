import { expect, test } from '@playwright/test'
import { openMode, openSection } from './layout'

test('the inline-four can be inspected assembled or exploded on a phone', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  const view = page.getByTestId('engine-view')
  const canvas = view.locator('canvas')
  await expect(canvas).toBeVisible()
  const exploded = view.getByRole('button', { name: 'Exploded', exact: true })
  await expect(exploded).toHaveAttribute('aria-pressed', 'false')
  const assembled = await canvas.screenshot()
  await exploded.focus()
  await page.keyboard.press('Space')
  await expect(exploded).toHaveAttribute('aria-pressed', 'true')
  const separated = await canvas.screenshot({ path: testInfo.outputPath('exploded-inline-four.png') })
  expect(separated.equals(assembled)).toBe(false)

  const cylinder = view.getByRole('button', { name: 'Inspect cylinder 3' })
  await cylinder.click()
  await expect(cylinder).toHaveAttribute('aria-pressed', 'true')
  const canvasBox = (await canvas.boundingBox())!
  const presetsBox = (await view.getByRole('group', { name: 'Engine camera views' }).boundingBox())!
  const viewportBox = (await view.boundingBox())!
  expect(canvasBox.y + canvasBox.height).toBeLessThanOrEqual(presetsBox.y)
  expect(presetsBox.x + presetsBox.width).toBeLessThanOrEqual(viewportBox.x + viewportBox.width)

  await view.getByRole('button', { name: 'Timing camera view' }).click()
  await exploded.click()
  await expect(exploded).toHaveAttribute('aria-pressed', 'false')
  await expect(page.getByText('LIVE CUTAWAY · INLINE FOUR')).toBeVisible()
  expect(errors).toEqual([])
})

test('the V8 cutaway fits its camera and cylinder controls at phone width', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page.getByRole('button', { name: 'GM LS3 6.2 V8', exact: true }).click()
  await openMode(page, 'Bench')
  const view = page.getByTestId('engine-view')
  await view.getByRole('button', { name: 'Crank camera view' }).click({ timeout: 8000 })
  const exploded = view.getByRole('button', { name: 'Exploded', exact: true })
  await exploded.click()
  await expect(exploded).toHaveAttribute('aria-pressed', 'true')
  const last = view.getByRole('button', { name: 'Inspect cylinder 8' })
  await last.click()
  await expect(last).toHaveAttribute('aria-pressed', 'true')
  const viewBox = (await view.boundingBox())!
  const lastBox = (await last.boundingBox())!
  expect(lastBox.x + lastBox.width).toBeLessThanOrEqual(viewBox.x + viewBox.width)
  const presetsBox = (await view.getByRole('group', { name: 'Engine camera views' }).boundingBox())!
  const firstBox = (await view.getByRole('button', { name: 'Inspect cylinder 1' }).boundingBox())!
  expect(presetsBox.y + presetsBox.height).toBeLessThanOrEqual(firstBox.y)
})

test('the bench can select cylinders and run a quick test without WebGL', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = new Proxy(HTMLCanvasElement.prototype.getContext, {
      apply(target, canvas, args: [string]) {
        return args[0].startsWith('webgl') ? null : Reflect.apply(target, canvas, args)
      },
    })
  })
  await page.goto('/')
  const view = page.getByTestId('engine-view')
  await expect(view.getByText('3D needs WebGL.', { exact: false })).toBeVisible()
  await expect(view.locator('canvas')).toHaveCount(0)
  await expect(view.getByRole('button', { name: 'Exploded', exact: true })).toBeDisabled()
  const cylinder = view.getByRole('button', { name: 'Inspect cylinder 2' })
  await cylinder.click()
  await expect(cylinder).toHaveAttribute('aria-pressed', 'true')
  await openMode(page, 'Dyno')
  await page.getByLabel('Start RPM', { exact: true }).fill('1800')
  await page.getByLabel('End RPM', { exact: true }).fill('2600')
  await page.getByRole('button', { name: 'Quick test', exact: true }).click()
  await expect(page.getByTestId('run-summary')).toContainText('COMPLETE')
})

test('the inline-six, V6 and boxer use the exploded bank view', async ({ page }) => {
  await page.goto('/')
  for (const layout of ['Four-stroke inline-six', 'Four-stroke V6', 'Four-stroke boxer-four']) {
    await openSection(page, 'Geometry')
    await page.getByRole('combobox', { name: /^Cycle and layout/ }).click()
    await page.getByRole('option', { name: layout, exact: true }).click()
    await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()
    await openMode(page, 'Bench')
    const view = page.getByTestId('engine-view')
    const canvas = view.locator('canvas')
    const exploded = view.getByRole('button', { name: 'Exploded', exact: true })
    const assembled = await canvas.screenshot()
    await exploded.click()
    await expect(exploded).toHaveAttribute('aria-pressed', 'true')
    expect((await canvas.screenshot()).equals(assembled)).toBe(false)
    await exploded.click()
    await expect(exploded).toHaveAttribute('aria-pressed', 'false')
  }
})

test('each two-stroke layout separates its pipe and cylinder assemblies', async ({ page }) => {
  await page.goto('/')
  for (const name of ['125 race two-stroke', 'Yamaha RD350LC', 'Aprilia RS250']) {
    await openSection(page, 'Starting build')
    await page.getByRole('button', { name: new RegExp(`^${name}`) }).first().click()
    await openMode(page, 'Bench')
    const view = page.getByTestId('engine-view')
    const canvas = view.locator('canvas')
    const exploded = view.getByRole('button', { name: 'Exploded', exact: true })
    const assembled = await canvas.screenshot()
    await exploded.click()
    await expect(exploded).toHaveAttribute('aria-pressed', 'true')
    expect((await canvas.screenshot()).equals(assembled)).toBe(false)
    await view.getByRole('button', { name: 'Pipe camera view' }).click()
    await exploded.click()
    await expect(exploded).toHaveAttribute('aria-pressed', 'false')
  }
})
