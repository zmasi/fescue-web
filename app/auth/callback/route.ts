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
        // Some OAuth providers (e.g. Apple) omit the email on repeat sign-ins.
        // Treat a missing email as no match — delete the auth entry and reject.
        if (!user.email) {
          const admin = createAdminClient()
          await admin.auth.admin.deleteUser(user.id)
          return NextResponse.redirect(`${origin}/login?error=not_a_member`)
        }
        const admin = createAdminClient()
        const { data: member } = await admin
          .from('members')
          .select('id')
          .eq('email', user.email)
          .maybeSingle()

        if (!member) {
          // No membership found — delete the auth user and reject the sign-in
          await admin.auth.admin.deleteUser(user.id)
          return NextResponse.redirect(`${origin}/login?error=not_a_member`)
        }
      }

      return NextResponse.redirect(`${origin}${next}`)
    }
  }

  // Code missing or exchange failed — send back to login with a message
  return NextResponse.redirect(`${origin}/login?error=invalid_reset_link`)
}
