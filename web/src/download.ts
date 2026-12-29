export function download(name: string, content: Uint8Array<ArrayBuffer>) {
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  const url = URL.createObjectURL(new Blob([content], { type }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Plan'}.xlsx`
  link.click()
  // The browser needs the address a moment longer than the click takes.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
