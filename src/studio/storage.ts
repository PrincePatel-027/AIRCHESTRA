import { createStore, get, setMany, getMany, delMany, keys } from 'idb-keyval'
import type { Project } from '../contracts/types'
import { migrate, MigrationError, STORAGE_SCHEMA_VERSION } from './migrate'

export interface Database {
  get(key: string): Promise<unknown>
  keys(): Promise<IDBValidKey[]>
  getMany(keys: string[]): Promise<unknown[]>
  setMany(rows: [string, unknown][]): Promise<void>
  delMany(keys: string[]): Promise<void>
}

function browserDatabase(): Database {
  const store = createStore('airchestra', 'kv')
  return {
    get: (k) => get(k, store),
    keys: () => keys(store),
    getMany: (ks) => getMany(ks, store),
    setMany: (rows) => setMany(rows, store),
    delMany: (ks) => delMany(ks, store),
  }
}
export const metadata = ({ id, name, updatedAt }: Pick<Project, 'id' | 'name' | 'updatedAt'>) => ({
  id,
  name,
  updatedAt,
})
type Meta = ReturnType<typeof metadata>

export function createStorage(
  db = browserDatabase(),
  persist = async () => navigator.storage?.persist?.(),
) {
  let persistence: Promise<boolean | undefined> | undefined
  return {
    async last() {
      const schema = await db.get('schema')
      if (schema !== undefined && schema !== 1 && schema !== STORAGE_SCHEMA_VERSION)
        throw new MigrationError('')
      const id = await db.get('last')
      return typeof id === 'string' ? id : undefined
    },
    async read(id: string) {
      const record = await db.get('p:' + id)
      if (record === undefined) return undefined
      const project = migrate(record, id)
      return { project, upgrade: (record as { v: number }).v !== STORAGE_SCHEMA_VERSION }
    },
    remember(id: string) {
      return db.setMany([['last', id]])
    },
    async save(project: Project) {
      const { id } = project
      await db.setMany([
        ['p:' + id, { v: STORAGE_SCHEMA_VERSION, project }],
        ['m:' + id, metadata(project)],
        ['last', id],
        ['schema', STORAGE_SCHEMA_VERSION],
      ])
      // Best effort only. Permission denial is independent of a successful write.
      persistence ??= Promise.resolve()
        .then(persist)
        .catch(() => undefined)
    },
    get persistence() {
      return persistence
    },
    async list() {
      const names = (await db.keys()).filter(
        (k): k is string => typeof k === 'string' && k.startsWith('m:'),
      )
      const rows = await db.getMany(names)
      return rows
        .filter((row, i): row is Meta => {
          const item = row as Meta | undefined
          return (
            !!item &&
            typeof item.id === 'string' &&
            names[i] === 'm:' + item.id &&
            typeof item.name === 'string' &&
            Number.isFinite(item.updatedAt)
          )
        })
        .map(metadata)
    },
    async remove(id: string) {
      const names = ['p:' + id, 'm:' + id]
      if ((await db.get('last')) === id) names.push('last')
      await db.delMany(names)
    },
  }
}
