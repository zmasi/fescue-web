import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getAllMembers } from '@/lib/supabase/queries/members'
import { getPendingInvites } from '@/lib/supabase/queries/invites'
import { getMembershipRequests } from '@/lib/supabase/queries/membership-requests'
import { getAdminBookingsForToday, getGuestLeads, getBookingsThisWeek } from '@/lib/supabase/queries/bookings'
import { getBlackoutPeriods } from '@/lib/supabase/queries/blackout-periods'
import { getActiveBays } from '@/lib/supabase/queries/bays'
import { getAdminEvents } from '@/lib/supabase/queries/events'
import { getAdminRsvpsForEvents } from '@/lib/supabase/queries/event-rsvps'
import { getJoinRequests } from '@/lib/supabase/queries/join-requests'
import { getAllTournaments } from '@/lib/supabase/queries/tournaments'
import { getRegistrationsForTournaments } from '@/lib/supabase/queries/tournament-registrations'
import { AdminClient } from './admin-client'
import { DashboardStats } from './dashboard-stats'
import { getPushPublicKey } from '@/lib/push/config'

export const metadata = {
  title: 'Admin — Fescue',
}

export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  // Server-side admin guard (middleware also protects this route)
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: member } = await supabase
    .from('members')
    .select('is_admin, is_active')
    .eq('id', user.id)
    .single()

  if (!member?.is_admin || !member.is_active) redirect('/dashboard')

  // Parallel data fetch
  const [members, pendingInvites, requests, joinRequests, todaysBookings, guestLeads, blackoutPeriods, bays, bookingsThisWeek, events, tournaments] = await Promise.all([
    getAllMembers(),
    getPendingInvites(),
    getMembershipRequests(),
    getJoinRequests(),
    getAdminBookingsForToday(),
    getGuestLeads(),
    getBlackoutPeriods(),
    getActiveBays(),
    getBookingsThisWeek(),
    getAdminEvents(),
    getAllTournaments(),
  ])

  const [eventRsvps, tournamentRegistrations] = await Promise.all([
    getAdminRsvpsForEvents(events.map((e) => e.id)),
    getRegistrationsForTournaments(tournaments.map((t) => t.id)),
  ])

  const activeMembers = members.filter((m) => m.is_active && !m.is_admin).length
  const pendingRequests = requests.filter((r) => r.status === 'pending').length

  return (
    <div>
      {/* Header */}
      <div className="mb-8 flex items-start justify-between gap-6">
        <div>
          <p className="font-mono text-label uppercase tracking-[0.28em] text-gold mb-1">
            Admin Panel
          </p>
          <h1 className="font-serif text-2xl sm:text-display font-light text-navy">Club Management</h1>
          <div className="w-12 h-px bg-gold mt-4" />
        </div>
        <Link
          href="/studio"
          className="flex-shrink-0 inline-flex items-center gap-2 mt-1 px-4 py-2.5 bg-navy text-cream font-mono text-label uppercase tracking-[0.18em] hover:bg-navy-dark transition-colors"
        >
          Content Studio ↗
        </Link>
      </div>

      <DashboardStats
        activeMembers={activeMembers}
        bookingsThisWeek={bookingsThisWeek}
        todaysBookings={todaysBookings}
        bays={bays}
        pendingRequests={pendingRequests}
      />

      <AdminClient
        members={members}
        pendingInvites={pendingInvites}
        requests={requests}
        joinRequests={joinRequests}
        todaysBookings={todaysBookings}
        guestLeads={guestLeads}
        blackoutPeriods={blackoutPeriods}
        bays={bays}
        events={events}
        eventRsvps={eventRsvps}
        tournaments={tournaments}
        tournamentRegistrations={tournamentRegistrations}
        discordEnabled={!!process.env.DISCORD_WEBHOOK_URL}
        pushEnabled={!!getPushPublicKey()}
      />
    </div>
  )
}
