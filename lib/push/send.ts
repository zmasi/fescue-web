import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { PushSubscriptionRow } from '@/lib/supabase/types'
import type { PushMessage, PushPreview, PushTotals } from './types'
import { deliverWebPush } from './web'

export class PushNotice extends Error {}
const channels: Partial<Record<PushSubscriptionRow['platform'], typeof deliverWebPush>> = {
  web: deliverWebPush,
}
const eligible = (db: SupabaseClient, fields: string) => db.from('push_subscriptions')
  .select(fields + ',members!inner(is_active)').eq('members.is_active', true).in('platform', Object.keys(channels))

export async function audience(db: SupabaseClient) {
  const targets: Pick<PushSubscriptionRow, 'id' | 'member_id'>[] = []
  let cursor: string | undefined
  while (true) {
    let page = eligible(db, 'id,member_id').order('id').limit(300)
    if (cursor) page = page.gt('id', cursor)
    const { data, error } = await page
    if (error) throw error
    const rows = (data ?? []) as unknown as typeof targets
    if (!rows.length) break
    targets.push(...rows)
    cursor = rows[rows.length - 1].id
    if (rows.length < 300) break
  }
  const memberIds = [...new Set(targets.map(row => row.member_id))]
  return { ids: targets.map(row => row.id), memberIds, members: memberIds.length, devices: targets.length }
}

const priorFields = 'id,title,body,url,sender_id,members,devices,delivered,failed,status'
async function priorResult(db: SupabaseClient, preview: PushPreview, actor: string) {
  const { data: prior, error } = await db.from('push_sends').select(priorFields)
    .eq('id', preview.requestId).maybeSingle()
  if (error) throw error
  if (!prior) return null
  if (prior.sender_id !== actor || prior.title !== preview.title || prior.body !== preview.body ||
      prior.url !== preview.url || prior.status !== 'complete') {
    throw new PushNotice('This send has already started. Check recent activity before sending again.')
  }
  return { members: prior.members, devices: prior.devices, delivered: prior.delivered, failed: prior.failed } as PushTotals
}

export async function broadcast(db: SupabaseClient, preview: PushPreview, actor: { id: string; name: string }) {
  const prior = await priorResult(db, preview, actor.id)
  if (prior) return prior
  const targets = await audience(db)
  if (!targets.members || targets.members !== preview.members || targets.devices !== preview.devices)
    throw new PushNotice('The audience changed. Preview again to confirm the current count.')

  const message: PushMessage = { title: preview.title, body: preview.body, url: preview.url }
  const totals: PushTotals = { members: targets.members, devices: targets.devices, delivered: 0, failed: 0 }
  const { error: claimError } = await db.from('push_sends').insert({
    id: preview.requestId, sender_id: actor.id, sender_name: actor.name, ...message,
    recipient_ids: targets.memberIds, members: totals.members, devices: totals.devices,
  })
  if (claimError) {
    if (claimError.code === '23505') {
      const result = await priorResult(db, preview, actor.id)
      if (result) return result
    }
    throw claimError
  }
  try {
    // Recheck opt-ins and membership immediately before each bounded batch.
    // Never replay a claimed request after an interruption or an ambiguous response.
    for (let start = 0; start < targets.ids.length; start += 20) {
      const ids = targets.ids.slice(start, start + 20)
      const { data, error } = await eligible(db, 'id,platform,endpoint,p256dh,auth').in('id', ids)
      if (error) throw error
      const devices = (data ?? []) as unknown as PushSubscriptionRow[]
      const outcomes = await Promise.all(devices.map(async device => {
        const status = await channels[device.platform]?.(device, message) ?? 'failed'
        return { device, status }
      }))
      const accepted = outcomes.filter(row => row.status === 'delivered').length
      totals.delivered += accepted
      totals.failed += ids.length - accepted
      const status = start + ids.length === targets.ids.length ? 'complete' : 'sending'
      const update = await db.from('push_sends')
        .update({ delivered: totals.delivered, failed: totals.failed, status }).eq('id', preview.requestId)
      if (update.error) throw update.error
      // A re-registration might have updated its keys during delivery.
      for (const { status: outcome, device } of outcomes) {
        if (outcome !== 'expired') continue
        const cleanup = await db.from('push_subscriptions').delete()
          .eq('id', device.id).eq('endpoint', device.endpoint).eq('auth', device.auth).eq('p256dh', device.p256dh)
        if (cleanup.error) console.error('An expired push subscription could not be removed.')
      }
    }
  } catch {
    await db.from('push_sends').update({
      status: 'interrupted', delivered: totals.delivered, failed: totals.failed,
    }).eq('id', preview.requestId)
    throw new PushNotice('Delivery was interrupted. Check recent activity for confirmed counts.')
  }
  return totals
}
