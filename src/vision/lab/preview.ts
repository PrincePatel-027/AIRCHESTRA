import type { TrackedHand } from '../hands'
import { drawHands } from './overlay'

// Development entry point for the L0 preview. No camera or audio is opened by the link.
export function offerKeysLab(root: HTMLElement) {
  if (document.querySelector('[data-keys-lab-link]')) return
  const entry = document.createElement('aside')
  entry.dataset.keysLabLink = ''
  entry.style.cssText =
    'display:flex;align-items:center;flex-wrap:wrap;gap:12px;padding:14px 18px;background:#10271f;color:#e7f9f1;border-radius:12px;font:15px/1.4 system-ui'
  const link = document.createElement('a')
  link.href = '/src/vision/lab/'
  link.textContent = 'Open Keys Lab →'
  link.style.cssText =
    'background:#80efc0;color:#10271f;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:650'
  entry.append(link, 'Play the 15 keys with both hands. The lab only needs your camera.')
  root.before(entry)
}

export function attachPreview(video: HTMLVideoElement, hands = 2) {
  if (!video.matches('#app > video[data-camera-preview]')) return
  const stage = document.createElement('div')
  stage.style.cssText =
    'position:relative;width:fit-content;max-width:100%;margin:12px 0;overflow:hidden;border-radius:12px'
  const canvas = document.createElement('canvas')
  const g = canvas.getContext('2d')
  if (!g) return
  canvas.width = 960
  canvas.height = Math.round((960 * (video.videoHeight || 3)) / (video.videoWidth || 4))
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'
  canvas.setAttribute('aria-label', 'Hand skeletons and fingertips')
  const status = document.createElement('span')
  status.textContent = 'Loading hand tracking…'
  const previousStyle = video.style.cssText
  video.style.cssText += ';display:block;max-width:100%;height:auto;transform:scaleX(-1)'
  video.before(stage)
  const rate = document.createElement('span')
  rate.style.cssText = 'color:#b8f0db;font:11px/1.5 system-ui;white-space:nowrap'
  const badge = document.createElement('div')
  badge.style.cssText =
    'position:absolute;top:6px;left:6px;display:grid;background:#091e19da;color:white;padding:4px 8px;border-radius:8px;font:13px/1.4 system-ui;pointer-events:none'
  badge.append(status, rate)
  stage.append(video, canvas, badge)
  return {
    performance(camera: number, tracking: number, backend: string) {
      rate.textContent =
        'Camera ' + Math.round(camera) + ' · Tracking ' + Math.round(tracking) + ' fps · ' + backend
    },
    draw(tracks: TrackedHand[]) {
      drawHands(g, tracks)
      const label = tracks.length
        ? 'Hands tracked · ' + tracks.length + ' / ' + hands
        : 'Show your palm to the camera'
      if (status.textContent !== label) status.textContent = label
    },
    fail(message: string) {
      status.textContent = message
    },
    stop() {
      video.style.cssText = previousStyle
      stage.replaceWith(video)
    },
  }
}
