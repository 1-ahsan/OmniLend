import {readFileSync, writeFileSync, existsSync} from 'node:fs'
import {randomBytes} from 'node:crypto'
if (process.env.DATABASE_URL !== "postgresql://demo:local_demo_only@db:5432/omnilend_demo")
  throw new Error("Demo containers require the isolated Compose database")
const path = '/keys/demo.json'
if (process.argv[2] === 'initialize') {
  if (!existsSync(path)) {
    const key = () => randomBytes(32).toString('base64')
    writeFileSync(path, JSON.stringify({JWT_SECRET:key(), PERSON_ENCRYPTION_VERSION:'1',
      PERSON_LOOKUP_KEY_V1:key(), PERSON_ENCRYPTION_KEY_V1:key()}), {flag:'wx', mode:0o600})
  }
  const {runner} = await import('node-pg-migrate')
  await runner({databaseUrl:process.env.DATABASE_URL, dir:'migrations', direction:'up', migrationsTable:'pgmigrations'})
} else {
  Object.assign(process.env, JSON.parse(readFileSync(path)))
  if (process.argv[2] === 'seed') await import('./seed.mjs')
  else await import('../src/server.js')
}
