/** Only return destinations within the member area across a sign-in redirect. */
export function memberDestination(value: unknown): string {
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\]/.test(value)) return '/dashboard'
  const base = 'https://club.invalid'
  try {
    const url = new URL(value, base)
    if (url.origin !== base || !/^\/(dashboard|account|events|calendar|reservations|tournaments|workbench|bay-setup|members)(\/|$)/.test(url.pathname)) {
      return '/dashboard'
    }
    if (url.pathname === '/account' && url.searchParams.get('section') === 'notifications') return '/account#notifications'
    return url.pathname + url.search + url.hash
  } catch {
    return '/dashboard'
  }
}
