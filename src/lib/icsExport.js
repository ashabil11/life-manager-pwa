// RFC 5545 (.ics) Calendar Export & Google Calendar Template URL helper (Asia/Jakarta)

function escapeIcsText(str = '') {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;')
}

function pad2(n) {
  return String(n).padStart(2, '0')
}

function toUtcIcsTimestamp(dateObj) {
  return (
    dateObj.getUTCFullYear() +
    pad2(dateObj.getUTCMonth() + 1) +
    pad2(dateObj.getUTCDate()) +
    'T' +
    pad2(dateObj.getUTCHours()) +
    pad2(dateObj.getUTCMinutes()) +
    pad2(dateObj.getUTCSeconds()) +
    'Z'
  )
}

function toDateOnlyIcs(ymd) {
  return String(ymd || '').slice(0, 10).replace(/-/g, '')
}

function addOneDayYmd(ymd) {
  const d = new Date(`${String(ymd).slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(d.getTime())) return toDateOnlyIcs(ymd)
  d.setUTCDate(d.getUTCDate() + 1)
  return toDateOnlyIcs(d.toISOString().slice(0, 10))
}

/**
 * Generates an RFC 5545 .ics string for one or more events.
 * Event shape: { id, title, description, startDate (ISO or YYYY-MM-DD), allDay (bool), alarmMinutes (number) }
 */
export function generateIcsContent(events = []) {
  const nowStamp = toUtcIcsTimestamp(new Date())
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//My Life Manager//Calendar Export//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-TIMEZONE:Asia/Jakarta',
  ]

  for (const ev of events) {
    if (!ev?.startDate) continue
    const uid = `${ev.id || Math.random().toString(36).slice(2)}@mylifemanager.app`
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${uid}`)
    lines.push(`DTSTAMP:${nowStamp}`)
    lines.push(`SUMMARY:${escapeIcsText(ev.title || 'Pengingat My Life Manager')}`)
    if (ev.description) {
      lines.push(`DESCRIPTION:${escapeIcsText(ev.description)}`)
    }

    if (ev.allDay) {
      const startYmd = toDateOnlyIcs(ev.startDate)
      const endYmd = addOneDayYmd(ev.startDate)
      lines.push(`DTSTART;VALUE=DATE:${startYmd}`)
      lines.push(`DTEND;VALUE=DATE:${endYmd}`)
      lines.push('BEGIN:VALARM')
      lines.push('TRIGGER:-P1D')
      lines.push('ACTION:DISPLAY')
      lines.push(`DESCRIPTION:${escapeIcsText(ev.title || 'Pengingat H-1')}`)
      lines.push('END:VALARM')
    } else {
      const startObj = new Date(ev.startDate)
      if (Number.isNaN(startObj.getTime())) continue
      const endObj = new Date(startObj.getTime() + 60 * 60 * 1000)
      lines.push(`DTSTART:${toUtcIcsTimestamp(startObj)}`)
      lines.push(`DTEND:${toUtcIcsTimestamp(endObj)}`)
      const mins = Number(ev.alarmMinutes) || 60
      lines.push('BEGIN:VALARM')
      lines.push(`TRIGGER:-PT${mins}M`)
      lines.push('ACTION:DISPLAY')
      lines.push(`DESCRIPTION:${escapeIcsText(ev.title || 'Pengingat')}`)
      lines.push('END:VALARM')
    }

    lines.push('END:VEVENT')
  }

  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function downloadIcsFile(events, filename = 'my-life-manager.ics') {
  const icsText = generateIcsContent(events)
  const blob = new Blob([icsText], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function buildGoogleCalendarUrl(ev) {
  if (!ev?.startDate) return 'https://calendar.google.com/calendar/render?action=TEMPLATE'
  let datesParam = ''
  if (ev.allDay) {
    datesParam = `${toDateOnlyIcs(ev.startDate)}/${addOneDayYmd(ev.startDate)}`
  } else {
    const startObj = new Date(ev.startDate)
    if (!Number.isNaN(startObj.getTime())) {
      const endObj = new Date(startObj.getTime() + 60 * 60 * 1000)
      datesParam = `${toUtcIcsTimestamp(startObj)}/${toUtcIcsTimestamp(endObj)}`
    }
  }
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title || 'Pengingat My Life Manager',
    details: ev.description || '',
    ctz: 'Asia/Jakarta',
  })
  if (datesParam) params.set('dates', datesParam)
  return `https://calendar.google.com/calendar/render?${params.toString()}`
}
