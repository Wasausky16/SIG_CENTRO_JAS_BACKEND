// Datos 100 % sintéticos para la demostración. Nombres, documentos, teléfonos y RUC son inventados:
// los DNI usan el rango 9000xxxx y los correos el dominio reservado `.test`.
// Las fechas son desplazamientos en días respecto a hoy, para que la demo siempre se vea vigente.

export const ESTACA_PRINCIPAL = 'PAU'
export const ESTACA_OTRA = { codigo: 'DEMO', nombre: 'Estaca de Demostración', barrio: 'Barrio Demo' }

export type EstadoParticipante = 'Activo' | 'Menos Activo' | 'Investigador' | 'Nuevo Ingreso' | 'Graduado'
export type EstadoAsistencia = 'Presente' | 'Tarde' | 'Ausente' | 'Justificado'
export type EstadoActividad = 'Planificada' | 'En Curso' | 'Finalizada' | 'Cancelada'
export type Metodo = 'Transferencia Bancaria' | 'Billetera Digital' | 'Efectivo' | 'Tarjeta'
export type RolDemo = 'admin' | 'presidenta' | 'secretaria' | 'direccion' | 'coordinador' | 'voluntario' | 'lectura'

export interface PersonaDemo {
  clave: string; nombre: string; dni: string; barrio: string; estado: EstadoParticipante
  voluntario?: { area: string; rol: string }
  otraEstaca?: boolean
}

export const PERSONAS: PersonaDemo[] = [
  { clave: 'lucia', nombre: 'Lucía Quispe Mamani', dni: '90000001', barrio: 'Paucarpata', estado: 'Activo', voluntario: { area: 'Educación', rol: 'Coordinador' } },
  { clave: 'diego', nombre: 'Diego Condori Huanca', dni: '90000002', barrio: 'Ciudad Blanca', estado: 'Activo', voluntario: { area: 'Logística', rol: 'Voluntario Regular' } },
  { clave: 'camila', nombre: 'Camila Flores Ccori', dni: '90000003', barrio: 'Miguel Grau', estado: 'Menos Activo' },
  { clave: 'mateo', nombre: 'Mateo Apaza Cutipa', dni: '90000004', barrio: 'Israel', estado: 'Nuevo Ingreso' },
  { clave: 'valeria', nombre: 'Valeria Choque Salas', dni: '90000005', barrio: 'Colonial', estado: 'Activo', voluntario: { area: 'Comunicaciones', rol: 'Apoyo Técnico' } },
  { clave: 'sebastian', nombre: 'Sebastián Vilca Ramos', dni: '90000006', barrio: 'Manuel Prado', estado: 'Investigador' },
  { clave: 'andrea', nombre: 'Andrea Mendoza Paredes', dni: '90000007', barrio: 'Campo Marte', estado: 'Activo', voluntario: { area: 'Salud', rol: 'Voluntario Regular' } },
  { clave: 'joaquin', nombre: 'Joaquín Rojas Béjar', dni: '90000008', barrio: 'Paucarpata', estado: 'Graduado' },
  { clave: 'fernanda', nombre: 'Fernanda Huamaní Torres', dni: '90000009', barrio: 'Ciudad Blanca', estado: 'Nuevo Ingreso' },
  { clave: 'rodrigo', nombre: 'Rodrigo Zúñiga Cáceres', dni: '90000010', barrio: 'Miguel Grau', estado: 'Activo', voluntario: { area: 'Finanzas', rol: 'Líder Comunitario' } },
  { clave: 'daniela', nombre: 'Daniela Pinto Arce', dni: '90000011', barrio: 'Israel', estado: 'Menos Activo' },
  { clave: 'gabriel', nombre: 'Gabriel Callo Yucra', dni: '90000012', barrio: 'Colonial', estado: 'Activo' },
  { clave: 'renata', nombre: 'Renata Salazar Gómez', dni: '90000013', barrio: 'Manuel Prado', estado: 'Activo', voluntario: { area: 'Medio Ambiente', rol: 'Voluntario Regular' } },
  { clave: 'tomas', nombre: 'Tomás Cárdenas Luque', dni: '90000014', barrio: 'Campo Marte', estado: 'Investigador' },
  { clave: 'ext1', nombre: 'Paula Ortega Díaz', dni: '90000101', barrio: ESTACA_OTRA.barrio, estado: 'Activo', otraEstaca: true },
  { clave: 'ext2', nombre: 'Hugo Salinas Vera', dni: '90000102', barrio: ESTACA_OTRA.barrio, estado: 'Nuevo Ingreso', otraEstaca: true }
]

export const CARGOS = [
  { persona: 'lucia', cargo: 'Presidenta del Centro JAS', barrio: null },
  { persona: 'rodrigo', cargo: 'Secretaria/o de Estaca', barrio: null },
  { persona: 'valeria', cargo: 'Líder JAS de Barrio', barrio: 'Colonial' }
] as const

export interface ActividadDemo {
  clave: string; codigo: string; titulo: string; tipo: string; estado: EstadoActividad
  inicio: number; fin: number; presupuesto: string; lugar: string; beneficiarios: number
  descripcion: string; otraEstaca?: boolean
  voluntarios: string[]; checklist: string[]
}

export const ACTIVIDADES: ActividadDemo[] = [
  { clave: 'taller', codigo: 'DEMO-001', titulo: 'Taller de Liderazgo Juvenil', tipo: 'Taller', estado: 'Finalizada', inicio: -35, fin: -35, presupuesto: '600.00', lugar: 'Centro de Estaca Paucarpata', beneficiarios: 40, descripcion: 'Habilidades de liderazgo y trabajo en equipo para jóvenes adultos.', voluntarios: ['lucia', 'diego', 'valeria'], checklist: [] },
  { clave: 'jornada', codigo: 'DEMO-002', titulo: 'Jornada de Servicio Comunitario', tipo: 'Jornada', estado: 'Finalizada', inicio: -12, fin: -12, presupuesto: '450.00', lugar: 'Parque Zonal de Paucarpata', beneficiarios: 60, descripcion: 'Limpieza y pintado de áreas comunes con vecinos del distrito.', voluntarios: ['diego', 'andrea', 'rodrigo', 'renata'], checklist: [] },
  { clave: 'talentos', codigo: 'DEMO-003', titulo: 'Noche de Talentos', tipo: 'Campaña', estado: 'En Curso', inicio: 0, fin: 1, presupuesto: '300.00', lugar: 'Salón multiusos', beneficiarios: 80, descripcion: 'Muestra de talentos de los barrios para recaudar fondos.', voluntarios: ['valeria', 'gabriel'], checklist: [] },
  { clave: 'auxilios', codigo: 'DEMO-004', titulo: 'Capacitación en Primeros Auxilios', tipo: 'Capacitación', estado: 'Planificada', inicio: 9, fin: 9, presupuesto: '380.00', lugar: 'Centro de Estaca Paucarpata', beneficiarios: 35, descripcion: 'Curso práctico con instructor certificado.', voluntarios: ['andrea', 'lucia'], checklist: ['Confirmar instructor', 'Reservar el local', 'Comprar botiquines', 'Convocar a los barrios'] },
  { clave: 'colecta', codigo: 'DEMO-005', titulo: 'Colecta de Útiles Escolares', tipo: 'Colecta', estado: 'Planificada', inicio: 20, fin: 27, presupuesto: '200.00', lugar: 'Puntos de acopio por barrio', beneficiarios: 120, descripcion: 'Acopio de útiles para escuelas de la zona.', voluntarios: [], checklist: ['Definir puntos de acopio', 'Diseñar afiche', 'Coordinar entrega'] },
  { clave: 'externa', codigo: 'DEMO-101', titulo: 'Actividad de otra Estaca', tipo: 'Taller', estado: 'Planificada', inicio: 15, fin: 15, presupuesto: '150.00', lugar: 'Local de la otra Estaca', beneficiarios: 20, descripcion: 'Existe para demostrar que cada Estaca ve solo lo suyo.', otraEstaca: true, voluntarios: [], checklist: [] }
]

// Asistencia por actividad: [persona, estado].
export const ASISTENCIA: Record<string, [string, EstadoAsistencia][]> = {
  taller: [['lucia', 'Presente'], ['diego', 'Presente'], ['camila', 'Tarde'], ['mateo', 'Presente'], ['valeria', 'Presente'], ['sebastian', 'Ausente'], ['andrea', 'Presente'], ['fernanda', 'Justificado'], ['rodrigo', 'Presente'], ['gabriel', 'Presente']],
  jornada: [['lucia', 'Presente'], ['diego', 'Presente'], ['andrea', 'Presente'], ['rodrigo', 'Presente'], ['renata', 'Presente'], ['daniela', 'Tarde'], ['gabriel', 'Ausente'], ['tomas', 'Presente'], ['joaquin', 'Presente'], ['mateo', 'Tarde'], ['camila', 'Ausente'], ['valeria', 'Presente']],
  talentos: [['valeria', 'Presente'], ['gabriel', 'Presente'], ['fernanda', 'Presente'], ['tomas', 'Tarde'], ['lucia', 'Presente']]
}

export interface MovimientoDemo {
  tipo: 'Ingreso' | 'Egreso'; categoria: string; monto: string; dia: number
  descripcion: string; metodo: Metodo; actividad?: string; recibo?: string
}

export const MOVIMIENTOS: MovimientoDemo[] = [
  { tipo: 'Ingreso', categoria: 'Donación', monto: '500.00', dia: -40, descripcion: 'Donación de exmiembros del consejo', metodo: 'Transferencia Bancaria' },
  { tipo: 'Ingreso', categoria: 'Venta/Cuota', monto: '180.00', dia: -30, descripcion: 'Cuotas de inscripción del taller', metodo: 'Efectivo', actividad: 'taller' },
  { tipo: 'Ingreso', categoria: 'Evento Benéfico', monto: '320.00', dia: -10, descripcion: 'Venta de refrigerios en la jornada', metodo: 'Billetera Digital', actividad: 'jornada' },
  { tipo: 'Ingreso', categoria: 'Donación', monto: '250.00', dia: -3, descripcion: 'Aporte de un barrio para la noche de talentos', metodo: 'Efectivo', actividad: 'talentos' },
  { tipo: 'Egreso', categoria: 'Materiales', monto: '210.00', dia: -34, descripcion: 'Impresión de manuales del taller', metodo: 'Tarjeta', actividad: 'taller', recibo: 'B001-0001' },
  { tipo: 'Egreso', categoria: 'Alimentación', monto: '240.00', dia: -35, descripcion: 'Refrigerio para participantes', metodo: 'Efectivo', actividad: 'taller', recibo: 'B001-0002' },
  { tipo: 'Egreso', categoria: 'Servicios', monto: '90.00', dia: -35, descripcion: 'Sonido e iluminación', metodo: 'Transferencia Bancaria', actividad: 'taller', recibo: 'F001-0010' },
  { tipo: 'Egreso', categoria: 'Transporte', monto: '220.00', dia: -12, descripcion: 'Movilidad de voluntarios y materiales', metodo: 'Efectivo', actividad: 'jornada', recibo: 'B002-0004' },
  { tipo: 'Egreso', categoria: 'Materiales', monto: '180.00', dia: -13, descripcion: 'Pintura y brochas', metodo: 'Tarjeta', actividad: 'jornada', recibo: 'B002-0005' },
  { tipo: 'Egreso', categoria: 'Alimentación', monto: '130.00', dia: -12, descripcion: 'Almuerzo de voluntarios', metodo: 'Efectivo', actividad: 'jornada' },
  { tipo: 'Egreso', categoria: 'Equipos', monto: '120.00', dia: -1, descripcion: 'Alquiler de parlantes', metodo: 'Billetera Digital', actividad: 'talentos', recibo: 'F001-0021' },
  { tipo: 'Egreso', categoria: 'Servicios', monto: '60.00', dia: -8, descripcion: 'Impresiones generales del Centro', metodo: 'Efectivo' }
]

export const PROVEEDORES = [
  { clave: 'sonido', nombre: 'Sonido Arequipa Pro', contacto: 'Iván Torres', telefono: '900000101', categoria: 'Sonido e Iluminación', ruc: '20999999901', calificacion: 5, items: [['Equipo de sonido básico', '180.00', 'evento'], ['Iluminación LED', '120.00', 'evento']] },
  { clave: 'catering', nombre: 'Catering Sabor Andino', contacto: 'Rosa Meza', telefono: '900000102', categoria: 'Catering y Refrigerios', ruc: '20999999902', calificacion: 4, items: [['Refrigerio por persona', '6.50', 'persona'], ['Almuerzo por persona', '12.00', 'persona']] },
  { clave: 'transporte', nombre: 'Transportes El Misti', contacto: 'Julio Cutipa', telefono: '900000103', categoria: 'Transporte', ruc: '20999999903', calificacion: 4, items: [['Minivan 15 pasajeros', '150.00', 'día']] },
  { clave: 'imprenta', nombre: 'Imprenta Digital Sur', contacto: 'Karen Lazo', telefono: '900000104', categoria: 'Impresión y Merchandising', ruc: '20999999904', calificacion: 5, items: [['Afiche A3', '3.50', 'unidad'], ['Manual a color', '8.00', 'unidad']] }
] as const

export interface ReunionDemo {
  clave: string; titulo: string; tipo: string; dia: number; lugar: string
  lider: string; resumen: string | null; asistentes: string[]
}

export const REUNIONES: ReunionDemo[] = [
  { clave: 'r1', titulo: 'Comité de Actividades — planificación trimestral', tipo: 'Comité de Actividades', dia: -20, lugar: 'Centro de Estaca Paucarpata', lider: 'lucia', resumen: 'Se revisó el calendario del trimestre y se asignaron responsables por actividad.', asistentes: ['lucia', 'diego', 'valeria', 'rodrigo'] },
  { clave: 'r2', titulo: 'Presidencia JAS — seguimiento semanal', tipo: 'Presidencia JAS', dia: -7, lugar: 'Sala de presidencia', lider: 'lucia', resumen: 'Se evaluó la jornada de servicio y se definieron los pasos de la capacitación.', asistentes: ['lucia', 'rodrigo', 'andrea'] },
  { clave: 'r3', titulo: 'Consejo de Estaca — próxima reunión', tipo: 'Consejo de Estaca', dia: 3, lugar: 'Centro de Estaca Paucarpata', lider: 'lucia', resumen: null, asistentes: ['lucia', 'diego', 'valeria', 'andrea', 'rodrigo', 'renata'] }
]

export interface AcuerdoDemo {
  clave: string; reunion: string; texto: string; responsable: string
  plazo: number; estado: 'Pendiente' | 'En Progreso' | 'Cumplido'
  tarea?: { prioridad: 'Baja' | 'Media' | 'Alta' | 'Urgente'; estado: 'Pendiente' | 'En Progreso' | 'En Revisión' | 'Completada'; actividad?: string }
}

export const ACUERDOS: AcuerdoDemo[] = [
  { clave: 'a1', reunion: 'r1', texto: 'Cotizar transporte para la jornada de servicio', responsable: 'diego', plazo: -15, estado: 'Cumplido', tarea: { prioridad: 'Media', estado: 'Completada', actividad: 'jornada' } },
  { clave: 'a2', reunion: 'r1', texto: 'Preparar el presupuesto de la noche de talentos', responsable: 'rodrigo', plazo: -8, estado: 'Cumplido', tarea: { prioridad: 'Alta', estado: 'Completada', actividad: 'talentos' } },
  { clave: 'a3', reunion: 'r2', texto: 'Solicitar el permiso del local para primeros auxilios', responsable: 'lucia', plazo: 2, estado: 'En Progreso', tarea: { prioridad: 'Alta', estado: 'En Progreso', actividad: 'auxilios' } },
  { clave: 'a4', reunion: 'r2', texto: 'Difundir la colecta de útiles en redes sociales', responsable: 'valeria', plazo: 10, estado: 'Pendiente', tarea: { prioridad: 'Media', estado: 'Pendiente', actividad: 'colecta' } },
  { clave: 'a5', reunion: 'r2', texto: 'Revisar la rendición de cuentas de la jornada', responsable: 'rodrigo', plazo: 5, estado: 'Pendiente' }
]

export const USUARIOS: { rol: RolDemo; nombre: string; estaca: boolean; persona?: string }[] = [
  { rol: 'admin', nombre: 'Demo Administrador', estaca: false },
  { rol: 'presidenta', nombre: 'Demo Presidenta', estaca: false },
  { rol: 'secretaria', nombre: 'Demo Secretaria', estaca: false },
  { rol: 'direccion', nombre: 'Demo Dirección', estaca: false },
  { rol: 'coordinador', nombre: 'Demo Coordinador', estaca: true },
  { rol: 'voluntario', nombre: 'Demo Voluntario', estaca: true, persona: 'diego' },
  { rol: 'lectura', nombre: 'Demo Solo Lectura', estaca: true }
]

export const correoDemo = (rol: RolDemo) => `demo.${rol}@demo.sigjas.test`
