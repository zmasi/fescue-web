export function MemberTheme({ dark, contrast }: { dark: boolean; contrast: boolean }) {
  const script = [
    dark && "document.documentElement.classList.add('dark-mode');",
    contrast && "document.documentElement.classList.add('high-contrast');",
  ].filter(Boolean).join('')
  return script ? <script dangerouslySetInnerHTML={{ __html: script }} /> : null
}
