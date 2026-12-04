'use server'

import { randomUUID } from 'node:crypto'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getPushPublicKey } from './config'
import { audience, broadcast, PushNotice } from './send'
import type { PushActivity, PushPreview, PushResult } from './types'
import { endpointSchema, messageSchema, previewSchema, subscriptionSchema } from './validation'

async function action<T>(run: () => Promise<T>): Promise<PushResult<T>> {
  try {
    if (!getPushPublicKey()) return { error: 'Member notifications are unavailable.' }
    return { data: await run() }
  } catch (error) {
    return { error: error instanceof PushNotice ? error.message : 'Could not update notifications. Please try again.' }
  }
}

async function activeMember(admin = false) {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) throw new PushNotice('Sign in to continue.')
  const { data: member } = await db.from('members').select('is_active,is_admin,full_name').eq('id', user.id).single()
  if (!member?.is_active || (admin && !member.is_admin)) throw new PushNotice('Not authorized.')
  return { db, id: user.id, name: member.full_name as string }
}

export async function subscribeDevice(input: unknown) {
  return action(async () => {
    const parsed = subscriptionSchema.safeParse(input)
    if (!parsed.success) throw new PushNotice('The browser returned an invalid subscription.')
    const { db, id } = await activeMember()
    const { endpoint, keys } = parsed.data
    const { error } = await db.from('push_subscriptions').upsert({
      member_id: id, platform: 'web', endpoint, p256dh: keys.p256dh, auth: keys.auth,
      user_agent: (await headers()).get('user-agent')?.slice(0, 512) || null,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'endpoint' })
    if (error) throw error
    return true
  })
}

export async function deviceStatus(endpoint: string) {
  return action(async () => {
    if (!endpointSchema.safeParse(endpoint).success) throw new PushNotice('Invalid push endpoint.')
    const { db, id } = await activeMember()
    const { data, error } = await db.from('push_subscriptions').select('id')
      .eq('member_id', id).eq('endpoint', endpoint).maybeSingle()
    if (error) throw error
    return Boolean(data)
  })
}

export async function unsubscribeDevice(endpoint: string) {
  return action(async () => {
    if (!endpointSchema.safeParse(endpoint).success) throw new PushNotice('Invalid push endpoint.')
    const { db, id } = await activeMember()
    const { error } = await db.from('push_subscriptions').delete().eq('member_id', id).eq('endpoint', endpoint)
    if (error) throw error
    return true
  })
}

export async function previewPush(input: { title: string; body: string; url?: string }) {
  return action<PushPreview>(async () => {
    await activeMember(true)
    const parsed = messageSchema.safeParse(input)
    if (!parsed.success) throw new PushNotice(parsed.error.issues[0].message)
    const { members, devices } = await audience(createAdminClient())
    return { ...parsed.data, members, devices, requestId: randomUUID() }
  })
}

export async function sendPush(input: PushPreview) {
  return action(async () => {
    const actor = await activeMember(true)
    const parsed = previewSchema.safeParse(input)
    if (!parsed.success) throw new PushNotice('Preview the message again before sending.')
    return broadcast(createAdminClient(), parsed.data, actor)
  })
}

export async function recentPushActivity() {
  return action<PushActivity>(async () => {
    await activeMember(true)
    const db = createAdminClient()
    const end = new Date()
    const since = new Date(end.getTime() - 7 * 24 * 60 * 60 * 1000)
    const result: PushActivity = { sends: 0, delivered: 0, failed: 0, recent: [] }
    for (let offset = 0; ; offset += 300) {
      const { data, error } = await db.from('push_sends').select(
        'id,created_at,sender_name,title,body,url,members,devices,delivered,failed,status',
      ).gte('created_at', since.toISOString()).lte('created_at', end.toISOString())
        .order('created_at', { ascending: false }).order('id').range(offset, offset + 299)
      if (error) throw error
      for (const { sender_name, ...row } of data ?? []) {
        result.sends++
        result.delivered += row.delivered
        result.failed += row.failed
        if (result.recent.length < 10) result.recent.push({ ...row, actor: sender_name })
      }
      if (!data || data.length < 300) break
    }
    return result
  })
}
