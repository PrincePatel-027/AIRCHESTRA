import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function wav(page: Page) {
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('#save-wav').click(),
  ])
  expect(download.suggestedFilename()).toMatch(/\.wav$/)
  const data = await readFile(await download.path())
  expect(data.toString('ascii', 0, 4)).toBe('RIFF')
  expect(data.toString('ascii', 8, 12)).toBe('WAVE')
  expect(data.length).toBeGreaterThan(44)
  expect(data.subarray(44).some((v) => v !== 0)).toBe(true)
  return data
}

async function select(page: Page, id: string) {
  await page.locator('nav [data-voice="' + id + '"]').click()
  await expect(page.locator('#sample')).toHaveText(id === 'theremin' ? 'Synth' : 'Samples')
}

test('eight tabla hits, overdub, mixer, saved session and real WAV without devices', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      document.documentElement.dataset.requested = 'yes'
      throw new DOMException('Denied', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await page.locator('#pointer').click()
  await select(page, 'tabla')
  await page.locator('#record').click()
  for (let i = 0; i < 8; i++) await page.keyboard.press('r', { delay: 90 })
  await expect(page.locator('#loop')).toHaveAttribute('data-mode', 'recording')
  await page.locator('#record').click()
  const lanes = page.locator('.lane')
  await expect(lanes).toHaveAttribute('data-hits', '8')
  await expect(lanes).toHaveText('Tabla')
  await page.locator('#loop-play').click()
  await expect(page.locator('#loop')).toHaveAttribute('data-mode', 'paused')
  await page.locator('#loop-play').click()
  await expect(page.locator('#loop')).toHaveAttribute('data-mode', 'playing')
  await select(page, 'keys')
  await page.locator('#record').click()
  await page.keyboard.down('q')
  await page.keyboard.down('e')
  await expect(lanes).toHaveCount(2)
  await page.keyboard.up('q')
  await page.keyboard.up('e')
  await expect(lanes.nth(1)).toHaveAttribute('data-hits', '2')
  await page.locator('#mix').click()
  await page.locator('.channel .silence').first().click()
  const title = page.locator('.track-name').last()
  await title.fill('Glass')
  await title.press('Enter')
  await expect(lanes.last()).toHaveText('Glass')
  await page.locator('#close-mix').click()
  await expect(page.locator('#projects')).toHaveAttribute('data-save', 'Saved on this browser')
  const mix = await wav(page)
  await expect(page.locator('html')).not.toHaveAttribute('data-requested', 'yes')
  await page.reload()
  await expect(page.locator('#resume')).toBeVisible()
  await page.locator('#pointer').click()
  await expect(lanes.last()).toHaveText('Glass')
  await expect(lanes.first()).toHaveClass(/silent/)
  expect(mix.equals(await wav(page))).toBe(true)
  await expect(page.locator('html')).not.toHaveAttribute('data-requested', 'yes')
  expect(errors).toEqual([])
})

test('failed samples retry, all voices load, camera refusal preserves the session', async ({
  page,
}) => {
  await page.route('**/samples/tabla/*.wav', (r) => r.abort())
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('No camera', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await page.locator('nav [data-voice=tabla]').click()
  await expect(page.locator('#retry')).toBeVisible()
  await page.unroute('**/samples/tabla/*.wav')
  await page.locator('#retry').click()
  await expect(page.locator('#sample')).toHaveText('Samples')
  for (const id of ['guitar', 'sitar', 'drumkit', 'theremin', 'keys']) {
    await select(page, id)
    await page.keyboard.press('q')
  }
  await page.locator('#camera').click()
  await expect(page.locator('#hint')).toContainText(/denied|camera/i)
  await expect(page.locator('#pointer')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('h1')).toHaveText('Piano')
  await expect(page.locator('#record')).toBeEnabled()
})

test('camera can take over and return the same stage without a second stream', async ({ page }) => {
  test.setTimeout(60000)
  await page.goto('/')
  await page.locator('#pointer').click()
  await page.locator('#add-pad').click()
  await expect(page.locator('#count')).toContainText('3 drums')
  await page.locator('#camera').click()
  await expect(page.locator('body')).toHaveAttribute('data-mode', 'camera', { timeout: 42000 })
  const track = await page
    .locator('video')
    .evaluateHandle(
      (video) => ((video as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0],
    )
  await select(page, 'guitar')
  await select(page, 'keys')
  await expect(page.locator('#fit')).toBeVisible()
  expect(await track.evaluate((t) => t.readyState)).toBe('live')
  await page.locator('#pointer').click()
  expect(await track.evaluate((t) => t.readyState)).toBe('ended')
  await page.locator('nav [data-voice=stage]').click()
  await expect(page.locator('#count')).toContainText('3 drums')
})

test('every rack position records audible pointer input on its displayed instrument', async ({
  page,
}) => {
  test.setTimeout(60000)
  await page.goto('/')
  await page.locator('#pointer').click()
  for (const [id, x, y] of [
    ['stage', 0.21, 0.32],
    ['keys', 0.44, 0.68],
    ['guitar', 0.7, 0.405],
    ['sitar', 0.67, 0.58],
    ['drumkit', 0.53, 0.58],
    ['tabla', 0.17, 0.6],
    ['theremin', 0.73, 0.54],
  ] as const) {
    if (id !== 'stage') await select(page, id)
    await page.locator('#record').click()
    const rect = await page.locator('#surface canvas').boundingBox()
    if (!rect) throw new Error('Missing playable surface')
    await page.mouse.move(rect.x + rect.width * x, rect.y + rect.height * y)
    await page.mouse.down()
    await expect(page.locator('#loop'), id).toHaveAttribute('data-mode', 'recording')
    await expect.poll(async () => page.locator('#time').textContent()).not.toMatch(/^00:00\.[0-2]$/)
    await page.mouse.up()
    await page.locator('#record').click()
    await expect(page.locator('.lane'), id).toHaveAttribute('data-hits', '1')
    await wav(page)
    await page.locator('#loop-undo').click()
    await expect(page.locator('#loop')).toHaveAttribute('data-mode', 'idle')
  }
})

test('focus, theme and project controls keep the session intact at laptop and phone sizes', async ({
  page,
}) => {
  await page.goto('/src/vision/lab/strings/index.html')
  await page.locator('#theme').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.locator('#pointer').click()
  const canvas = page.locator('#surface canvas')
  const width = await canvas.evaluate((el) => el.clientWidth)
  await page.locator('#focus').click()
  await expect.poll(() => canvas.evaluate((el) => el.clientWidth)).toBeGreaterThan(width)
  await page.keyboard.press('v')
  await expect(page.locator('nav')).toBeVisible()
  await page.locator('#projects').click()
  await page.locator('#project-name').fill('Practice')
  await page.locator('#save-project').click()
  await expect(page.locator('#project-title')).toHaveText('Practice')
  await page.setViewportSize({ width: 390, height: 844 })
  await select(page, 'keys')
  await expect(page.locator('#record')).toBeInViewport()
  expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(390)
  await page.reload()
  await expect(page.locator('#resume-name')).toContainText('Practice')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
})
