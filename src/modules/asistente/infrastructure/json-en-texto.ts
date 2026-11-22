// Saca el objeto JSON de la respuesta de un modelo que lo entregó dentro de texto (con o sin bloque ``` de código).
// Devuelve undefined si no hay un JSON legible: quien lo llama decide qué hacer.
export function extraerJson(texto: string): unknown {
  const sinCercas = texto.replace(/```(?:json)?/gi, '')
  const inicio = sinCercas.indexOf('{')
  const fin = sinCercas.lastIndexOf('}')
  if (inicio < 0 || fin <= inicio) return undefined
  try {
    return JSON.parse(sinCercas.slice(inicio, fin + 1))
  } catch {
    return undefined
  }
}
