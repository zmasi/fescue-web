/**
 * Seed only a freshly migrated, dedicated member-app demo. Run with Node 22:
 *   node bin/seed-member-app-demo.mjs
 * Supply DEMO_SUPABASE_URL, DEMO_SERVICE_ROLE_KEY, DEMO_ADMIN_PASSWORD and
 * DEMO_MEMBER_PASSWORD in the process environment. For a hosted demo, also set
 * DEMO_PROJECT_REF to the new project's exact Supabase reference. Use distinct
 * demo passwords of at least 16 characters; reruns preserve existing passwords.
 */
import { createClient } from '@supabase/supabase-js'

const marker = 'fescue-member-app-demo-v1'
const fixtures = [
  { email: 'admin@example.invalid', name: 'Demo Club Admin', role: 'admin' },
  { email: 'member@example.invalid', name: 'Demo Club Member', role: 'member' },
]
const events = [
  { id: '213b1797-aadd-4ef1-abb9-1a7a68e8ff01', title: 'Demo putting social', days: 7 },
  { id: '213b1797-aadd-4ef1-abb9-1a7a68e8ff02', title: 'Demo evening scramble', days: 14 },
]

function checked(result) {
  if (result.error) throw new Error(`Demo database request failed (${result.error.code ?? result.error.status ?? 'unknown'}).`)
  return result.data
}

async function seed() {
  const target = new URL(process.env.DEMO_SUPABASE_URL || 'about:blank')
  const local = ['127.0.0.1', '[::1]', 'localhost'].includes(target.hostname)
  const ref = process.env.DEMO_PROJECT_REF || ''
  const hosted = /^[a-z0-9]{20}$/.test(ref) && target.origin === `https://${ref}.supabase.co`
  if ((!local && !hosted) || !['http:', 'https:'].includes(target.protocol) ||
      target.pathname !== '/' || target.search || target.hash || target.username || target.password) {
    throw new Error('Use a loopback API URL or the exact HTTPS URL and project ref of the fresh Supabase demo.')
  }
  const key = process.env.DEMO_SERVICE_ROLE_KEY
  const passwords = { admin: process.env.DEMO_ADMIN_PASSWORD, member: process.env.DEMO_MEMBER_PASSWORD }
  if (!key || Object.values(passwords).some(value => !value || value.length < 16) ||
      passwords.admin === passwords.member) {
    throw new Error('Provide the demo service role key and two distinct demo passwords of at least 16 characters.')
  }

  const client = createClient(target.origin, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const { users } = checked(await client.auth.admin.listUsers({ perPage: fixtures.length + 1 }))
  // Refuse to write to a populated project, even if its URL was entered deliberately.
  if (users.length > fixtures.length || users.some(user =>
    user.app_metadata?.demo_seed !== marker || !fixtures.some(item => item.email === user.email))) {
    throw new Error('This project already contains an unrelated Auth user. Use a fresh demo project.')
  }
  const existingEvents = checked(await client.from('events').select('id,created_by').limit(events.length + 1))
  const existingAdmin = users.find(user => user.email === fixtures[0].email)
  if (existingEvents.some(row => !events.some(event => event.id === row.id) ||
      !existingAdmin || row.created_by !== existingAdmin.id)) {
    throw new Error('This project already contains unrelated events. Use a fresh demo project.')
  }

  let adminId
  for (const fixture of fixtures) {
    let user = users.find(candidate => candidate.email === fixture.email)
    if (!user) {
      const result = checked(await client.auth.admin.createUser({
        email: fixture.email, email_confirm: true, password: passwords[fixture.role],
        app_metadata: { demo_seed: marker },
      }))
      user = result.user
    }
    checked(await client.from('members').upsert({
      id: user.id, email: fixture.email, full_name: fixture.name,
      is_admin: fixture.role === 'admin', is_active: true,
    }, { onConflict: 'id' }))
    if (fixture.role === 'admin') adminId = user.id
  }
  for (const event of events) {
    if (existingEvents.some(row => row.id === event.id)) continue
    const start = new Date()
    start.setUTCDate(start.getUTCDate() + event.days)
    start.setUTCHours(20, 0, 0, 0)
    checked(await client.from('events').insert({
      id: event.id, title: event.title, description: 'Synthetic event for member notification testing.',
      location: 'Demo clubhouse', starts_at: start.toISOString(),
      ends_at: new Date(start.getTime() + 3600000).toISOString(), created_by: adminId,
    }))
  }
  console.log('Demo is ready with admin@example.invalid, member@example.invalid and two synthetic events.')
}

seed().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
