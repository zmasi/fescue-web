export type InstallPlatform = 'ios' | 'android' | 'desktop'

export function detectInstallContext() {
  const ua = navigator.userAgent
  const ios = /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const platform: InstallPlatform = ios ? 'ios' : /Android/i.test(ua) ? 'android' : 'desktop'
  const standalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true
  // Some embedded browsers suppress their app name, but still identify as a WebView.
  const inApp = /Instagram|Discord|FBAN|FBAV|FB_IAB|Line\/|; wv\)/i.test(ua) ||
    (ios && /AppleWebKit/i.test(ua) && !/Safari|CriOS|FxiOS|EdgiOS/i.test(ua) && !standalone)
  return { platform, standalone, inApp }
}
