'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { detectInstallContext } from '@/lib/pwa/install-context'
import { deviceStatus, subscribeDevice, unsubscribeDevice } from '@/lib/push/actions'

type DeviceState = 'checking' | 'on' | 'off' | 'install' | 'in-app' | 'blocked' | 'unsupported' | 'error'

async function inspectDevice(publicKey: string): Promise<DeviceState> {
  const { platform, standalone, inApp } = detectInstallContext()
  if (inApp) return 'in-app'
  if (platform === 'ios' && !standalone) return 'install'
  if (!('serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window)) {
    return 'unsupported'
  }
  if (Notification.permission === 'denied') return 'blocked'
  await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  const registration = await navigator.serviceWorker.ready
  const sub = await registration.pushManager.getSubscription()
  if (!sub) return 'off'
  const status = await deviceStatus(sub.endpoint)
  if ('error' in status) throw new Error(status.error)
  if (status.data && hasCurrentKey(sub, publicKey) && Notification.permission === 'granted') return 'on'
  // A shared browser may still receive pushes for a previous account. Revoke
  // the local endpoint before reporting Off for the signed-in member.
  if (status.data) {
    const removed = await unsubscribeDevice(sub.endpoint)
    if ('error' in removed) throw new Error(removed.error)
  }
  if (!(await sub.unsubscribe()) && (await registration.pushManager.getSubscription())?.endpoint === sub.endpoint) {
    throw new Error('Could not disconnect this browser subscription.')
  }
  return 'off'
}

function applicationServerKey(publicKey: string) {
  return Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

function hasCurrentKey(subscription: PushSubscription, publicKey: string) {
  const existing = subscription.options?.applicationServerKey
  if (!existing) return true
  const key = new Uint8Array(existing)
  const expected = applicationServerKey(publicKey)
  return key.length === expected.length && key.every((byte, i) => byte === expected[i])
}

const instructions: Partial<Record<DeviceState, string>> = {
  checking: 'Checking this device…',
  install: 'In Safari, tap Share, then Add to Home Screen. Open Fescue from its new icon to turn on notifications.',
  'in-app': 'Open this page in Safari or Chrome first, then follow the installation steps.',
  blocked: 'Allow notifications for Fescue in your device or browser settings, then check again.',
  unsupported: 'This browser does not support push notifications. On iPhone, use the Home Screen app on iOS 16.4 or later.',
  error: 'Could not check this device. Check your connection and try again.',
}

export function MemberNotifications({ publicKey, dashboard = false }: { publicKey: string; dashboard?: boolean }) {
  const [state, setState] = useState<DeviceState>('checking')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [enabledHere, setEnabledHere] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const updating = useRef(false)

  useEffect(() => {
    let active = true
    inspectDevice(publicKey)
      .then(next => { if (active) setState(next) })
      .catch(() => { if (active) setState('error') })
    return () => { active = false }
  }, [attempt, publicKey])

  async function toggleDevice() {
    if (updating.current) return
    updating.current = true
    setBusy(true)
    setError('')
    try {
      if (state === 'off') {
        // Request permission before any await so the iPhone sees the original tap.
        const permission = await Notification.requestPermission()
        if (permission === 'denied') {
          setState('blocked')
          return
        }
        if (permission !== 'granted') {
          setError('Notifications are still off. You can enable them here at any time.')
          return
        }
        const registration = await navigator.serviceWorker.ready
        const previous = await registration.pushManager.getSubscription()
        // An existing endpoint can belong to another sign-in on a shared device.
        // Replace it only on an explicit opt-in, after verifying our server state.
        if (previous) {
          const status = await deviceStatus(previous.endpoint)
          if ('error' in status) throw new Error(status.error)
          if (status.data && hasCurrentKey(previous, publicKey)) {
            setEnabledHere(true)
            setState('on')
            return
          }
          if (status.data) {
            const removed = await unsubscribeDevice(previous.endpoint)
            if ('error' in removed) throw new Error(removed.error)
          }
          if (!(await previous.unsubscribe())) throw new Error('Please reload Fescue and try again.')
        }
        const sub = await registration.pushManager.subscribe({
          userVisibleOnly: true, applicationServerKey: applicationServerKey(publicKey),
        })
        const result = await subscribeDevice(sub.toJSON())
        if ('error' in result) {
          await sub.unsubscribe()
          throw new Error(result.error)
        }
        setEnabledHere(true)
        setState('on')
      } else if (state === 'on') {
        const registration = await navigator.serviceWorker.ready
        const sub = await registration.pushManager.getSubscription()
        if (sub) {
          const result = await unsubscribeDevice(sub.endpoint)
          if ('error' in result) throw new Error(result.error)
          setState('off')
          // The server has removed this device even if the browser already expired it.
          await sub.unsubscribe().catch(() => false)
        }
        setState('off')
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not update notifications. Please try again.')
    } finally {
      setBusy(false)
      updating.current = false
    }
  }

  if (dashboard && state === 'on' && enabledHere) return (
    <p role="status" className="mb-8 text-sm text-navy">
      Notifications are on for this device. <Link className="underline" href="/account#notifications">Manage notifications</Link>
    </p>
  )
  if (dashboard && (state === 'on' || state === 'checking' || state === 'unsupported')) return null
  const canToggle = state === 'off' || state === 'on'
  return (
    <section id="notifications" aria-labelledby="notifications-title" className={`bg-white border border-cream-mid px-6 py-5 scroll-mt-6 ${dashboard ? 'mb-8' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex-1 min-w-[12rem]">
          <h2 id="notifications-title" className="font-serif text-xl text-navy">
            {dashboard ? 'Turn on notifications' : 'Club notifications'}
          </h2>
          <p className="mt-1 font-sans text-sm leading-relaxed text-navy/70">
            {instructions[state] ?? 'Get event announcements and schedule changes on this device.'}
          </p>
        </div>
        {canToggle && (
          <button type="button" role={dashboard ? undefined : 'switch'}
            aria-checked={dashboard ? undefined : state === 'on'}
            aria-label={dashboard ? undefined : 'Club notifications on this device'}
            disabled={busy} onClick={toggleDevice}
            className={dashboard
              ? 'bg-navy px-4 py-3 font-mono text-xs text-cream disabled:opacity-50'
              : 'inline-flex min-h-11 items-center gap-2 font-mono text-xs text-navy disabled:opacity-50'}>
            {!dashboard && <span aria-hidden="true"
              className={`inline-flex w-9 rounded-full border border-current p-1 ${state === 'on' ? 'justify-end bg-navy text-cream' : 'justify-start'}`}>
              <span className="size-3 rounded-full bg-current" />
            </span>}
            {busy ? 'Updating…' : dashboard ? 'Turn on notifications' : state === 'on' ? 'On' : 'Off'}
          </button>
        )}
      </div>
      {(state === 'install' || state === 'in-app') && (
        <Link className="mt-3 inline-block text-sm underline text-navy" href="/app">View installation steps</Link>
      )}
      {(state === 'blocked' || state === 'error') && (
        <button type="button" className="mt-3 text-sm underline text-navy" onClick={() => {
          setState('checking')
          setError('')
          setAttempt(n => n + 1)
        }}>Check again</button>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-navy">{error}</p>}
    </section>
  )
}
