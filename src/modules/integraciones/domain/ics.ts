import { type EventoCalendario, NOMBRE_SISTEMA, ZONA_HORARIA } from './integracion'

const escapar = (v: string) => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n')
const compacto = (iso: string) => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '')

// Calendario iCalendar (RFC 5545). Los eventos de todo el día usan VALUE=DATE con fin exclusivo.
export function construirIcs(eventos: EventoCalendario[], ahora: Date = new Date()): string {
  const sello = compacto(ahora.toISOString())
  const lineas = ['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:-//${NOMBRE_SISTEMA}//Calendario//ES`,
    'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapar(NOMBRE_SISTEMA)} - Calendario`,
    `X-WR-TIMEZONE:${ZONA_HORARIA}`]
  for (const e of eventos) {
    lineas.push('BEGIN:VEVENT', `UID:${escapar(e.clave)}@sigjas`, `DTSTAMP:${sello}`)
    if (e.conHora) {
      lineas.push(`DTSTART:${compacto(new Date(e.desde).toISOString())}`)
      lineas.push(`DTEND:${compacto(new Date(e.hasta ?? e.desde).toISOString())}`)
    } else {
      lineas.push(`DTSTART;VALUE=DATE:${e.desde.replace(/-/g, '')}`,
        `DTEND;VALUE=DATE:${diaSiguiente(e.hasta ?? e.desde).replace(/-/g, '')}`)
    }
    lineas.push(`SUMMARY:${escapar(e.titulo)}`)
    if (e.lugar) lineas.push(`LOCATION:${escapar(e.lugar)}`)
    if (e.descripcion) lineas.push(`DESCRIPTION:${escapar(e.descripcion)}`)
    lineas.push('STATUS:CONFIRMED', 'END:VEVENT')
  }
  lineas.push('END:VCALENDAR')
  return lineas.join('\r\n') + '\r\n'
}

// Fin exclusivo de un evento de todo el día (lo exigen iCalendar y Google Calendar).
export function diaSiguiente(fecha: string): string {
  const d = new Date(`${fecha}T00:00:00.000Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}
