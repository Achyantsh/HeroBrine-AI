/** Plan times are shown in the plan's timezone, whatever the device is set to. */
export function clock(iso: string, timeZone: string) {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone })
}

export function minutesBetween(start: string, end: string) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 60_000)
}

/** 95 -> "1h 35m" */
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (!h) return `${m}m`
  return m ? `${h}h ${m}m` : `${h}h`
}

/** "2026-12-22" for this moment in the given timezone. */
export function dateIn(moment: number, timeZone: string) {
  return new Date(moment).toLocaleDateString("en-CA", { timeZone })
}

/** Label for a plain date, which has no timezone of its own. */
export function dayLabel(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-US", { ...options, timeZone: "UTC" })
}
