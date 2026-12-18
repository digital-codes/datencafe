import { useColors } from 'vuestic-ui'

export function applyDark(dark: boolean): void {
  document.body.classList.toggle('dark', dark)
  // the html element keeps the page background behind translucent iOS bars
  // (safe-area strips render the html background, not the body's)
  document.documentElement.classList.toggle('dark', dark)
  useColors().applyPreset(dark ? 'dark' : 'light')
}

export function isDarkActive(): boolean {
  return document.body.classList.contains('dark')
}

// mobile pane stacking without media queries: old iOS Safari builds were
// seen dropping max-width media blocks entirely (owner device evidence:
// min-width utilities applied while max-width did not — panes rendered side
// by side below 997px). The attribute selector is universally supported.
export function setMobilePanes(mobile: boolean): void {
  if (mobile) {
    document.body.dataset.mobilePanes = '1'
  } else {
    delete document.body.dataset.mobilePanes
  }
}

export function initMobilePanes(): void {
  const apply = (): void => setMobilePanes(window.innerWidth < 997)
  apply()
  window.addEventListener('resize', apply, { passive: true })
}
