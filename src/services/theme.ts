import { useColors } from 'vuestic-ui'

export function applyDark(dark: boolean): void {
  document.body.classList.toggle('dark', dark)
  useColors().applyPreset(dark ? 'dark' : 'light')
}

export function isDarkActive(): boolean {
  return document.body.classList.contains('dark')
}
