// UTC, so the server and the browser print the same text
const dateFormat = new Intl.DateTimeFormat('zh-Hant-TW', { dateStyle: 'medium', timeZone: 'UTC' })

/** null for a missing or unreadable date */
export const formatUtcDate = (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? dateFormat.format(new Date(iso)) : null)
