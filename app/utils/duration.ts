/** 11313 -> '3:08:33', 201 -> '3:21', 45 -> '0:45'; '' for 0 (unknown). */
export function formatDuration(total: number): string {
  if (!(total > 0)) return ''
  const two = (n: number) => String(n).padStart(2, '0')
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, Math.floor(total % 60)]
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}
