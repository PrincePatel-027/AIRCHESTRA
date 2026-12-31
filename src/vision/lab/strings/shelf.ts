import { Conflict, describe, library, type Loaded, type Meta, type Project } from './projects'

const get = (id: string) => document.getElementById(id)!
const format = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const defaultName = () => 'Session · ' + format.format(new Date())
function problem(e: unknown) {
  if (e instanceof Conflict)
    return 'This project changed in another tab. Save a copy to keep your edits.'
  if (e instanceof DOMException && e.name === 'QuotaExceededError')
    return 'Storage full. Your changes are in memory. Save a WAV before leaving.'
  return 'Browser storage unavailable. Save a WAV before leaving.'
}

export function shelf(stage: {
  snapshot(): Project
  replace(doc?: Loaded): void
  busy(): boolean
  reset(): void
  notify(message: string): void
}) {
  const panel = get('shelf') as HTMLDialogElement
  const button = get('projects') as HTMLButtonElement
  const name = get('project-name') as HTMLInputElement
  const form = get('project-save') as HTMLFormElement
  const list = get('project-list')
  const warning = get('project-warning')
  const summary = get('project-summary')
  const resume = get('resume')
  let live = false
  let selected: Loaded | undefined
  let current: Meta | undefined
  let generation = 0
  let writes = Promise.resolve()
  let latest = 0
  let saving = false
  let failed = false
  let locked = false
  let opening = 0
  let persisted = false

  function status(text: string, error = false) {
    get('project-title').textContent = current?.name ?? 'Untitled session'
    button.dataset.save = error ? 'error' : text
    button.title = 'Projects · ' + text + ' (P)'
    summary.textContent = text
    warning.hidden = !error
    warning.textContent = error ? text : ''
  }
  function choose(doc?: Loaded) {
    selected = doc
    resume.hidden = !doc
    get('resume-name').textContent = doc ? 'Continue ' + doc.meta.name : ''
  }
  function activate(doc?: Loaded) {
    generation++
    current = doc?.meta
    saving = false
    failed = false
    stage.replace(doc)
    status(doc ? 'Saved on this browser' : 'Autosaves on this browser')
    if (doc) {
      const ticket = generation
      void library.remember(doc.meta.id).catch((e) => {
        if (ticket === generation && !saving && !failed) status(problem(e), true)
      })
    }
  }

  // Serialize writes so two rapid edits always use the latest committed revision.
  // Capture the stage now, before the next gesture or an exit can change it.
  function save(title?: string, copy = false) {
    if (!live) return writes
    const data = stage.snapshot()
    if (!title && !current && !saving && !data.layers.length && !data.order.length) return writes
    const ticket = generation
    const edit = ++latest
    saving = true
    status('Saving…')
    writes = writes.then(async () => {
      if (ticket !== generation) return
      const base = copy ? undefined : current
      try {
        const meta = describe(data, title || current?.name || defaultName(), base?.id)
        await library.save({ meta, data }, base?.revision)
        if (ticket !== generation) return
        current = meta
        if (edit !== latest) return
        saving = false
        failed = false
        status('Saved on this browser')
        if (!persisted && navigator.storage?.persist) {
          persisted = true
          void navigator.storage.persist().catch(() => {})
        }
      } catch (e) {
        if (ticket !== generation || edit !== latest) return
        saving = false
        failed = true
        status(problem(e), true)
      }
    })
    return writes
  }
  async function run(action: () => Promise<void>) {
    if (locked) return
    locked = true
    panel.setAttribute('aria-busy', 'true')
    try {
      await action()
    } catch (e) {
      summary.textContent =
        e instanceof Conflict
          ? problem(e)
          : 'Could not open this project. Your session is unchanged.'
    } finally {
      locked = false
      panel.removeAttribute('aria-busy')
    }
  }
  function select(doc?: Loaded) {
    if (live) activate(doc)
    else choose(doc)
    panel.close()
    if (live) stage.notify(doc?.takes.length ? 'Restored · Press Space to play' : 'Ready to play')
  }
  function row(meta: Meta) {
    const r = document.createElement('div')
    const open = document.createElement('button')
    const title = document.createElement('strong')
    const detail = document.createElement('small')
    const here = meta.id === (live ? current : selected?.meta)?.id
    title.textContent = meta.name
    detail.textContent = [
      format.format(new Date(meta.updated)),
      meta.count
        ? meta.count +
          (meta.count === 1 ? ' layer' : ' layers') +
          ' · ' +
          meta.seconds.toFixed(1) +
          ' s'
        : 'Instruments only',
    ].join(' · ')
    open.append(title, detail)
    open.className = 'load-project'
    open.onclick = () =>
      void run(async () => {
        if (failed) {
          summary.textContent = 'Save your changes or a copy before opening another project.'
          return
        }
        const doc = await library.load(meta.id)
        select(doc)
      })
    r.append(open)
    if (here) {
      const tag = document.createElement('small')
      tag.textContent = live ? 'Current' : 'Selected'
      r.append(tag)
      open.disabled = true
    } else {
      const remove = document.createElement('button')
      remove.textContent = 'Delete'
      remove.className = 'delete-project'
      remove.setAttribute('aria-label', 'Delete ' + meta.name)
      remove.onclick = () =>
        void run(async () => {
          if (!confirm('Delete “' + meta.name + '” from this browser? This cannot be undone.'))
            return
          await library.remove(meta)
          r.remove()
          if (!list.children.length) list.textContent = 'No saved projects yet.'
        })
      r.append(remove)
    }
    return r
  }
  function show() {
    if (panel.open || locked || button.hidden) return
    if (stage.busy()) {
      stage.notify('Finish or cancel the take before opening Projects.')
      return
    }
    opening++
    list.replaceChildren()
    form.hidden = !live
    summary.textContent = 'Opening projects…'
    panel.showModal()
    if (live) stage.reset()
    void run(async () => {
      await writes
      name.value = current?.name ?? defaultName()
      get('save-copy').hidden = !current
      if (!failed)
        summary.textContent = live
          ? 'Completed takes and instruments autosave here.'
          : 'Select a session, then choose camera or mouse.'
      else summary.textContent = warning.textContent
      try {
        const rows = await library.list()
        list.replaceChildren(...rows.map(row))
        if (!rows.length) list.textContent = 'No saved projects yet.'
      } catch (e) {
        summary.textContent = problem(e)
      }
    })
  }
  button.onclick = show
  form.onsubmit = (e) => {
    e.preventDefault()
    const title = name.value.trim()
    if (!title) {
      name.focus()
      return
    }
    void run(async () => {
      await save(title, e.submitter === get('save-copy'))
      if (failed) return
      panel.close()
      stage.notify('Saved · ' + title)
    })
  }
  get('close-projects').onclick = () => {
    if (!locked) panel.close()
  }
  panel.oncancel = (e) => {
    if (locked) e.preventDefault()
  }
  get('fresh').onclick = () => {
    opening++
    choose()
  }
  // The last session is offered before input starts. Loading data never
  // requests camera permission or resumes audio on its own.
  void (async () => {
    const ticket = opening
    try {
      const meta = await library.last()
      if (!meta || ticket !== opening) return
      const doc = await library.load(meta.id)
      if (ticket === opening) choose(doc)
    } catch (e) {
      if (ticket === opening)
        status(
          e instanceof DOMException
            ? problem(e)
            : 'Last session unavailable. Open Projects or start fresh.',
          true,
        )
    }
  })()
  return {
    show,
    save,
    get visible() {
      return panel.open
    },
    enter() {
      opening++
      live = true
      const doc = selected
      choose()
      activate(doc)
      if (doc?.takes.length) stage.notify('Restored · Press Space to play')
      return !!doc
    },
    leave() {
      if (panel.open) panel.close()
      live = false
      current = undefined
      failed = false
      generation++
      status('Projects')
    },
    async canLeave() {
      await writes
      return !failed || confirm('Your changes could not be saved. Leave and discard them?')
    },
    get unsaved() {
      return live && (failed || saving)
    },
  }
}
