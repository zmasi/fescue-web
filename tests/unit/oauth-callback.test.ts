import { beforeEach, describe, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { GET } from '@/app/auth/callback/route'

const mocks = vi.hoisted(() => ({
  exchange: vi.fn(), signOut: vi.fn(), lookup: vi.fn(), eq: vi.fn(), remove: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession: mocks.exchange, signOut: mocks.signOut } }),
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: () => ({ select: () => ({ eq: mocks.eq }) }),
    auth: { admin: { deleteUser: mocks.remove } },
  }),
}))

describe('installed-app Google callback', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.eq.mockReturnValue({ maybeSingle: mocks.lookup })
    mocks.exchange.mockResolvedValue({ data: { user: { id: 'demo-id', created_at: new Date().toISOString(),
      app_metadata: { provider: 'google', providers: ['google'] } } }, error: null })
  })
  const request = () => new NextRequest('https://demo.invalid/auth/callback?code=test&next=%2Fevents%2F1')
  it.each([
    ['new Google identity', 5_000, ['google'], true],
    ['older identity', 180_000, ['google'], false],
    ['linked account', 5_000, ['email', 'google'], false],
    ['future timestamp', -60_000, ['google'], false],
  ])('restricts orphan cleanup for %s', async (_, age, providers, remove) => {
    mocks.exchange.mockResolvedValue({ data: { user: { id: 'demo-id',
      created_at: new Date(Date.now() - Number(age)).toISOString(),
      app_metadata: { provider: 'google', providers } } }, error: null })
    mocks.lookup.mockResolvedValue({ data: null, error: null })
    await GET(request())
    if (remove) expect(mocks.remove).toHaveBeenCalledWith('demo-id')
    else expect(mocks.remove).not.toHaveBeenCalled()
  })
  it('uses the Auth UUID on repeat OAuth even without a provider email', async () => {
    mocks.lookup.mockResolvedValue({ data: { id: 'demo-id', is_active: true }, error: null })
    const response = await GET(request())
    expect(mocks.eq).toHaveBeenCalledWith('id', 'demo-id')
    expect(new URL(response.headers.get('location')!).pathname).toBe('/events/1')
    expect(mocks.remove).not.toHaveBeenCalled()
  })
  it.each([
    ['a membership database error', { data: null, error: { message: 'temporary outage' } }, 'membership_unavailable'],
    ['an inactive account', { data: { id: 'demo-id', is_active: false }, error: null }, 'not_a_member'],
  ])('preserves the account on %s', async (_, result, expected) => {
    mocks.lookup.mockResolvedValue(result)
    const response = await GET(request())
    expect(new URL(response.headers.get('location')!).searchParams.get('error')).toBe(expected)
    expect(mocks.signOut).toHaveBeenCalledWith({ scope: 'local' })
    expect(mocks.remove).not.toHaveBeenCalled()
  })
})
