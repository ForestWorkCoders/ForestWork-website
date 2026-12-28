// The zone is fixed, so the server and the browser print the same text. null for a missing or unreadable date
function dayIn(timeZone: string) {
  const format = new Intl.DateTimeFormat('zh-Hant-TW', { dateStyle: 'medium', timeZone })
  return (iso: string | null | undefined) => (iso && !Number.isNaN(Date.parse(iso)) ? format.format(new Date(iso)) : null)
}

export const formatUtcDate = dayIn('UTC')

/** The day in Taiwan (UTC+8) */
export const formatTaipeiDate = dayIn('Asia/Taipei')
