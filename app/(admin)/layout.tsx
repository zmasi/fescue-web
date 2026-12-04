import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { MemberNav } from '@/components/ui/member-nav'
import { MemberTheme } from '@/components/ui/member-theme'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) redirect('/login')

  const { data: member } = await supabase
    .from('members')
    .select('full_name, is_admin, is_active, high_contrast, dark_mode')
    .eq('id', user.id)
    .single()

  if (!member?.is_admin || !member.is_active) redirect('/dashboard')

  return (
    <div className="min-h-screen bg-cream-light">
      <MemberTheme dark={!!member.dark_mode} contrast={!!member.high_contrast} />
      <MemberNav memberName={member?.full_name ?? ''} isAdmin={true} />
      <main className="max-w-6xl mx-auto px-6 py-10">{children}</main>
    </div>
  )
}
