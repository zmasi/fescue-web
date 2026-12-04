'use client'

import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { previewPush, recentPushActivity, sendPush } from '@/lib/push/actions'
import type { PushPreview } from '@/lib/push/types'
import type { Event } from '@/lib/supabase/types'
import { CLUB_TIMEZONE } from '@/lib/utils/club-time'
import { AdminSection, inputCls } from './admin-ui'

const clubDateTime = new Intl.DateTimeFormat('en-US', {
  timeZone: CLUB_TIMEZONE, month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
})
const primary = 'bg-navy px-4 py-3 text-cream font-mono text-xs disabled:opacity-50'
const secondary = 'border border-current px-4 py-3 text-navy font-mono text-xs disabled:opacity-50'
const label = 'block space-y-1 font-sans text-sm text-navy'
function count(n: number, noun: string) { return `${n} ${noun}${n === 1 ? '' : 's'}` }

export function AnnouncementHistory({ version, onCompose }: { version: number; onCompose: () => void }) {
  const [activity, setActivity] = useState<Awaited<ReturnType<typeof recentPushActivity>> | null>(null)
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    let active = true
    recentPushActivity()
      .then(result => { if (active) setActivity(result) })
      .catch(() => { if (active) setActivity({ error: 'Could not load recent announcements.' }) })
    return () => { active = false }
  }, [version, retry])

  return (
    <AdminSection icon="✉" title="Member announcements">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="font-sans text-sm text-navy/70" aria-live="polite">
          {!activity ? 'Checking the last 7 days…' : !activity.data ? (
            <>{activity.error} <button className="underline" onClick={() => setRetry(n => n + 1)}>Retry</button></>
          ) : (
            <>
              <p className="font-serif text-lg text-navy">{count(activity.data.sends, 'announcement')} in the last 7 days</p>
              <p>{activity.data.delivered} accepted by push services · {activity.data.failed} failed</p>
            </>
          )}
        </div>
        <button type="button" className={primary} onClick={onCompose}>Send announcement</button>
      </div>
      {activity?.data && activity.data.recent.length > 0 && (
        <details className="mt-4 border-t border-cream-mid pt-3 text-navy">
          <summary className="cursor-pointer text-sm">Recent sends</summary>
          <ul className="mt-3 divide-y divide-cream-mid">
            {activity.data.recent.map(send => (
              <li key={send.id} className="space-y-1 py-3 text-sm">
                <p className="font-mono text-xs text-navy/70">
                  <time dateTime={send.created_at}>{clubDateTime.format(new Date(send.created_at))}</time> · {send.actor}
                </p>
                <p className="font-semibold break-words">{send.title}</p>
                <p className="break-words">{send.body}</p>
                <p className="break-all">Opens {send.url}</p>
                <p className="text-navy/70">{count(send.members, 'member')} · {count(send.devices, 'device')} · {send.delivered} accepted · {send.failed} failed
                  {send.status !== 'complete' && ` · ${send.status === 'sending' ? 'In progress' : 'Interrupted'}`}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </AdminSection>
  )
}

export function AnnouncementDialog({ event, onClose, onSent }: {
  event: Event | null
  onClose: () => void
  onSent: () => void
}) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(event?.title.slice(0, 80) ?? '')
  const [body, setBody] = useState(() => event
    ? [clubDateTime.format(new Date(event.starts_at)), event.location].filter(Boolean).join(' · ').slice(0, 240)
    : '')
  const [url, setUrl] = useState(event ? `/events/${event.id}` : '')
  const [preview, setPreview] = useState<PushPreview | null>(null)
  const [receipt, setReceipt] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const submitting = useRef(false)

  useEffect(() => {
    const dialog = dialogRef.current
    dialog?.showModal()
    return () => { dialog?.close() }
  }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (submitting.current) return
    submitting.current = true
    setPending(true)
    setError('')
    try {
      if (!preview) {
        const result = await previewPush({ title, body, url: url.trim() || undefined })
        if (!result.data) setError(result.error)
        else setPreview(result.data)
      } else {
        const result = await sendPush(preview)
        if (!result.data) setError(result.error)
        else {
          setReceipt(`Push services accepted notifications for ${count(result.data.delivered, 'device')}. ${result.data.failed} failed.`)
          onSent()
        }
      }
    } catch {
      setError(preview
        ? 'The send result is unavailable. Retry this confirmation to check the same send.'
        : 'Could not load the preview. Check your connection and try again.')
    } finally {
      submitting.current = false
      setPending(false)
    }
  }

  return (
    <dialog ref={dialogRef} aria-labelledby="announcement-heading"
      onCancel={e => { e.preventDefault(); if (!pending) onClose() }}
      className="m-auto w-[calc(100%-2rem)] max-w-lg max-h-[90dvh] overflow-y-auto bg-cream border border-cream-mid p-6 text-navy backdrop:bg-black/60">
      <h2 id="announcement-heading" className="mb-5 font-serif text-2xl">
        {receipt ? 'Announcement result' : preview ? 'Preview notification' : event ? 'Notify members' : 'Send announcement'}
      </h2>
      {receipt ? (
        <div className="space-y-5">
          <p role="status" className="text-sm">{receipt}</p>
          <button type="button" className={secondary} onClick={onClose}>Done</button>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={submit}>
          {preview ? (
            <div aria-live="polite" className="space-y-3">
              <div className="space-y-1 border border-cream-mid bg-white p-4">
                <p className="font-mono text-xs text-navy/70">Fescue Golf Club</p>
                <p className="font-semibold break-words">{preview.title}</p>
                <p className="text-sm whitespace-pre-line break-words">{preview.body}</p>
              </div>
              <p className="text-xs break-all">Opens {preview.url}</p>
              <p className="font-serif text-lg">Send to {count(preview.members, 'member')}?</p>
              <p className="text-sm text-navy/70">{count(preview.devices, 'device')} with notifications enabled.</p>
            </div>
          ) : (
            <>
              <label className={label}>Title
                <input required maxLength={80} value={title} onChange={e => setTitle(e.target.value)} className={inputCls} disabled={pending} />
              </label>
              <label className={label}>Short message
                <textarea required rows={3} maxLength={240} value={body} onChange={e => setBody(e.target.value)} className={inputCls} disabled={pending} />
              </label>
              <label className={label}>Club page link (optional)
                <input placeholder="/calendar" value={url} onChange={e => setUrl(e.target.value)} className={inputCls} disabled={pending} />
              </label>
            </>
          )}
          {error && <p role="alert" className="text-sm">{error}</p>}
          <div className="flex flex-wrap gap-2 pt-2">
            <button type="submit" className={primary} disabled={pending || preview?.devices === 0}>
              {preview ? (pending ? 'Sending…' : 'Confirm send') : (pending ? 'Checking…' : 'Preview notification')}
            </button>
            {preview && <button type="button" disabled={pending} className={secondary}
              onClick={() => { setPreview(null); setError('') }}>Edit</button>}
            <button type="button" disabled={pending} className={secondary} onClick={onClose}>Cancel</button>
          </div>
        </form>
      )}
    </dialog>
  )
}
