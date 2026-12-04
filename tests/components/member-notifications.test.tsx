import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemberNotifications } from '@/components/member-notifications'
import { detectInstallContext } from '@/lib/pwa/install-context'
import { deviceStatus, subscribeDevice, unsubscribeDevice } from '@/lib/push/actions'

vi.mock('@/lib/pwa/install-context', () => ({ detectInstallContext: vi.fn() }))
vi.mock('@/lib/push/actions', () => ({ deviceStatus: vi.fn(), subscribeDevice: vi.fn(), unsubscribeDevice: vi.fn() }))

const endpoint = 'https://push.example.invalid/demo'
const subscription = { endpoint, unsubscribe: vi.fn(), toJSON: () => ({ endpoint }) }
const getSubscription = vi.fn()
const subscribe = vi.fn()
const register = vi.fn()
const requestPermission = vi.fn()
const context = { platform: 'desktop' as const, standalone: false, inApp: false }

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(detectInstallContext).mockReturnValue(context)
  vi.stubGlobal('Notification', { permission: 'granted', requestPermission })
  vi.stubGlobal('PushManager', class {})
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: {
    register, ready: Promise.resolve({ pushManager: { subscribe, getSubscription } }),
  } })
  getSubscription.mockResolvedValue(null)
  requestPermission.mockResolvedValue('granted')
  subscribe.mockResolvedValue(subscription)
  subscription.unsubscribe.mockResolvedValue(true)
  vi.mocked(subscribeDevice).mockResolvedValue({ data: true })
  vi.mocked(unsubscribeDevice).mockResolvedValue({ data: true })
})
afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('member notifications', () => {
  it('shows installation steps on iPhone before requesting permission', async () => {
    vi.mocked(detectInstallContext).mockReturnValue({ ...context, platform: 'ios' })
    render(<MemberNotifications publicKey="AQ" dashboard />)
    expect(await screen.findByRole('link', { name: 'View installation steps' })).toHaveAttribute('href', '/app')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(register).not.toHaveBeenCalled()
  })

  it('subscribes on a tap, then removes only this device when switched off', async () => {
    const user = userEvent.setup()
    render(<MemberNotifications publicKey="AQ" />)
    const toggle = await screen.findByRole('switch')
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(requestPermission).not.toHaveBeenCalled()
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    expect(requestPermission).toHaveBeenCalledOnce()
    expect(subscribeDevice).toHaveBeenCalledWith({ endpoint })
    getSubscription.mockResolvedValue(subscription)
    await user.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(unsubscribeDevice).toHaveBeenCalledWith(endpoint)
    expect(subscription.unsubscribe).toHaveBeenCalledOnce()
  })

  it('revokes an earlier account’s browser endpoint before reporting the device is off', async () => {
    getSubscription.mockResolvedValue(subscription)
    vi.mocked(deviceStatus).mockResolvedValue({ data: false })
    render(<MemberNotifications publicKey="AQ" />)
    expect(await screen.findByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(deviceStatus).toHaveBeenCalledWith(endpoint)
    expect(subscription.unsubscribe).toHaveBeenCalledOnce()
    expect(unsubscribeDevice).not.toHaveBeenCalled()
  })

  it('keeps the switch available after a server error and rolls back the new device subscription', async () => {
    vi.mocked(subscribeDevice).mockResolvedValue({ error: 'Could not save this device.' })
    render(<MemberNotifications publicKey="AQ" />)
    await userEvent.click(await screen.findByRole('switch'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not save this device.')
    expect(screen.getByRole('switch')).toHaveAttribute('aria-checked', 'false')
    expect(subscription.unsubscribe).toHaveBeenCalledOnce()
  })
})
