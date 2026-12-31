import { levels, nameLimit, type Channel } from './mix'
import type { Layer } from './projects'
import type { Status } from './tape'

export function mixer(
  adjust: (index: number, mix: Channel, commit: boolean) => void,
  remove: (index: number) => void,
) {
  const panel = document.getElementById('mixer')!
  const toggle = document.getElementById('mix') as HTMLButtonElement
  const list = document.getElementById('channels')!
  const template = document.getElementById('channel') as HTMLTemplateElement
  const status = document.getElementById('mix-status')!
  const strips: ReturnType<typeof row>[] = []
  const colors = [
    '#92efdb',
    '#c5adff',
    '#ffb58e',
    '#92d9ff',
    '#f798b5',
    '#f1da89',
    '#95c2ff',
    '#bded91',
  ]

  function close() {
    if (panel.contains(document.activeElement)) toggle.focus()
    panel.hidden = true
    toggle.setAttribute('aria-expanded', 'false')
  }
  toggle.onclick = () => {
    if (!panel.hidden) return close()
    if (!strips.length) return
    panel.hidden = false
    toggle.setAttribute('aria-expanded', 'true')
  }
  document.getElementById('close-mix')!.onclick = close
  function refresh() {
    const gains = levels(strips)
    const live = gains.filter((g) => g > 0).length
    const soloing = strips.some((s) => s.mix.solo)
    toggle.classList.toggle('filtered', soloing || live < strips.length)
    toggle.classList.toggle('silent', !live)
    toggle.querySelector('span')!.textContent = !live ? 'Silent' : soloing ? 'Solo' : 'Mixer'
    status.textContent = !live
      ? 'All silent'
      : soloing
        ? 'Solo · ' + live + ' of ' + strips.length
        : live + ' of ' + strips.length + ' on'
    toggle.title = 'Mixer (X) · ' + status.textContent
    strips.forEach((s, i) => s.update(gains[i] > 0))
  }
  function row(index: number, initial: Channel) {
    const el = template.content.firstElementChild!.cloneNode(true) as HTMLElement
    const find = <T extends HTMLElement>(selector: string) => el.querySelector<T>(selector)!
    const name = find<HTMLInputElement>('.track-name')
    const volume = find<HTMLInputElement>('input[type=range]')
    const percent = find('.percent')
    const meter = find('.level i')
    const muted = find<HTMLButtonElement>('.silence')
    const solo = find<HTMLButtonElement>('.solo')
    const trash = find<HTMLButtonElement>('.remove')
    const label = 'Layer ' + (index + 1)
    el.setAttribute('aria-label', label)
    el.style.setProperty('--accent', colors[index % colors.length])
    find('.track-number').textContent = String(index + 1).padStart(2, '0')
    let mix = initial
    name.maxLength = nameLimit
    name.value = mix.name
    name.setAttribute('aria-label', label + ' name')
    volume.value = String(Math.round(mix.volume * 100))

    function edit(change: Partial<Channel>, commit = true) {
      mix = { ...mix, ...change }
      adjust(index, mix, commit)
      refresh()
    }
    name.onfocus = () => name.select()
    name.onchange = () => {
      name.value = name.value.trim() || mix.name
      if (name.value !== mix.name) edit({ name: name.value })
    }
    name.onkeydown = (e) => {
      if (e.key === 'Escape') name.value = mix.name
      if (e.key === 'Escape' || e.key === 'Enter') {
        e.preventDefault()
        name.blur()
      }
    }
    // Apply every movement to audio, write only the released fader to storage.
    volume.oninput = () => edit({ volume: volume.valueAsNumber / 100 }, false)
    volume.onchange = () => edit({ volume: volume.valueAsNumber / 100 })
    muted.onclick = () => edit({ muted: !mix.muted, solo: false })
    solo.onclick = () => edit({ solo: !mix.solo, muted: false })
    trash.onclick = () => {
      if (confirm('Delete layer ' + (index + 1) + ' “' + mix.name + '”? This cannot be undone.'))
        remove(index)
    }
    list.append(el)
    return {
      get mix() {
        return mix
      },
      el,
      trash,
      update(audible: boolean) {
        const id = label + ' · ' + mix.name
        el.classList.toggle('silent', !audible)
        percent.textContent = volume.value + '%'
        volume.setAttribute('aria-valuetext', percent.textContent)
        volume.setAttribute('aria-label', id + ' volume')
        volume.style.setProperty('--amount', percent.textContent)
        muted.setAttribute('aria-pressed', String(mix.muted))
        solo.setAttribute('aria-pressed', String(mix.solo))
        trash.title = 'Delete ' + id
        trash.setAttribute('aria-label', trash.title)
        if (!audible) meter.style.transform = 'scaleX(0)'
      },
      read(value: number) {
        meter.style.transform = 'scaleX(' + Math.min(1, Math.sqrt(value * 2.5)) + ')'
      },
    }
  }

  return {
    close,
    sync(layers: Layer[], from = 0) {
      for (const s of strips.splice(from)) s.el.remove()
      for (let i = from; i < layers.length; i++) strips.push(row(i, layers[i].mix))
      if (!strips.length) close()
      toggle.hidden = !strips.length
      refresh()
    },
    monitor(s: Status) {
      const recording = s.mode === 'recording' || s.mode === 'armed'
      for (let i = 0; i < strips.length; i++) {
        const strip = strips[i]
        if (strip.trash.disabled !== recording) strip.trash.disabled = recording
        if (!panel.hidden || s.mode === 'paused') strip.read(s.meters[i] ?? 0)
      }
    },
    key(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement && e.target.type === 'text') return true
      if (e.ctrlKey || e.metaKey || e.altKey) return false
      if (e.key === 'Escape' && !panel.hidden) {
        e.preventDefault()
        close()
        return true
      }
      if (e.key.toLowerCase() === 'x' && !toggle.hidden) {
        if (!e.repeat) toggle.click()
        return true
      }
      return (
        e.key === ' ' &&
        e.target instanceof HTMLButtonElement &&
        (e.target === toggle || panel.contains(e.target))
      )
    },
  }
}
