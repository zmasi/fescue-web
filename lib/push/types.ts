import type { PushSendRow } from '@/lib/supabase/types'

export type PushMessage = { title: string; body: string; url: string }
export type PushAudience = { members: number; devices: number }
export type PushPreview = PushMessage & PushAudience & { requestId: string }
export type PushTotals = PushAudience & { delivered: number; failed: number }
export type PushActivity = {
  sends: number
  delivered: number
  failed: number
  recent: (Pick<PushSendRow, 'id' | 'created_at' | 'status'> & PushMessage & PushTotals & { actor: string })[]
}
export type PushResult<T> = { data: T; error?: never } | { error: string; data?: never }
