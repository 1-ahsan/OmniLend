import { mock } from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { once } from 'node:events'

mock.module('expo-secure-store', { namedExports: { setItemAsync: async () => {}, deleteItemAsync: async () => {} } })
const { saveSession } = await import('../src/modules/auth/session.js')

export async function startPortalApi(t) {
  const api = resolve(process.env.OMNILEND_BACKEND ?? resolve(homedir(), 'development/FYP/OmniLend'), 'services/api')
  const backend = path => import(resolve(api, path))
  const dir = mkdtempSync(resolve(tmpdir(), 'omnilend-portal-'))
  const cluster = resolve(dir, 'pg')
  let server, pool, started
  t.after(async () => {
    try {
      if (server) await new Promise(done => server.close(done))
      await pool?.end()
    } finally {
      if (started) execFileSync('pg_ctl', ['-D', cluster, '-m', 'fast', '-w', 'stop'])
      rmSync(dir, { recursive: true, force: true })
    }
  })
  execFileSync('initdb', ['-D', cluster, '-U', 'postgres', '-A', 'trust', '--no-locale', '-E', 'UTF8'])
  execFileSync('pg_ctl', ['-D', cluster, '-l', dir + '/log', '-o', "-k '" + dir + "' -c listen_addresses=''", '-w', 'start'])
  started = true
  process.env.DATABASE_URL = 'postgresql://postgres@localhost/postgres?host=' + encodeURIComponent(dir)
  process.env.JWT_SECRET = randomUUID()
  const { runner } = await import(createRequire(resolve(api, 'package.json')).resolve('node-pg-migrate'))
  const migrate = ignorePattern => runner({ databaseUrl: process.env.DATABASE_URL, dir: resolve(api, '../database/migrations'),
    direction: 'up', migrationsTable: 'test_migrations', ignorePattern, log: () => {} })
  await migrate('(016|025|026|027|028|029|030)_.*')
  pool = (await backend('src/config/database.js')).pool
  assert.equal((await pool.query('SHOW unix_socket_directories')).rows[0].unix_socket_directories, dir)
  const tenant = randomUUID(), first = randomUUID(), second = randomUUID(), legacy = randomUUID()
  const user = { id: randomUUID(), accountType: 'tenant_owner', tenantId: tenant }
  await pool.query("INSERT INTO tenants(id,business_name,owner_name) VALUES ($1,'Portal','Owner')", [tenant])
  await pool.query("INSERT INTO branches(id,tenant_id,branch_name,code) VALUES ($1,$3,'First','A'),($2,$3,'Second','B')",
    [first, second, tenant])
  await pool.query("INSERT INTO employees(id,tenant_id,branch_id,name,role,salary) VALUES ($1,$2,$3,'Legacy','agent',30)",
    [legacy, tenant, first])
  await pool.query(`INSERT INTO users(id,tenant_id,email,password_hash,account_type,role_id)
    SELECT $1,$2,'owner@example.test','unused','tenant_owner',id FROM roles WHERE name='OWNER'`, [user.id, tenant])
  await migrate('016_.*')
  const { TokenService } = await backend('src/security/authentication/infrastructure/security/TokenService.js')
  const { default: app } = await backend('src/app.js')
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  process.env.EXPO_PUBLIC_API_URL = 'http://127.0.0.1:' + server.address().port + '/api'
  const accessToken = new TokenService().generateAccessToken({ ...user, token_version: 0, purpose: 'access' })
  await saveSession({ user, accessToken, expiresAt: Date.now() + 600000 })
  return { pool, backend, user, tenant, first, second, legacy }
}
