/** Calls back when the page is in front again after being hidden (tab switch, phone locked, a call). */
export function onForeground(callback: () => void): () => void {
  const onVisibility = () => {
    if (!document.hidden) callback()
  }
  document.addEventListener('visibilitychange', onVisibility)
  return () => document.removeEventListener('visibilitychange', onVisibility)
}
