import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { memberDestination } from '@/lib/pwa/member-destination'
import manifest from '@/app/manifest'

describe('member app navigation', () => {
  it('retains event, notification and existing password recovery destinations', () => {
    for (const target of ['/events/demo', '/account/reset-password', '/calendar?month=8']) {
      expect(memberDestination(target)).toBe(target)
    }
    expect(memberDestination('/account?section=notifications')).toBe('/account#notifications')
  })

  it('defaults to the dashboard outside the member area', () => {
    for (const target of [undefined, {}, 'https://example.com', '//example.com', '/\\example.com', '/events/../api/action']) {
      expect(memberDestination(target)).toBe('/dashboard')
    }
  })

  it('provides a stable standalone identity and icons on disk', () => {
    const app = manifest()
    expect(app).toMatchObject({ start_url: '/dashboard', display: 'standalone', name: 'Fescue Golf Club' })
    for (const icon of app.icons ?? []) {
      const png = readFileSync('public' + icon.src)
      expect(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20)).toBe(icon.sizes)
    }
  })
})

function worker() {
  type WorkerEvent = { data?: unknown; notification?: unknown; waitUntil: (p: Promise<unknown>) => void }
  const handlers = new Map<string, (e: WorkerEvent) => void>()
  const showNotification = vi.fn().mockResolvedValue(undefined)
  const openWindow = vi.fn().mockResolvedValue(undefined)
  const matchAll = vi.fn().mockResolvedValue([])
  const self = { location: { origin: 'https://club.example' },
    addEventListener: (name: string, fn: (e: WorkerEvent) => void) => handlers.set(name, fn),
    registration: { showNotification }, clients: { openWindow, matchAll } }
  runInNewContext(readFileSync('public/sw.js', 'utf8'), { self, URL })
  async function fire(name: string, fields: Partial<WorkerEvent>) {
    let pending: Promise<unknown> | undefined
    handlers.get(name)!({ ...fields, waitUntil: (p) => { pending = p } })
    await pending
  }
  return { fire, showNotification, openWindow, matchAll }
}

describe('push service worker', () => {
  it('displays the event and opens its same-origin detail when tapped', async () => {
    const sw = worker()
    await sw.fire('push', { data: { json: () => ({ title: 'Club night', body: 'Starts at 6.', url: '/events/123' }) } })
    const [title, options] = sw.showNotification.mock.calls[0]
    expect(title).toBe('Club night')
    expect(options.body).toBe('Starts at 6.')
    const close = vi.fn()
    await sw.fire('notificationclick', { notification: { close, data: options.data } })
    expect(close).toHaveBeenCalledOnce()
    expect(sw.openWindow).toHaveBeenCalledWith('https://club.example/events/123')
  })

  it('focuses an existing event window and ignores foreign origins', async () => {
    const sw = worker()
    const focus = vi.fn()
    sw.matchAll.mockResolvedValue([{ url: 'https://club.example/events/123', focus }])
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: '/events/123' } } })
    expect(focus).toHaveBeenCalledOnce()
    expect(sw.openWindow).not.toHaveBeenCalled()
    await sw.fire('notificationclick', { notification: { close: vi.fn(), data: { url: 'https://elsewhere.example' } } })
    expect(sw.openWindow).toHaveBeenCalledWith('https://club.example/dashboard')
  })
})
