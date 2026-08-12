export function safeFilename(name: string, ext: string): string {
  const base = name
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[^a-z0-9-_ ]+/gi, '-')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return `${base || 'drawmotion'}.${ext}`
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  // Revoke on the next tick so the click has actually started the download.
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
