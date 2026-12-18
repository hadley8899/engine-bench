import { expect, test } from '@playwright/test'
import { openMode, openSection } from './layout'

async function quickTest(page: import('@playwright/test').Page) {
  await openMode(page, 'Dyno')
  await page.getByLabel('Start RPM', { exact: true }).fill('1800')
  await page.getByLabel('End RPM', { exact: true }).fill('2600')
  await page.getByRole('button', { name: 'Quick test', exact: true }).click()
  await expect(page.getByTestId('run-summary')).toContainText('COMPLETE', {
    timeout: 60000,
  })
}

test('Stage 12.1 pressure-wave tuning is explicit and runs through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Exhaust')
  const waves = page.getByRole('switch', {
    name: 'Simulate exhaust pressure waves',
  })
  await expect(waves).toBeChecked()
  await expect(page.getByText(/Primary length, collector layout and valve overlap/)).toBeVisible()

  // Capture the explicitly compatible, pressure-wave-off result first.
  await waves.uncheck()
  await expect(page.getByText(/without changing gas exchange or power/)).toBeVisible()
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()
  await quickTest(page)

  // A tuned long tri-Y rebuilds and completes the same worker procedure.
  await openSection(page, 'Exhaust')
  await waves.check()
  await page.getByLabel('Header length (mm)').fill('1500')
  await page.getByRole('combobox', { name: 'Collector' }).click()
  await page.getByRole('option', { name: '4-2-1 (tri-Y)' }).click()
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()
  await quickTest(page)
  await expect(page.getByTestId('run-summary')).toContainText('vs Baseline')
  expect(errors).toEqual([])
})

test('Stage 12.2 heated-port K20 completes a low-speed worker pull', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page
    .getByRole('button', { name: 'Honda Civic Type R FD2 K20A', exact: true })
    .click()
  await expect(page.getByTestId('command-bar')).toContainText('K20A')

  await openMode(page, 'Dyno')
  await page.getByLabel('Start RPM', { exact: true }).fill('1500')
  await page.getByLabel('End RPM', { exact: true }).fill('2500')
  await page.getByRole('button', { name: 'Quick test', exact: true }).click()
  await expect(page.getByTestId('run-summary')).toContainText('COMPLETE', {
    timeout: 60000,
  })
  expect(errors).toEqual([])
})

test('Stage 12.3 and 12.4 cam motion and valve relief run through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page.getByRole('button', { name: 'GM LS3 6.2 V8', exact: true }).click()
  await openSection(page, 'Camshaft')

  await expect(page.getByRole('combobox', { name: 'Valve motion' })).toHaveText(
    'Performance polynomial',
  )
  await expect(page.getByLabel('Effective valve relief (mm)')).toHaveValue('4.7')
  await page.getByRole('combobox', { name: 'Valve motion' }).click()
  await page.getByRole('option', { name: 'Race polynomial' }).click()
  await page.getByLabel('Effective valve relief (mm)').fill('5.0')
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()

  await quickTest(page)
  expect(errors).toEqual([])
})

test('Stage 12.5 tuned two-stroke charging runs through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page.getByRole('button', { name: 'Yamaha YZ125', exact: true }).click()
  await openSection(page, 'Ports and pipe')

  await expect(page.getByRole('combobox', { name: 'Charging model' })).toHaveText(
    'Tuned racing',
  )
  await expect(page.getByLabel('Auxiliary width (mm)')).toHaveValue('20')
  await page.getByLabel('Auxiliary width (mm)').fill('19')
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()

  await openMode(page, 'Dyno')
  await page.getByLabel('Start RPM', { exact: true }).fill('9000')
  await page.getByLabel('End RPM', { exact: true }).fill('12000')
  await page.getByRole('button', { name: 'Quick test', exact: true }).click()
  await expect(page.getByTestId('run-summary')).toContainText('COMPLETE', {
    timeout: 60000,
  })
  expect(errors).toEqual([])
})

test('Stage 12.6 torque-based Golf keeps real boost through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page
    .getByRole('button', { name: 'VW Golf GTI Mk5 2.0 TFSI', exact: true })
    .click()
  await openSection(page, 'Forced induction')
  await expect(page.getByLabel('Boost target (bar)', { exact: true })).toHaveValue(
    '0.9',
  )

  await openMode(page, 'Maps')
  await page.getByRole('tab', { name: 'Torque request' }).click()
  await expect(
    page.getByText(/electronic throttle closes as needed/i),
  ).toBeVisible()

  await quickTest(page)
  expect(errors).toEqual([])
})

test('Stage 12.7 representative turbo maps run through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page.getByRole('button', { name: 'Turbo hot hatch', exact: true }).click()
  await openSection(page, 'Forced induction')
  await expect(page.getByRole('combobox', { name: 'Compressor map' })).toHaveText(
    'Representative speed lines',
  )
  await expect(page.getByRole('combobox', { name: 'Turbine map' })).toHaveText(
    'Representative radial map',
  )
  await page.getByRole('combobox', { name: 'Compressor map' }).click()
  await page.getByRole('option', { name: 'Legacy ellipse' }).click()
  await page.getByRole('combobox', { name: 'Turbine map' }).click()
  await page.getByRole('option', { name: 'Legacy nozzle' }).click()
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()
  await quickTest(page)
  expect(errors).toEqual([])
})

test('Stage 12.8 Japanese RON 100 combustion runs through the dyno worker', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page
    .getByRole('button', { name: 'Honda Civic Type R FD2 K20A', exact: true })
    .click()
  await openSection(page, 'Combustion')
  await expect(page.getByRole('combobox', { name: 'Fuel' })).toHaveText(
    'RON 100 Japanese premium',
  )
  await quickTest(page)
  expect(errors).toEqual([])
})

test('shared builds require explicit loading and runs export with provenance', async ({ page }) => {
  await page.goto('/')
  await openSection(page, 'Parts')
  await page.getByRole('combobox', { name: 'Piston cooling' }).click()
  await page.getByRole('option', { name: 'Oil jets' }).click()
  await openSection(page, 'Exhaust')
  await page.getByRole('switch', { name: 'Secondary-air injection' }).check()
  await page.getByRole('button', { name: 'Stop & rebuild engine' }).click()
  await openMode(page, 'Library')
  await page.getByRole('button', { name: 'Share applied build' }).click()
  const url = await page.getByLabel('Build link').inputValue()
  const recipient = await page.context().newPage()
  await recipient.goto(url)
  await recipient.getByRole('button', { name: 'Keep my build' }).click()
  await openSection(recipient, 'Parts')
  await expect(recipient.getByRole('combobox', { name: 'Piston cooling' })).toContainText('Standard cooling')
  await recipient.goto(url)
  await recipient.getByRole('button', { name: 'Load shared build' }).click()
  await openSection(recipient, 'Parts')
  await expect(recipient.getByRole('combobox', { name: 'Piston cooling' })).toContainText('Oil jets')
  await openSection(recipient, 'Exhaust')
  await expect(recipient.getByRole('switch', { name: 'Secondary-air injection' })).toBeChecked()
  await quickTest(recipient)
  const download = recipient.waitForEvent('download')
  await recipient.getByRole('button', { name: 'Export unverified run' }).click()
  const stream = await (await download).createReadStream()
  const chunks = []
  for await (const chunk of stream) chunks.push(chunk)
  const exported = JSON.parse(Buffer.concat(chunks).toString())
  expect(exported.verification).toBe('unverified')
  expect(exported.run.engine.thermalModel).toBe('oilJets')
  expect(exported.run.status).toBe('complete')
  expect(exported.run.samples.length).toBeGreaterThan(0)
  await recipient.goto('/#build=invalid')
  await expect(recipient.getByTestId('status-strip')).toContainText('Invalid or oversized')
})

test('audio interruption and worker failure recover without a reload', async ({ page }) => {
  await page.addInitScript(() => {
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        window.addEventListener('test-suspend', () => void this.suspend(), { once: true })
      }
    }
    let injectFailure = true
    window.Worker = class extends Worker {
      constructor(url: URL | string, options?: WorkerOptions) {
        super(url, options)
        this.addEventListener('message', ({ data }) => {
          if (injectFailure && data.type === 'run' && data.value.status === 'running' &&
              data.value.samples.length > 0) {
            injectFailure = false
            // Let the host receive this sample before losing the worker.
            setTimeout(() => this.dispatchEvent(new ErrorEvent('error')), 0)
          }
        })
      }
    }
  })
  await page.goto('/')
  const start = page.getByRole('button', { name: 'Start engine', exact: true })
  await start.click()
  await expect(page.getByTestId('engine-status')).toHaveText('RUNNING')
  await page.evaluate(() => window.dispatchEvent(new Event('test-suspend')))
  await expect(page.getByTestId('status-strip')).toContainText('Audio was interrupted')
  await start.click()
  await expect(page.getByTestId('engine-status')).toHaveText('RUNNING')
  await openMode(page, 'Dyno')
  const quick = page.getByRole('button', { name: 'Quick test', exact: true })
  await quick.click()
  const summary = page.getByTestId('run-summary')
  await expect(summary).toContainText('ABORTED')
  await expect(summary).toContainText(/[1-9]\d* points/)
  await expect(summary).toContainText('Quick-test worker stopped')
  await expect(page.getByTestId('status-strip')).toContainText('Retry')
  await page.getByLabel('End RPM', { exact: true }).fill('3000')
  await quick.click()
  await page.getByRole('button', { name: 'Replace and test' }).click()
  await expect(summary).toContainText('COMPLETE', { timeout: 60000 })
})

test('release check measures the live bench, audio and a worker pull', async ({ page, browser }) => {
  await page.goto('/')
  await openSection(page, 'Starting build')
  await page.getByRole('button', { name: /Golf GTI/ }).first().click()
  await openSection(page, 'Parts')
  await expect(page.getByRole('switch', { name: 'Dual-mass flywheel' })).toBeChecked()
  const twins = page.getByRole('switch', { name: /Twin catalysts/ })
  await expect(twins).toBeChecked()
  await twins.focus()
  await page.keyboard.press('Space')
  await expect(twins).not.toBeChecked()
  await page.keyboard.press('Space')
  await expect(twins).toBeChecked()
  await expect(page.getByRole('switch', { name: /Cold split injection/ })).toBeChecked()
  await expect(page.getByRole('combobox', { name: 'Intake manifold' })).toHaveText('Low-load tumble flaps')
  await expect(page.getByRole('button', { name: 'Stop & rebuild engine' })).toBeDisabled()
  await openMode(page, 'Bench')
  await page.getByRole('button', { name: 'Start engine', exact: true }).click()
  await expect(page.getByTestId('engine-status')).toHaveText('RUNNING')
  const frames = await page.evaluate(async () => {
    const intervals: number[] = []
    const start = performance.now()
    let previous = start
    while (previous - start < 3000) {
      await new Promise(requestAnimationFrame)
      const now = performance.now()
      intervals.push(now - previous)
      previous = now
    }
    intervals.sort((a, b) => a - b)
    return {
      fps: Math.round(intervals.length * 1000 / (previous - start)),
      p95ms: Math.round(intervals[Math.floor(intervals.length * 0.95)]),
    }
  })
  expect(frames.fps).toBeGreaterThan(0)
  const audio = await page.locator('.bench-footer details p').textContent()
  await expect(page.getByTestId('engine-status')).toHaveText('RUNNING')
  await openMode(page, 'Dyno')
  await page.getByLabel('Start RPM', { exact: true }).fill('1800')
  await page.getByLabel('End RPM', { exact: true }).fill('2600')
  const start = Date.now()
  await page.getByRole('button', { name: 'Quick test', exact: true }).click()
  await expect(page.getByTestId('run-summary')).toContainText('COMPLETE', { timeout: 60000 })
  console.log({ browser: browser.version(), ...frames, audio, quickTestMs: Date.now() - start })
})
