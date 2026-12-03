import { SQL } from 'bun'
import { databaseUrl } from './config'

const url = databaseUrl()

/** Creates the per-network database on first run (testnet and mainnet never share data). */
async function ensureDatabase(): Promise<void> {
  const parsed = new URL(url)
  const dbName = parsed.pathname.slice(1)
  if (!/^[a-z0-9_]+$/i.test(dbName)) throw new Error('Invalid database name')
  const adminUrl = new URL(url)
  adminUrl.pathname = '/postgres'
  const admin = new SQL(adminUrl.toString())
  try {
    const rows = await admin`SELECT 1 FROM pg_database WHERE datname = ${dbName}`
    if (rows.length === 0) await admin.unsafe(`CREATE DATABASE ${dbName}`)
  } catch (error) {
    console.warn('[db] could not check database existence:', (error as Error).message)
  } finally {
    await admin.close()
  }
}

await ensureDatabase()
export const sql = new SQL(url)

export async function migrate(): Promise<void> {
  await sql`CREATE TABLE IF NOT EXISTS auth_nonces (
    nonce text PRIMARY KEY,
    expires_at timestamptz NOT NULL,
    used boolean NOT NULL DEFAULT false
  )`
  await sql`CREATE TABLE IF NOT EXISTS sessions (
    token_hash text PRIMARY KEY,
    address text NOT NULL,
    chain_id integer NOT NULL,
    expires_at timestamptz NOT NULL
  )`
  await sql`CREATE TABLE IF NOT EXISTS questions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id text NOT NULL UNIQUE,
    asker text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    tags text NOT NULL DEFAULT '[]',
    reward_wei numeric(78,0) NOT NULL,
    duration_seconds integer NOT NULL,
    deadline timestamptz,
    status text NOT NULL DEFAULT 'draft',
    escrow text,
    fund_tx text,
    funded_block bigint,
    settle_tx text,
    settle_block bigint,
    accepted_answer_id text,
    paid_to text,
    settled_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`
  await sql`CREATE INDEX IF NOT EXISTS questions_status_idx ON questions (status, created_at DESC)`
  await sql`CREATE TABLE IF NOT EXISTS posts (
    id text PRIMARY KEY,
    question_pk uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    kind text NOT NULL,
    parent_id text,
    author text NOT NULL,
    body text NOT NULL,
    text_hash text,
    signature text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`
  await sql`CREATE INDEX IF NOT EXISTS posts_question_idx ON posts (question_pk, created_at)`
  await sql`CREATE TABLE IF NOT EXISTS pending_txs (
    hash text PRIMARY KEY,
    question_pk uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    kind text NOT NULL,
    sender text NOT NULL,
    status text NOT NULL DEFAULT 'pending',
    error text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`
}
