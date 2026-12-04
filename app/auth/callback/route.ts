import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { memberDestination } from '@/lib/pwa/member-destination'

// Supabase PKCE auth callback — exchanges the one-time code for a session,
// then redirects to the originally requested page (e.g. /account/reset-password).
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const code = searchParams.get('code')
  const next = memberDestination(searchParams.get('next'))

  // Use the public app URL as the origin so reverse-proxy setups (e.g. Railway)
  // don't redirect to the internal localhost address.
  const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, '') || request.nextUrl.origin

  if (code) {
    const supabase = await createClient()
    const { data: sessionData, error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error && sessionData.user) {
      const user = sessionData.user

      // For OAuth sign-ins, verify the user has an existing member record.
      // Password-based flows (invite, password reset) are exempt — they already
      // require a prior member record to get the link.
      const isOAuth = user.app_metadata?.provider !== 'email'
      if (isOAuth) {
        const admin = createAdminClient()
        // The Auth UUID is the membership key even if the provider omits an email.
        const { data: member, error: lookupError } = await admin
          .from('members')
          .select('id,is_active')
          .eq('id', user.id)
          .maybeSingle()

        if (lookupError || !member?.is_active) {
          await supabase.auth.signOut({ scope: 'local' })
          // Preserve the existing invitation flow's cleanup only for a confirmed
          // missing profile and a newly created single-provider identity.
          const ageMs = Date.now() - Date.parse(user.created_at)
          const freshSignup = ageMs >= 0 && ageMs < 60_000
          if (!lookupError && !member && freshSignup && user.app_metadata?.providers?.length === 1) {
            await admin.auth.admin.deleteUser(user.id)
          }
          const login = new URL('/login', origin)
          login.searchParams.set('error', lookupError ? 'membership_unavailable' : 'not_a_member')
          login.searchParams.set('next', next)
          return NextResponse.redirect(login)
        }
      }

      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Code missing or exchange failed — send back to login with a message
  return NextResponse.redirect(`${origin}/login?error=invalid_reset_link`)
}
