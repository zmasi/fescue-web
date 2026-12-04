import Image from 'next/image'
import type { Metadata } from 'next'
import { InstallGuide } from './install-guide'
import { getPushPublicKey } from '@/lib/push/config'
import styles from './install.module.css'

export const metadata: Metadata = { title: 'Install Fescue Golf Club' }
export const dynamic = 'force-dynamic'

export default function InstallPage() {
  return (
    <main className={styles.page}>
      <article className={styles.card}>
        <header className={styles.header}>
          <Image src="/app-icon-192.png" alt="" width={88} height={88} priority />
          <p>Fescue Golf Club</p>
          <h1>Your club, on your home screen.</h1>
        </header>
        <InstallGuide pushEnabled={Boolean(getPushPublicKey())} />
      </article>
    </main>
  )
}
