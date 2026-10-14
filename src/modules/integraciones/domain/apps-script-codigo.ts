import { NOMBRE_SISTEMA } from './integracion'

// Código.gs que el usuario pega en su hoja de Google Sheets. La clave compartida impide que cualquiera
// con la URL del Web App escriba en la hoja; el script no expone datos por GET y recibe solo datos minimizados.
export function codigoAppsScript(clave: string): string {
  return `/**
 * ${NOMBRE_SISTEMA.toUpperCase()} - Google Apps Script (Code.gs)
 *
 * 1. Abre una hoja nueva en https://sheets.new
 * 2. Extensiones > Apps Script: borra el código y pega este archivo completo.
 * 3. Guarda y ejecuta "inicializarSistema()" una vez.
 * 4. Implementar > Nueva implementación > Aplicación web:
 *      Ejecutar como: Yo   |   Quién tiene acceso: Cualquier usuario
 * 5. Copia la URL generada y pégala en ${NOMBRE_SISTEMA} (Integraciones > Apps Script).
 *
 * No compartas este archivo: contiene la clave de sincronización.
 */
const CLAVE_SINCRONIZACION = '${clave}';

const HOJAS = {
  voluntarios: { nombre: 'Voluntarios', color: '#1e293b',
    columnas: ['ID', 'Nombre', 'Área', 'Rol', 'Estado', 'Habilidades', 'Disponibilidad'] },
  actividades: { nombre: 'Planes_Actividades', color: '#2563eb',
    columnas: ['Código', 'Título', 'Tipo', 'Inicio', 'Fin', 'Lugar', 'Estado', 'Presupuesto', 'Gasto real', 'Beneficiarios'] },
  finanzas: { nombre: 'Finanzas_Reporte', color: '#7c3aed',
    columnas: ['ID', 'Tipo', 'Categoría', 'Monto', 'Fecha', 'Descripción', 'Actividad', 'Método de pago', 'Comprobante'] }
};

function onOpen() {
  SpreadsheetApp.getUi().createMenu('${NOMBRE_SISTEMA}')
    .addItem('Inicializar hojas', 'inicializarSistema')
    .addItem('Balance financiero', 'generarReporteFinanzas')
    .addToUi();
}

function obtenerHoja_(ss, definicion) {
  const hoja = ss.getSheetByName(definicion.nombre) || ss.insertSheet(definicion.nombre);
  hoja.getRange(1, 1, 1, definicion.columnas.length).setValues([definicion.columnas])
    .setBackground(definicion.color).setFontColor('#ffffff').setFontWeight('bold');
  hoja.setFrozenRows(1);
  return hoja;
}

function inicializarSistema() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HOJAS).forEach(function (k) { obtenerHoja_(ss, HOJAS[k]); });
  ss.toast('Hojas de ${NOMBRE_SISTEMA} listas', 'Listo', 5);
}

function responder_(objeto) {
  return ContentService.createTextOutput(JSON.stringify(objeto)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return responder_({ status: 'ok', message: '${NOMBRE_SISTEMA} - Apps Script activo' });
}

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    if (payload.clave !== CLAVE_SINCRONIZACION) return responder_({ status: 'error', message: 'Clave inválida' });
    if (payload.accion !== 'syncAll') return responder_({ status: 'error', message: 'Acción desconocida' });
    volcar_(SpreadsheetApp.getActiveSpreadsheet(), payload.datos || {});
    return responder_({ status: 'success', message: 'Datos sincronizados' });
  } catch (error) {
    return responder_({ status: 'error', message: String(error) });
  }
}

function volcar_(ss, datos) {
  Object.keys(HOJAS).forEach(function (k) {
    const filas = datos[k];
    if (!filas) return;
    const definicion = HOJAS[k];
    const hoja = obtenerHoja_(ss, definicion);
    const ultima = hoja.getLastRow();
    if (ultima > 1) hoja.getRange(2, 1, ultima - 1, definicion.columnas.length).clearContent();
    if (filas.length === 0) return;
    const valores = filas.map(function (fila) {
      return definicion.columnas.map(function (_, i) {
        const v = fila[i];
        return Array.isArray(v) ? v.join(', ') : (v === null || v === undefined ? '' : v);
      });
    });
    hoja.getRange(2, 1, valores.length, definicion.columnas.length).setValues(valores);
  });
}

function generarReporteFinanzas() {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(HOJAS.finanzas.nombre);
  if (!hoja || hoja.getLastRow() <= 1) {
    SpreadsheetApp.getUi().alert('No hay movimientos financieros sincronizados.');
    return;
  }
  const filas = hoja.getRange(2, 2, hoja.getLastRow() - 1, 3).getValues();
  let ingresos = 0;
  let egresos = 0;
  filas.forEach(function (f) {
    const monto = Number(f[2]) || 0;
    if (f[0] === 'Ingreso') ingresos += monto;
    else if (f[0] === 'Egreso') egresos += monto;
  });
  SpreadsheetApp.getUi().alert('Ingresos: S/ ' + ingresos.toFixed(2) + '\\nEgresos: S/ ' + egresos.toFixed(2) +
    '\\nBalance: S/ ' + (ingresos - egresos).toFixed(2));
}
`
}
