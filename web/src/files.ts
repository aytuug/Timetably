/** What is wrong with a file the user picked, all of it at once so that it can be fixed in one go. */
export class FileError extends Error {
  constructor(readonly problems: string[]) {
    super(problems.join('\n'))
  }
}

const TYPES = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  json: 'application/json',
  ics: 'text/calendar',
  zip: 'application/zip',
}

/** Without the characters that some systems do not allow. */
export const fileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Plan'

export function download(name: string, content: Uint8Array<ArrayBuffer> | string, extension: keyof typeof TYPES = 'xlsx') {
  const url = URL.createObjectURL(new Blob([content], { type: TYPES[extension] }))
  const link = document.createElement('a')
  link.href = url
  link.download = `${fileName(name)}.${extension}`
  link.click()
  // The browser needs the address a moment longer than the click takes.
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
