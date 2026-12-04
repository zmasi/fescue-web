import 'server-only'
import webpush from 'web-push'
import type { PushSubscriptionRow } from '@/lib/supabase/types'
import { getPushConfig } from './config'
import type { PushMessage } from './types'
import { subscriptionSchema } from './validation'

type Destination = Pick<PushSubscriptionRow, 'platform' | 'endpoint' | 'p256dh' | 'auth'>

export async function deliverWebPush(target: Destination, message: PushMessage) {
  const subscription = subscriptionSchema.safeParse({
    endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth },
  })
  const vapidDetails = getPushConfig()
  if (target.platform !== 'web' || !subscription.success || !vapidDetails) return 'failed'
  try {
    await webpush.sendNotification(subscription.data, JSON.stringify(message), {
      vapidDetails, TTL: 3600, timeout: 8000, urgency: 'high',
    })
    return 'delivered' // The provider accepted the request. OS display is not observable.
  } catch (error) {
    const code = (error as { statusCode?: number } | null)?.statusCode
    return code === 404 || code === 410 ? 'expired' : 'failed'
  }
}
