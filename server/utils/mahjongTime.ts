// Tournaments run in Asia/Taipei (UTC+8, no DST); output must not depend on the server's TZ (UTC on Vercel).
const shifted = (s: string) => new Date(new Date(s).getTime() + 8 * 3600e3).toISOString()

export const formatTaipeiDateTime = (s: string) => shifted(s).slice(0, 16).replace('T', ' ')

export const formatTaipeiDate = (s: string) => shifted(s).slice(0, 10)
