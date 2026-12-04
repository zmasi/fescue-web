export type Member = {
  id: string
  email: string
  full_name: string
  avatar_url: string | null
  phone: string | null
  discord: string | null
  sgt_username: string | null
  is_active: boolean
  is_admin: boolean
  member_since: number | null
  created_at: string
  email_booking_confirmation: boolean
  high_contrast: boolean
  dark_mode: boolean
}

export type PushSubscriptionRow = {
  id: string
  member_id: string
  platform: 'web' | 'ios' | 'android'
  endpoint: string
  p256dh: string | null
  auth: string | null
  user_agent: string | null
  created_at: string
  updated_at: string
}

export type PushSendRow = {
  id: string
  sender_id: string
  sender_name: string
  created_at: string
  title: string
  body: string
  url: string
  recipient_ids: string[]
  members: number
  devices: number
  delivered: number
  failed: number
  status: 'sending' | 'complete' | 'interrupted'
}

export type Invite = {
  id: string
  email: string
  name: string | null
  token: string
  invited_by: string | null
  sent_at: string
  accepted_at: string | null
  expires_at: string
}

export type Bay = {
  id: string
  name: string
  is_active: boolean
}

export type BookingGuest = {
  name: string
  email?: string
}

export type Booking = {
  id: string
  member_id: string
  bay_id: string
  start_time: string
  duration_minutes: number
  end_time: string
  guests: BookingGuest[]
  cancelled_at: string | null
  created_at: string
}

export type MembershipRequest = {
  id: string
  full_name: string
  email: string
  phone: string | null
  zip_code: string | null
  profession: string | null
  referral_source: string | null
  has_membership_org: boolean | null
  membership_org_names: string | null
  message: string | null
  sgt_username: string | null
  status: 'pending' | 'contacted' | 'pipeline' | 'invited' | 'declined' | 'onboarded'
  contacted_by: string | null
  contacted_at: string | null
  contacted_by_member: { full_name: string } | null
  tour_date: string | null
  created_at: string
}

export type NewBooking = {
  member_id: string
  bay_id: string
  start_time: string
  duration_minutes: number
  guests: BookingGuest[]
}

export type NewMember = {
  email: string
  full_name: string
  password: string
}

export type Event = {
  id: string
  title: string
  description: string | null
  starts_at: string
  ends_at: string | null
  location: string | null
  image_url: string | null
  rsvp_enabled: boolean
  created_by: string | null
  created_at: string
}

export type EventRsvp = {
  id: string
  event_id: string
  member_id: string
  status: 'going' | 'not_going'
  created_at: string
}

export type EventRsvpWithMember = EventRsvp & {
  members: { full_name: string; email: string } | null
}

export type TournamentFormat = 'single_elim' | 'double_elim'
export type TournamentStatus =
  | 'draft'
  | 'registration'
  | 'seeding'
  | 'in_progress'
  | 'completed'
  | 'cancelled'

export type Tournament = {
  id: string
  name: string
  description: string | null
  format: TournamentFormat
  status: TournamentStatus
  capacity: number | null
  registration_closes_at: string | null
  starts_at: string | null
  champion_registration_id: string | null
  sgt_tour_id: number | null
  created_by: string | null
  created_at: string
}

export type NewTournament = {
  name: string
  description?: string
  format: TournamentFormat
  capacity?: number | null
  registration_closes_at?: string | null
  starts_at?: string | null
  created_by?: string
}

export type TournamentRegistration = {
  id: string
  tournament_id: string
  member_id: string
  seed: number | null
  created_at: string
}

// Registration joined with the member's display fields (for rosters + seeding).
export type TournamentRegistrationWithMember = TournamentRegistration & {
  members: { full_name: string; sgt_username: string | null } | null
}

// Settings used to create a round's SGT head-to-head event. Persisted on the
// round's matches so the event can be renamed/regenerated (SGT's edit endpoint
// resends the full field set).
export type SgtRoundSettings = {
  tourneyname: string
  courseId: number
  numberholes: string // '18' | 'Front9' | 'Back9' | '1'..'17'
  greenspeed: number // 8..13
  gimmes: string // '0','2','4','5','6','8','10','99'
  puttingmode: string // 'Optimistic' | 'Casual' | 'Hard'
  tees: string
}

export type MatchBracketName = 'winners' | 'losers' | 'grand_final'
export type MatchStatus = 'pending' | 'scheduled' | 'completed'
export type MatchResultType = 'play' | 'forfeit' | 'bye' | 'admin'

export type TournamentMatch = {
  id: string
  tournament_id: string
  bracket: MatchBracketName
  round: number
  position: number
  phase: number
  player1_registration_id: string | null
  player2_registration_id: string | null
  winner_registration_id: string | null
  is_bye: boolean
  result_type: MatchResultType | null
  result_summary: string | null
  sgt_tournament_id: number | null
  sgt_settings: SgtRoundSettings | null
  status: MatchStatus
  next_match_id: string | null
  next_match_slot: 1 | 2 | null
  loser_match_id: string | null
  loser_match_slot: 1 | 2 | null
  created_at: string
}

export type JoinRequest = {
  id: string
  full_name: string
  email: string
  phone: string | null
  discord: string | null
  // encrypted_password is intentionally omitted — never sent to the client
  status: 'pending' | 'approved' | 'declined'
  reviewed_at: string | null
  created_at: string
}

export type WorkbenchPledge = {
  id: string
  discord_username: string
  amount: number
  note: string | null
  created_at: string
}

// Booking with bay name joined (from getMemberBookings)
export type BookingWithBay = Booking & {
  bays: { name: string } | null
}

// Booking with member name joined (for the reservations grid)
export type BookingWithMember = Booking & {
  members: { full_name: string } | null
}
