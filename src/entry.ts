// Keep the benchmark's startup and permission protocol independent of Studio.
const root = document.getElementById('app')!
if (new URLSearchParams(location.search).has('bench')) {
  void import('./main')
} else {
  void import('./performance').catch((error) => {
    console.error('Studio failed to load', error)
    root.setAttribute('role', 'alert')
    root.textContent = 'Studio could not start. Reload this tab to try again.'
  })
}
