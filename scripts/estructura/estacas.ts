// Estructura real del Centro JAS Arequipa: 7 Estacas con sus barrios (solo nombres, tomados del Directorio LJAS).
// Es el orden en que el Centro las nombra. Se comparte entre `db:seed:estructura` y los datos de demostración.
export interface EstacaSeed { codigo: string; nombre: string; barrios: string[] }

export const ESTACAS: EstacaSeed[] = [
  { codigo: 'CEN', nombre: 'Central', barrios: ['Dolores', 'La Campiña', 'Lara', 'Puerta Verde', 'Villa El Golf'] },
  { codigo: 'MPR', nombre: 'Manuel Prado',
    barrios: ['Alto Misti', 'Mariano Melgar', 'Manuel Prado', 'Quince de Agosto', 'Miraflores', 'Ferroviarios'] },
  { codigo: 'HUN', nombre: 'Hunter', barrios: ['Alcides', 'Hunter', 'Palacio', 'Congata', 'Augusto Freyre'] },
  { codigo: 'UMA', nombre: 'Umacollo',
    barrios: ['Umacollo', 'Carmen Alto', 'Los Arces', 'Unión', 'La Libertad', 'Pachacutec', 'Alto Libertad'] },
  { codigo: 'ZAM', nombre: 'Zamacola',
    barrios: ['Belaúnde', 'Buenos Aires', 'Chachani', 'Rama Bustamante', 'Dean Valdivia', 'Zamácola'] },
  { codigo: 'SAL', nombre: 'Selva Alegre',
    barrios: ['Villa Hermosa', 'Alto Selva Alegre', 'Las Torres', 'Porvenir', 'Independencia'] },
  { codigo: 'PAU', nombre: 'Paucarpata',
    barrios: ['Cesar Vallejo', 'Casa Blanca', 'Ciudad Blanca', 'Nueva Alborada', 'Miguel Grau'] }
]
