// Run a fixed, local snapshot of the lab without the development reload client.
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { build, preview } from 'vite'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const strings = process.argv.includes('--strings')
const file = strings ? 'strings/index.html' : 'index.html'
const entry = fileURLToPath(new URL('./' + file, import.meta.url))
execFileSync(process.execPath, ['scripts/copy-assets.mjs'], { cwd: root, stdio: 'inherit' })

const config = {
  root,
  configFile: false,
  build: {
    outDir: 'node_modules/.airchestra-lab',
    emptyOutDir: true,
    rolldownOptions: {
      input: strings
        ? [
            entry,
            fileURLToPath(new URL('./index.html', import.meta.url)),
            fileURLToPath(new URL('../../../index.html', import.meta.url)),
          ]
        : entry,
    },
  },
}
await build(config)
const page =
  '/src/vision/lab/' +
  file +
  (strings
    ? ''
    : process.argv.includes('--band')
      ? '?band=1&cpu=1'
      : process.argv.includes('--hover')
        ? '?hover=1&cpu=1' + (process.argv.includes('--record') ? '&record=keys' : '')
        : process.argv.includes('--piano')
          ? '?piano=1&cpu=1'
          : process.argv.includes('--compat')
            ? '?compat=1'
            : process.argv.includes('--cpu')
              ? '?cpu=1'
              : '')
const server = await preview({
  ...config,
  preview: {
    host: '127.0.0.1',
    port: 5197,
    strictPort: true,
    open: process.argv.includes('--no-open') ? false : page,
  },
})
server.printUrls()
console.log('Instrument lab ready at http://127.0.0.1:5197' + page)
