import { z } from 'zod'

// Never send a server-side Web Push request to a member-supplied arbitrary host.
// Check again immediately before delivery, including rows inserted via PostgREST.
export function isWebPushEndpoint(value: string) {
  try {
    const url = new URL(value)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash ||
        url.href !== value || url.pathname === '/') return false
    return url.hostname === 'fcm.googleapis.com' ||
      url.hostname.endsWith('.push.apple.com') ||
      url.hostname.endsWith('.push.services.mozilla.com') ||
      url.hostname.endsWith('.notify.windows.com')
  } catch {
    return false
  }
}

export const endpointSchema = z.string().max(2048).refine(isWebPushEndpoint, 'Unrecognized push service.')
const encodedKey = (bytes: number) => z.string().max(90).regex(/^[A-Za-z0-9_-]+=*$/)
  .refine(key => Buffer.from(key, 'base64url').length === bytes)
export const subscriptionSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({ p256dh: encodedKey(65), auth: encodedKey(16) }),
})

export const messageSchema = z.object({
  title: z.string().trim().min(1, 'Enter a title.').max(80, 'Use 80 characters or fewer for the title.'),
  body: z.string().trim().min(1, 'Enter a message.').max(240, 'Use 240 characters or fewer for the message.'),
  url: z.string().trim().max(1024).optional().transform((value, ctx) => {
    if (!value) return '/dashboard'
    try {
      const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000').origin
      const url = new URL(value, origin)
      if ((value.startsWith('/') || /^https?:\/\//.test(value)) &&
          !value.startsWith('//') && !value.includes('\\') && url.origin === origin &&
          !url.username && !url.password && !url.pathname.startsWith('//')) {
        return url.pathname + url.search + url.hash
      }
    } catch { /* Invalid URLs take the validation error below. */ }
    ctx.addIssue({ code: 'custom', message: 'Use a page on this club website, such as /calendar.' })
    return z.NEVER
  }),
})

export const previewSchema = messageSchema.extend({
  requestId: z.uuid(),
  members: z.number().int().nonnegative(),
  devices: z.number().int().nonnegative(),
})
