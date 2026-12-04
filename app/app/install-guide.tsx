'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { detectInstallContext } from '@/lib/pwa/install-context'
import styles from './install.module.css'

interface InstallPrompt extends Event {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const subscribe = () => () => {}
const onClient = () => true
const onServer = () => false

export function InstallGuide({ pushEnabled }: { pushEnabled: boolean }) {
  const hydrated = useSyncExternalStore(subscribe, onClient, onServer)
  const context = hydrated ? detectInstallContext() : undefined
  const [prompt, setPrompt] = useState<InstallPrompt>()
  const destination = pushEnabled ? '/account?section=notifications#notifications' : '/dashboard'

  useEffect(() => {
    const info = detectInstallContext()
    if (info.standalone) {
      window.location.replace(destination)
      return
    }
    const onPrompt = (event: Event) => {
      event.preventDefault()
      setPrompt(event as InstallPrompt)
    }
    const onInstalled = () => setPrompt(undefined)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* Manual steps remain available. */ })
    }
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [destination])

  async function install() {
    if (!prompt) return
    setPrompt(undefined)
    await prompt.prompt()
  }

  return (
    <section className={styles.guide} aria-live="polite">
      {context?.inApp ? <>
        <h2>Open in {context.platform === 'ios' ? 'Safari' : 'Chrome'} first</h2>
        <p>Open the browser menu and choose <strong>Open in browser</strong>. If that option is missing, copy this page’s address and paste it into your browser.</p>
      </> : <>
        <h2>{context?.platform === 'ios' ? 'Install on iPhone or iPad' : context?.platform === 'android' ? 'Install on Android' : context ? 'Install on your computer' : 'Add Fescue to your device'}</h2>
        {context?.platform === 'ios' ? <ol>
          <li>In Safari, tap <strong>Share</strong>. You may find it under the ••• menu.</li>
          <li>Choose <strong>Add to Home Screen</strong>. If offered, leave <strong>Open as Web App</strong> on, then tap <strong>Add</strong>.</li>
          <li>Open the Fescue icon and sign in.{pushEnabled && ' On iOS 16.4 or later, tap Turn on notifications to get club updates.'}</li>
        </ol> : context?.platform === 'android' ? <ol>
          <li>Open the Chrome menu and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
          <li>Confirm installation. Open Fescue from your home screen and sign in.</li>
        </ol> : context ? <p>In Chrome or Edge, open the address bar’s install icon or the browser menu and choose the app installation option. In Safari on Mac, choose <strong>File → Add to Dock</strong>.</p> : <p>Open this page in Safari on iPhone or Chrome on Android to install the club app.</p>}
        {prompt && <button className={styles.button} onClick={install}>Install Fescue</button>}
      </>}
      <a className={styles.link} href={destination}>Continue to member sign-in →</a>
      <p className={styles.installed}>Already installed? Open the Fescue icon on your home screen or in your apps.</p>
    </section>
  )
}
