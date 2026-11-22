import type { AccionChat } from './chat'

// Conocimiento del sistema que Jasito puede usar para orientar. Está aquí, versionado y probado, en vez de dejarlo a la
// memoria del modelo: así no inventa pantallas. Solo describe lo que el sistema hace hoy. Si cambia una pantalla, se
// actualiza aquí (hay una prueba que comprueba que cada ruta citada exista en el menú del frontend).
export interface SeccionGuia {
  id: string
  titulo: string
  // Pantalla del sistema; null si la sección no tiene una propia.
  ruta: string | null
  // Raíces de palabras (sin tildes, en minúsculas) que activan la sección cuando aparecen en la pregunta.
  palabras: string[]
  texto: string
}

export const RESUMEN_SISTEMA = `El SIG Centro JAS es el sistema de información del Centro JAS de Arequipa. El menú lateral agrupa: Personas ` +
  `(Participantes, Voluntarios, Presidencia), Actividades (Actividades, Asistencia), Gestión (Reuniones, Tareas, Seguimiento, Proveedores), ` +
  `Finanzas, Administración (Usuarios, Estructura, Privacidad, Auditoría, Integraciones) y Reportes. Cada rol ve solo lo que le corresponde.`

export const GUIA: readonly SeccionGuia[] = [
  { id: 'reuniones', titulo: 'Reuniones y acuerdos', ruta: '/reuniones', palabras: ['reunion', 'acta', 'minuta', 'secretari', 'acuerdo', 'agenda'],
    texto: 'En Reuniones se programan las reuniones de la Presidencia, se registran sus asistentes, quién preside, el resumen y los acuerdos ' +
      '(cada acuerdo tiene texto, responsable de la Presidencia, plazo y estado: Pendiente, En Progreso, Cumplido o Cancelado). ' +
      'Para que la IA ayude: en la tarjeta de la reunión se pulsa el botón ✨ (analizar notas), se pegan las notas en texto plano y la IA propone ' +
      'un borrador de acuerdos. Nada se guarda hasta que la persona lo revisa y confirma.' },
  { id: 'analizar', titulo: 'Analizar las notas de una reunión con IA', ruta: '/reuniones',
    palabras: ['analiz', 'notas', 'texto plano', 'borrador', 'pegar', 'ia '],
    texto: 'Desde Reuniones, el botón ✨ de la tarjeta de la reunión abre el análisis de notas. Se pegan las notas tal como las escribió la secretaria; ' +
      'Jasito propone los acuerdos con responsable y plazo. Los casos dudosos (varios posibles responsables, fecha poco clara) se marcan para revisar. ' +
      'Se pueden editar, quitar o aceptar, y al confirmar se crean los acuerdos. Hay un límite diario de análisis por usuario.' },
  { id: 'seguimiento', titulo: 'Seguimiento semanal de acuerdos', ruta: '/seguimiento',
    palabras: ['seguimiento', 'record', 'pendient', 'venc', 'plazo', 'cumpl', 'atras', 'semana', 'verific', 'reportar', 'reportad', 'rechaz', 'evaluable'],
    texto: 'Seguimiento muestra los acuerdos abiertos ordenados por urgencia: vencidos, vencen hoy, vencen en 2 días o menos, y pendientes sin fecha cercana. ' +
      'Cada recordatorio trae un mensaje listo y marca los que son tuyos. Cuando terminas un acuerdo lo REPORTAS como hecho; todavía no cuenta como cumplido: ' +
      'presidencia (presidenta, vicepresidente o administración) lo VERIFICA, y nadie verifica su propio acuerdo. Si presidencia no lo acepta, lo rechaza con un motivo y vuelve a En progreso. ' +
      'También resume el cumplimiento de las últimas reuniones: el porcentaje son los acuerdos verificados sobre los evaluables ' +
      '(los que ya vencieron o ya se reportaron; los cancelados y los que aún no vencen no cuentan). Se calcula al abrir la pantalla.' },
  { id: 'tareas', titulo: 'Tareas', ruta: '/tareas', palabras: ['tarea', 'trello', 'kanban', 'asignar'],
    texto: 'En Tareas se crean y actualizan las tareas del Centro y se pueden sincronizar con Trello. Si Trello no está configurado, el sistema lo avisa ' +
      'y la tarea queda guardada igual.' },
  { id: 'actividades', titulo: 'Actividades', ruta: '/actividades', palabras: ['actividad', 'plan', 'checklist', 'evento'],
    texto: 'En Planes de Actividades se crean las actividades del Centro con asignaciones, lista de verificación (checklist), estado y presupuesto derivado.' },
  { id: 'asistencia', titulo: 'Asistencia', ruta: '/asistencia', palabras: ['asistencia', 'asistio', 'asistieron', 'confirmad', 'sesion', 'lista de'],
    texto: 'En Asistencia se registran, por sesión, los participantes confirmados y los que asistieron realmente, con historial y listados.' },
  { id: 'personas', titulo: 'Participantes y voluntarios', ruta: '/participantes', palabras: ['participante', 'voluntari', 'persona', 'padron', 'duplicad', 'joven'],
    texto: 'Participantes y Voluntarios son el padrón de personas del Centro (búsqueda, alta, edición y aviso de posibles duplicados). ' +
      'El alcance depende de la Estaca del usuario. El documento de identidad solo lo gestiona la Presidencia y está protegido.' },
  { id: 'presidencia', titulo: 'Presidencia del Centro JAS', ruta: '/comite', palabras: ['presidencia', 'comite', 'cargo', 'directiva', 'presidenta'],
    texto: 'Presidencia del Centro JAS lista a los integrantes de la Presidencia y sus cargos. Solo el administrador y la presidenta pueden modificarlos. ' +
      'Los responsables de los acuerdos y los asistentes a reuniones se eligen entre estos integrantes.' },
  { id: 'finanzas', titulo: 'Finanzas', ruta: '/finanzas', palabras: ['finanza', 'presupuesto', 'caja', 'gasto', 'dinero', 'movimiento', 'matriz', 'desembolso'],
    texto: 'Finanzas tiene cuatro pestañas: Solicitud de Presupuestos, Historial y Auditoría, Movimientos de Caja y Matriz Presupuestal. ' +
      'La operan los roles de Centro; autorizar un desembolso lo hacen solo el administrador y la presidenta.' },
  { id: 'proveedores', titulo: 'Proveedores', ruta: '/proveedores', palabras: ['proveedor', 'cotizacion', 'compra'],
    texto: 'En Proveedores se administran los proveedores del Centro y sus cotizaciones. Lo operan los roles de Centro.' },
  { id: 'reportes', titulo: 'Reportes', ruta: '/reportes', palabras: ['reporte', 'informe', 'exportar', 'csv', 'pdf'],
    texto: 'En Reportes se generan y consultan los reportes guardados del Centro.' },
  { id: 'usuarios', titulo: 'Usuarios y roles', ruta: '/usuarios', palabras: ['usuario', 'roles', ' rol ', 'permiso', 'contrasena', 'acceso', 'cuenta'],
    texto: 'Usuarios (solo administrador y presidenta) crea cuentas y asigna roles: administrador, presidenta, vicepresidente, coordinador, voluntario y solo lectura. ' +
      'Cada usuario puede cambiar su contraseña desde Mi perfil.' },
  { id: 'privacidad', titulo: 'Privacidad y datos personales', ruta: '/privacidad', palabras: ['privacidad', 'arco', 'consentimiento', 'datos personales', 'ley 29733'],
    texto: 'Privacidad gestiona los consentimientos y las solicitudes de derechos ARCO (acceso, rectificación, cancelación y oposición) con plazos, ' +
      'en cumplimiento de la Ley 29733.' },
  { id: 'auditoria', titulo: 'Auditoría', ruta: '/auditoria', palabras: ['auditoria', 'bitacora', 'quien cambio', 'historial de cambios'],
    texto: 'Auditoría (solo administrador y presidenta) muestra quién hizo qué y cuándo: inicios de sesión, cambios de personas y usuarios, análisis de la IA.' },
  { id: 'estructura', titulo: 'Estructura y catálogos', ruta: '/estructura', palabras: ['estaca', 'barrio', 'catalogo', 'estructura'],
    texto: 'Estructura administra las Estacas y barrios, los catálogos (listas editables) y los cargos. Solo administrador y presidenta.' },
  { id: 'integraciones', titulo: 'Integraciones', ruta: '/integraciones', palabras: ['integracion', 'google', 'calendar', 'calendario', 'whatsapp', 'correo'],
    texto: 'Integraciones agrupa las conexiones con servicios externos (Trello y Google Calendar). El envío automático de recordatorios por correo o WhatsApp ' +
      'todavía no está disponible: hoy los recordatorios se ven en el sistema.' },
  { id: 'dashboard', titulo: 'Dashboard', ruta: '/dashboard', palabras: ['dashboard', 'tablero', 'resumen general', 'indicador', 'kpi', 'estadistica'],
    texto: 'El Dashboard muestra los indicadores generales del Centro para el personal.' },
  { id: 'jasito', titulo: 'Jasito, el asistente', ruta: null, palabras: ['jasito', 'asistente', 'quien eres', 'que haces', 'que puedes', 'ayuda', 'chat'],
    texto: 'Jasito es el asistente del sistema. Responde dudas de uso, resume los acuerdos pendientes y los recordatorios del usuario y lleva a la pantalla correcta. ' +
      'No modifica datos: crear o cambiar acuerdos se hace en Reuniones, con confirmación de una persona. Tiene un límite diario de mensajes con IA; ' +
      'al agotarlo sigue respondiendo con información básica.' }
]

const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Secciones más relevantes para la pregunta (de mayor a menor coincidencia). Vacío si nada coincide. */
export function seleccionarSecciones(mensaje: string, maximo = 3): SeccionGuia[] {
  const texto = ` ${normalizar(mensaje)} `
  return GUIA.map((s) => ({ s, puntaje: s.palabras.filter((p) => texto.includes(p)).length }))
    .filter((x) => x.puntaje > 0).sort((a, b) => b.puntaje - a.puntaje).slice(0, maximo).map((x) => x.s)
}

/** Atajos de navegación de las secciones usadas. Solo rutas de la guía, sin repetir. */
export function accionesDe(secciones: readonly SeccionGuia[]): AccionChat[] {
  const vistas = new Set<string>()
  return secciones.flatMap((s) => {
    if (!s.ruta || vistas.has(s.ruta)) return []
    vistas.add(s.ruta)
    return [{ texto: `Ir a ${s.titulo}`, ruta: s.ruta }]
  })
}
