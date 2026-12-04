import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createECDH, randomBytes } from 'node:crypto'
import { getPushPublicKey } from '@/lib/push/config'
import { deliverWebPush } from '@/lib/push/web'
import { deviceStatus, previewPush, recentPushActivity, sendPush, subscribeDevice, unsubscribeDevice } from '@/lib/push/actions'
import { createAdminClient } from '@/lib/supabase/admin'
import { createClient } from '@/lib/supabase/server'
import webpush from 'web-push'

vi.mock('server-only', () => ({}))
vi.mock('web-push', () => ({ default: { sendNotification: vi.fn() } }))
vi.mock('next/headers', () => ({ headers: async () => new Headers({ 'user-agent': 'Demo browser' }) }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const key = createECDH('prime256v1')
key.generateKeys()
const publicKey = key.getPublicKey().toString('base64url')
const sub = {
  endpoint: 'https://web.push.apple.com/example',
  keys: { p256dh: publicKey, auth: randomBytes(16).toString('base64url') },
}
const target = { id: 'device-1', member_id: 'member-1', platform: 'web' as const, ...sub,
  p256dh: sub.keys.p256dh, auth: sub.keys.auth }
const msg = { title: 'Club update', body: 'Tonight at six.', url: '/events/synthetic' }

function query(result: object) {
  return Object.assign(Promise.resolve(result), Object.fromEntries(
    ['select', 'eq', 'gt', 'gte', 'lte', 'order', 'limit', 'range', 'upsert', 'delete', 'insert', 'update', 'in', 'single', 'maybeSingle']
      .map(method => [method, vi.fn().mockReturnThis()]),
  ))
}
function memberSession(isActive = true, isAdmin = false) {
  const members = query({ data: { is_active: isActive, is_admin: isAdmin, full_name: 'Demo Admin' } })
  const subscriptions = query({ data: { id: target.id }, error: null })
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: 'member-1' } } }) },
    from: vi.fn((table: string) => table === 'members' ? members : subscriptions),
  }
  vi.mocked(createClient).mockResolvedValue(client as unknown as Awaited<ReturnType<typeof createClient>>)
  return { client, subscriptions }
}
function serviceQueries(...steps: [string, ReturnType<typeof query>][]) {
  const db = { from: vi.fn((name: string) => {
    const next = steps.shift()
    expect(next?.[0]).toBe(name)
    return next?.[1]
  }) }
  vi.mocked(createAdminClient).mockReturnValue(db as unknown as ReturnType<typeof createAdminClient>)
  return db
}
beforeEach(() => {
  vi.resetAllMocks()
  vi.unstubAllEnvs()
  vi.stubEnv('VAPID_PUBLIC_KEY', publicKey)
  vi.stubEnv('VAPID_PRIVATE_KEY', key.getPrivateKey().toString('base64url'))
  vi.stubEnv('VAPID_SUBJECT', 'mailto:demo@example.test')
})

describe('member device registration', () => {
  it('hides push and returns before accessing the database without a matching key pair', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    expect(getPushPublicKey()).toBeNull()
    expect((await subscribeDevice(sub)).error).toBeTruthy()
    expect(createClient).not.toHaveBeenCalled()
  })
  it('registers the signed-in member and request user agent using the RLS client', async () => {
    const { subscriptions } = memberSession()
    expect(await subscribeDevice({ ...sub, member_id: 'other' })).toEqual({ data: true })
    expect(subscriptions.upsert).toHaveBeenCalledWith(expect.objectContaining({
      member_id: 'member-1', platform: 'web', endpoint: sub.endpoint, user_agent: 'Demo browser',
    }), { onConflict: 'endpoint' })
    expect(createAdminClient).not.toHaveBeenCalled()
  })
  it('rejects unknown providers and inactive members', async () => {
    const { subscriptions } = memberSession(false)
    expect((await subscribeDevice(sub)).error).toBeTruthy()
    expect((await subscribeDevice({ ...sub, endpoint: 'https://example.test/push' })).error).toBeTruthy()
    expect(subscriptions.upsert).not.toHaveBeenCalled()
  })
  it('scopes status and removal to the requesting member and endpoint', async () => {
    const { subscriptions } = memberSession()
    expect(await deviceStatus(sub.endpoint)).toEqual({ data: true })
    expect(await unsubscribeDevice(sub.endpoint)).toEqual({ data: true })
    expect(subscriptions.eq).toHaveBeenCalledWith('member_id', 'member-1')
    expect(subscriptions.eq).toHaveBeenCalledWith('endpoint', sub.endpoint)
    expect(subscriptions.delete).toHaveBeenCalledOnce()
  })
})

describe('push delivery', () => {
  it.each([[404, 'expired'], [410, 'expired'], [429, 'failed'], [500, 'failed']])(
    'classifies provider status %i as %s', async (statusCode, result) => {
      vi.mocked(webpush.sendNotification).mockRejectedValue({ statusCode })
      expect(await deliverWebPush(target, msg)).toBe(result)
    },
  )
  it('sends the validated event URL and never contacts unrecognized stored endpoints', async () => {
    vi.mocked(webpush.sendNotification).mockResolvedValue({} as Awaited<ReturnType<typeof webpush.sendNotification>>)
    expect(await deliverWebPush(target, msg)).toBe('delivered')
    expect(webpush.sendNotification).toHaveBeenCalledWith(sub, JSON.stringify(msg), expect.any(Object))
    expect(await deliverWebPush({ ...target, endpoint: 'https://example.test/push' }, msg)).toBe('failed')
    expect(webpush.sendNotification).toHaveBeenCalledOnce()
  })
  it('requires an active administrator before opening a service-role connection', async () => {
    memberSession(true, false)
    expect((await previewPush(msg)).error).toBeTruthy()
    expect((await sendPush({ ...msg, requestId: crypto.randomUUID(), members: 1, devices: 1 })).error).toBeTruthy()
    expect(createAdminClient).not.toHaveBeenCalled()
  })
  it('rejects external and protocol-relative announcement links', async () => {
    memberSession(true, true)
    for (const url of ['https://example.test/test', '//example.test', '/\\example.test', 'https://club.test//example.test']) {
      vi.stubEnv('NEXT_PUBLIC_APP_URL', 'https://club.test')
      expect((await previewPush({ ...msg, url })).error).toBeTruthy()
    }
  })
  it('paginates active web devices and counts distinct members in the preview', async () => {
    memberSession(true, true)
    const first = query({ data: Array.from({ length: 300 }, (_, i) => ({ id: String(i), member_id: 'a' })) })
    const second = query({ data: [{ id: 'last', member_id: 'b' }] })
    serviceQueries(['push_subscriptions', first], ['push_subscriptions', second])
    expect((await previewPush(msg)).data).toMatchObject({ members: 2, devices: 301 })
    expect(first.in).toHaveBeenCalledWith('platform', ['web'])
    expect(first.eq).toHaveBeenCalledWith('members.is_active', true)
    expect(second.gt).toHaveBeenCalledWith('id', '299')
  })
  it('reconfirms changed audience size before claiming or delivering', async () => {
    memberSession(true, true)
    serviceQueries(['push_sends', query({ data: null })], ['push_subscriptions', query({ data: [target] })])
    expect((await sendPush({ ...msg, members: 2, devices: 2, requestId: crypto.randomUUID() })).error)
      .toMatch(/audience changed/)
    expect(webpush.sendNotification).not.toHaveBeenCalled()
  })
  it('logs recipients and outcomes, skips revoked devices and prunes only expired subscriptions', async () => {
    memberSession(true, true)
    const requestId = crypto.randomUUID()
    const expired = { ...target, id: 'expired', endpoint: 'https://fcm.googleapis.com/expired' }
    const transient = { ...target, id: 'transient', endpoint: 'https://fcm.googleapis.com/transient' }
    const revoked = { ...target, id: 'revoked', member_id: 'member-2' }
    const claim = query({ error: null })
    const progress = query({ error: null })
    const prune = query({ error: null })
    serviceQueries(
      ['push_sends', query({ data: null })],
      ['push_subscriptions', query({ data: [target, expired, transient, revoked] })],
      ['push_sends', claim],
      ['push_subscriptions', query({ data: [target, expired, transient] })],
      ['push_sends', progress], ['push_subscriptions', prune],
    )
    vi.mocked(webpush.sendNotification)
      .mockResolvedValueOnce({} as Awaited<ReturnType<typeof webpush.sendNotification>>)
      .mockRejectedValueOnce({ statusCode: 410 }).mockRejectedValueOnce({ statusCode: 500 })
    expect(await sendPush({ ...msg, members: 2, devices: 4, requestId })).toEqual({
      data: { members: 2, devices: 4, delivered: 1, failed: 3 },
    })
    expect(claim.insert).toHaveBeenCalledWith({
      ...msg, id: requestId, sender_id: 'member-1', sender_name: 'Demo Admin',
      members: 2, devices: 4, recipient_ids: ['member-1', 'member-2'],
    })
    expect(progress.update).toHaveBeenCalledWith({ delivered: 1, failed: 3, status: 'complete' })
    expect(prune.eq).toHaveBeenCalledWith('id', 'expired')
    expect(webpush.sendNotification).toHaveBeenCalledTimes(3)
  })
  it('returns the result on a completed retry and refuses an in-flight duplicate', async () => {
    memberSession(true, true)
    const preview = { ...msg, members: 1, devices: 1, requestId: crypto.randomUUID() }
    const prior = { ...msg, sender_id: 'member-1', members: 1, devices: 1, delivered: 1, failed: 0 }
    serviceQueries(['push_sends', query({ data: { ...prior, status: 'complete' } })])
    expect(await sendPush(preview)).toEqual({ data: { members: 1, devices: 1, delivered: 1, failed: 0 } })
    serviceQueries(['push_sends', query({ data: null })], ['push_subscriptions', query({ data: [target] })],
      ['push_sends', query({ error: { code: '23505' } })],
      ['push_sends', query({ data: { ...prior, status: 'sending' } })])
    expect((await sendPush(preview)).error).toMatch(/already started/)
    expect(webpush.sendNotification).not.toHaveBeenCalled()
  })
  it('limits the activity window to seven days and distinguishes sends from accepted devices', async () => {
    memberSession(true, true)
    const log = query({ data: [{ ...msg, sender_name: 'Test admin', delivered: 2, failed: 1 }] })
    serviceQueries(['push_sends', log])
    const activity = await recentPushActivity()
    expect(activity.data).toMatchObject({ sends: 1, delivered: 2, failed: 1, recent: [{ actor: 'Test admin' }] })
    expect(Date.parse(log.lte.mock.calls[0][1]) - Date.parse(log.gte.mock.calls[0][1])).toBe(7 * 86400000)
  })
})
