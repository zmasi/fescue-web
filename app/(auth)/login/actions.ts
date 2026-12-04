'use server'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { loginSchema } from '@/lib/validations/auth'
import type { LoginInput } from '@/lib/validations/auth'
import { loginErrorMessage } from '@/lib/utils/auth-errors'
import { memberDestination } from '@/lib/pwa/member-destination'

export async function loginAction(
  input: LoginInput,
  next?: string,
): Promise<{ error: string } | never> {
  const parsed = loginSchema.safeParse(input)
  if (!parsed.success) {
    return { error: 'Invalid input.' }
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({
    email: parsed.data.email,
    password: parsed.data.password,
  })

  if (error) {
    return { error: loginErrorMessage(error) }
  }

  redirect(memberDestination(next))
}
