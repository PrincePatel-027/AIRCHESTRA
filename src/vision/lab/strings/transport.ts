import {
  barOptions,
  beatAt,
  beatsPerBar,
  defaults,
  lengths,
  maxBpm,
  minBpm,
  type Rhythm,
} from './rhythm'
import type { Status } from './tape'

export function transport(
  duration: HTMLSelectElement,
  edit: (rhythm: Rhythm) => void,
  closeMixer: () => void,
) {
  const el = (id: string) => document.getElementById(id)!
  const button = (id: string) => el(id) as HTMLButtonElement
  const trigger = button('rhythm-open'),
    panel = el('rhythm')
  const free = button('free'),
    sync = button('sync'),
    click = button('click')
  const bars = el('bars') as HTMLSelectElement
  const bpm = el('bpm') as HTMLInputElement,
    slider = el('tempo-slider') as HTMLInputElement
  const snap = el('strength') as HTMLInputElement
  const dots = el('beat-lights'),
    count = el('count-in')
  let settings = defaults
  let locked = false,
    busy = false
  let lit = -1
  for (const n of barOptions) bars.add(new Option(n + (n === 1 ? ' bar' : ' bars'), String(n)))
  bpm.min = slider.min = String(minBpm)
  bpm.max = slider.max = String(maxBpm)

  function render() {
    const r = settings
    free.setAttribute('aria-pressed', String(!r.sync))
    sync.setAttribute('aria-pressed', String(r.sync))
    click.setAttribute('aria-pressed', String(r.click))
    trigger.classList.toggle('synced', r.sync)
    trigger.querySelector('span')!.textContent = r.sync ? r.bpm + ' BPM' : 'Rhythm'
    trigger.title = r.sync ? 'Rhythm (R) · ' + r.bpm + ' BPM' : 'Rhythm (R)'
    el('timing').hidden = !r.sync
    slider.value = bpm.value = String(r.bpm)
    bars.value = String(r.bars)
    snap.value = String(Math.round(r.strength * 100))
    el('snap-output').textContent = r.strength ? snap.value + '%' : 'Off'
    for (let i = 0; i < duration.options.length; i++)
      duration.options[i].text = r.sync ? bars.options[i].text : lengths[i] + ' s'
    duration.selectedIndex = barOptions.indexOf(r.bars)
    duration.title = r.sync ? 'Bars per loop' : 'Maximum recording length'
    duration.setAttribute('aria-label', duration.title)
    bars.disabled = free.disabled = sync.disabled = locked || busy
    trigger.disabled = busy
    el('rhythm-help').textContent = r.sync
      ? locked
        ? 'Tempo and snap affect all layers. Set snap to zero for your original timing.'
        : 'Count in for four beats. Play when the countdown ends. New layers start on a downbeat.'
      : locked
        ? 'Free loop. Choose Sync before the first recording of a new loop.'
        : 'Free starts on your first sound. Choose Sync for a count-in and a steady beat.'
  }
  function change(update: Partial<Rhythm>) {
    if (busy) return
    settings = { ...settings, ...update }
    render()
    edit(settings)
  }
  function close() {
    if (panel.contains(document.activeElement)) trigger.focus()
    trigger.setAttribute('aria-expanded', 'false')
    panel.hidden = true
  }
  trigger.onclick = () => {
    if (!panel.hidden) return close()
    closeMixer()
    panel.hidden = false
    trigger.setAttribute('aria-expanded', 'true')
  }
  button('close-rhythm').onclick = close
  free.onclick = () => change({ sync: false })
  sync.onclick = () => change({ sync: true })
  click.onclick = () => change({ click: !settings.click })
  bars.onchange = () => change({ bars: Number(bars.value) })
  duration.onchange = () => change({ bars: barOptions[duration.selectedIndex] })
  function tempo(value: number) {
    change({
      bpm: Number.isFinite(value)
        ? Math.round(Math.max(minBpm, Math.min(maxBpm, value)))
        : settings.bpm,
    })
  }
  button('slower').onclick = () => tempo(settings.bpm - 1)
  button('faster').onclick = () => tempo(settings.bpm + 1)
  slider.oninput = () => {
    bpm.value = slider.value
  }
  slider.onchange = () => tempo(slider.valueAsNumber)
  bpm.onchange = () => tempo(bpm.valueAsNumber)
  bpm.onkeydown = (e) => {
    if (e.key === 'Escape') bpm.value = String(settings.bpm)
    if (e.key === 'Escape' || e.key === 'Enter') {
      e.preventDefault()
      bpm.blur()
    }
  }
  snap.oninput = () => {
    el('snap-output').textContent = snap.valueAsNumber ? snap.value + '%' : 'Off'
  }
  snap.onchange = () => change({ strength: snap.valueAsNumber / 100 })
  function reset(r: Rhythm = defaults) {
    close()
    dots.hidden = count.hidden = true
    lit = -1
    locked = busy = false
    settings = r
    render()
  }
  reset()
  return {
    reset,
    close,
    get settings() {
      return settings
    },
    key(e: KeyboardEvent) {
      if (e.target === bpm) return true
      if (e.altKey || e.ctrlKey || e.metaKey) return false
      if (!panel.hidden && e.key === 'Escape') {
        close()
        e.preventDefault()
        return true
      }
      if (e.key.toLowerCase() === 'r' && !trigger.closest('[hidden]')) {
        if (!e.repeat) trigger.click()
        return true
      }
      if (e.key.toLowerCase() === 'x' || e.key.toLowerCase() === 'p') close()
      return (
        e.key === ' ' &&
        (e.target === trigger || (e.target instanceof HTMLElement && panel.contains(e.target)))
      )
    },
    update(s: Status) {
      const taking = s.mode === 'armed' || s.mode === 'recording'
      if (locked !== !!s.layers || taking !== busy) {
        locked = !!s.layers
        busy = taking
        if (taking) close()
        render()
      }
      const running = settings.sync && s.length > 0 && s.mode !== 'paused'
      if (dots.hidden === running) dots.hidden = !running
      if (running) {
        const beat = beatAt(s.cursor, s.length, settings.bars) % beatsPerBar
        if (lit !== beat) {
          lit = beat
          for (let i = 0; i < dots.children.length; i++)
            dots.children[i].classList.toggle('lit', i === beat)
        }
      }
      const counting = running && s.mode === 'armed'
      if (count.hidden === counting) count.hidden = !counting
      if (counting) {
        const n = String(
          Math.max(
            1,
            beatAt(s.cursor + s.lead, s.length, settings.bars) -
              beatAt(s.cursor, s.length, settings.bars),
          ),
        )
        if (count.textContent !== n) count.textContent = n
      }
    },
  }
}
