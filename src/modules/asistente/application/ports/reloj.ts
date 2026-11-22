// Reloj inyectable: las reglas que dependen de "hoy" se prueban con una fecha fija.
export abstract class Reloj {
  abstract ahora(): Date
}
