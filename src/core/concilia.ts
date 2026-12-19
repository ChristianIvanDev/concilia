import type { Movimiento } from './banco';
import type { Cfdi } from './cfdi';
import { diasEntre, sumarMeses } from './fechas';

/**
 * Qué movimiento del banco corresponde a qué CFDI. Cada CFDI se vuelve uno o varios «esperados»: el
 * dinero que debería verse en el estado de cuenta, con su signo desde tu cuenta.
 *
 * - Ingreso PUE: el total, el día de la factura (se paga en una sola exhibición).
 * - Ingreso PPD: lo que quede sin cubrir por sus complementos de pago.
 * - Complemento de pago (tipo P): cada pago, en su FechaPago.
 * - Egreso (nota de crédito): el total con el signo contrario; suele restarse a otra factura.
 */

export type Clase = 'pue' | 'ppd' | 'pago' | 'nota';

export interface Esperado {
  id: string;
  cfdi: Cfdi;
  clase: Clase;
  fecha: string;
  /** Positivo: debería entrar a tu cuenta; negativo: debería salir. */
  monto: number;
  emitida: boolean;
  contraparte: { rfc: string; nombre: string };
  etiqueta: string;
}

export interface Puntos {
  total: number;
  /** Sin tope, para desempatar. */
  bruto: number;
  dias: number;
  motivos: string[];
}

export type EstadoPar = 'conciliado' | 'sugerido' | 'manual';

export interface Par {
  movimiento: number;
  esperados: string[];
  puntos: number;
  estado: EstadoPar;
  motivos: string[];
}

export interface Aviso {
  nivel: 'error' | 'alerta' | 'info';
  texto: string;
  movimiento?: number;
  esperado?: string;
}

export interface Resultado {
  esperados: Esperado[];
  pares: Par[];
  movimientosSinPar: number[];
  pendientes: Esperado[];
  avisos: Aviso[];
  periodo: { inicio: string; fin: string } | null;
  resumen: { movimientos: number; conciliados: number; sugeridos: number; sinPar: number; pendientes: number; montoConciliado: number; montoSinPar: number };
}

export interface Decisiones {
  /** Pares que fijó la persona; se respetan antes que todo. */
  manuales: { movimiento: number; esperados: string[] }[];
  /** «movimiento|esperado» que la persona descartó. */
  rechazos: string[];
}

export const UMBRAL_CONCILIADO = 75;
export const UMBRAL_SUGERIDO = 55;
const VENTANA_ANTES = 5;
const VENTANA_DESPUES = 60;

const centavos = (x: number) => Math.round(x * 100) / 100;
const pesos = (x: number) => x.toLocaleString('es-MX', { style: 'currency', currency: 'MXN' });

const VACIAS = new Set(['sa', 'de', 'cv', 'rl', 's', 'c', 'v', 'sapi', 'sab', 'sc', 'ac', 'la', 'el', 'los', 'las', 'del', 'y', 'e', 'en', 'para', 'mexico', 'sociedad', 'anonima', 'variable', 'capital', 'civil', 'spei', 'pago', 'deposito', 'transferencia', 'traspaso', 'recibido', 'enviado', 'ref', 'cliente', 'proveedor']);

export function palabras(s: string): string[] {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ]+/g, ' ')
    .split(' ')
    .filter((w) => w.length >= 3 && !VACIAS.has(w));
}

/** Casi la misma palabra: tolera un error de captura. */
function casiIgual(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1 || Math.min(a.length, b.length) < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const resto = (x: string, y: string) => x === y;
  // Una letra cambiada, de más, de menos, o dos letras vecinas al revés (XOCHILT y XOCHITL)
  return (
    resto(a.slice(i + 1), b.slice(i + 1)) ||
    resto(a.slice(i + 1), b.slice(i)) ||
    resto(a.slice(i), b.slice(i + 1)) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && resto(a.slice(i + 2), b.slice(i + 2)))
  );
}

/** Qué tanto el texto del banco nombra a la contraparte, del 0 al 1. */
export function parecido(nombre: string, texto: string): number {
  const n = [...new Set(palabras(nombre))];
  if (!n.length) return 0;
  const t = palabras(texto);
  const hallados = n.filter((w) => t.some((x) => casiIgual(w, x) || (w.length >= 6 && x.startsWith(w.slice(0, 6)))));
  return hallados.length / n.length;
}

export function esperadosDe(cfdis: Cfdi[], rfc: string): { esperados: Esperado[]; ajenos: Cfdi[] } {
  const esperados: Esperado[] = [];
  const ajenos: Cfdi[] = [];
  // Lo pagado de cada PPD según sus complementos
  // Lo que queda de cada PPD: el saldo insoluto de su parcialidad más reciente, porque el complemento
  // lo declara aunque falten los complementos anteriores; sin complementos, el total.
  const saldo = new Map<string, { parcialidad: number; saldo: number }>();
  for (const c of cfdis)
    if (c.tipo === 'P')
      for (const p of c.pagos)
        for (const d of p.documentos) if (d.parcialidad >= (saldo.get(d.uuid)?.parcialidad ?? 0)) saldo.set(d.uuid, { parcialidad: d.parcialidad, saldo: d.saldoInsoluto });

  for (const c of cfdis) {
    const emitida = c.emisor.rfc === rfc;
    if (!emitida && c.receptor.rfc !== rfc) {
      ajenos.push(c);
      continue;
    }
    const signo = emitida ? 1 : -1;
    const contraparte = emitida ? c.receptor : c.emisor;
    const base = { cfdi: c, emitida, contraparte };
    const nombre = c.serieFolio || c.uuid.slice(0, 8);
    if (c.tipo === 'I') {
      if (c.metodo === 'PPD') {
        const resta = centavos(saldo.get(c.uuid)?.saldo ?? c.total);
        if (resta > 0.01) esperados.push({ ...base, id: c.uuid, clase: 'ppd', fecha: c.fecha, monto: signo * resta, etiqueta: `Factura ${nombre} (PPD)` });
      } else esperados.push({ ...base, id: c.uuid, clase: 'pue', fecha: c.fecha, monto: signo * c.total, etiqueta: `Factura ${nombre}` });
    } else if (c.tipo === 'E') esperados.push({ ...base, id: c.uuid, clase: 'nota', fecha: c.fecha, monto: -signo * c.total, etiqueta: `Nota de crédito ${nombre}` });
    else if (c.tipo === 'P')
      c.pagos.forEach((p, i) => esperados.push({ ...base, id: `${c.uuid}#${i + 1}`, clase: 'pago', fecha: p.fecha, monto: signo * p.monto, etiqueta: `Complemento ${nombre}${c.pagos.length > 1 ? `, pago ${i + 1}` : ''}` }));
  }
  return { esperados, ajenos };
}

function puntosTexto(m: Movimiento, e: Esperado): { puntos: number; motivos: string[] } {
  const texto = `${m.descripcion} ${m.referencia}`;
  const motivos: string[] = [];
  let puntos = 0;
  const p = parecido(e.contraparte.nombre, texto);
  if (p > 0) {
    puntos += Math.round(20 * p);
    motivos.push(p >= 0.99 ? 'El nombre coincide' : 'Parte del nombre coincide');
  }
  const t = texto.toUpperCase();
  if (e.contraparte.rfc.length >= 12 && t.includes(e.contraparte.rfc)) {
    puntos += 15;
    motivos.push('Trae el RFC');
  }
  const folio = e.cfdi.serieFolio.toUpperCase();
  if ((folio.length >= 3 && new RegExp(`(^|[^A-Z0-9])${folio.replace(/[^A-Z0-9]/g, '')}([^A-Z0-9]|$)`).test(t.replace(/([A-Z])[\s-]+(?=\d)/g, '$1'))) || t.includes(e.cfdi.uuid.slice(0, 8))) {
    puntos += 15;
    motivos.push(`Trae el folio ${e.cfdi.serieFolio || e.cfdi.uuid.slice(0, 8)}`);
  }
  return { puntos, motivos };
}

function puntosFecha(dias: number): number {
  if (dias < -VENTANA_ANTES || dias > VENTANA_DESPUES) return -1;
  if (dias <= 3) return 25;
  return Math.round(25 - ((dias - 3) * 20) / (VENTANA_DESPUES - 3));
}

const textoDias = (d: number) => (d === 0 ? 'El mismo día' : d > 0 ? `${d} ${d === 1 ? 'día' : 'días'} después` : `${-d} ${d === -1 ? 'día' : 'días'} antes`);

/** Puntos de un movimiento contra un esperado, o null si no pueden ser el mismo dinero. */
export function puntuar(m: Movimiento, e: Esperado): Puntos | null {
  if (Math.sign(m.monto) !== Math.sign(e.monto)) return null;
  const dif = centavos(Math.abs(Math.abs(m.monto) - Math.abs(e.monto)));
  let pm: number;
  const motivos: string[] = [];
  if (dif <= 0.01) {
    pm = 60;
    motivos.push('Monto exacto');
  } else if (dif <= 1) {
    pm = 50;
    motivos.push(`Monto con ${pesos(dif)} de diferencia`);
  } else if (dif <= Math.max(5, Math.abs(e.monto) * 0.003)) {
    pm = 30;
    motivos.push(`Monto con ${pesos(dif)} de diferencia`);
  } else return null;
  const dias = diasEntre(e.fecha, m.fecha);
  const pf = puntosFecha(dias);
  if (pf < 0) return null;
  motivos.push(textoDias(dias));
  const t = puntosTexto(m, e);
  const bruto = pm + pf + t.puntos;
  // Un monto que no cuadra al centavo y sin nada en el texto que lo respalde nunca se concilia solo.
  const tope = dif > 0.01 && t.puntos === 0 ? UMBRAL_CONCILIADO - 1 : 100;
  return { total: Math.min(tope, bruto), bruto, dias, motivos: [...motivos, ...t.motivos] };
}

/** Combinaciones de 2 a 4 esperados de la misma contraparte cuya suma da el movimiento (con notas restando). */
function combinar(m: Movimiento, libres: Esperado[]): { ids: string[]; puntos: number; motivos: string[] } | null {
  const cand = libres
    .map((e) => ({ e, dias: diasEntre(e.fecha, m.fecha), t: puntosTexto(m, e) }))
    .filter((x) => x.t.puntos > 0 && x.dias >= -VENTANA_ANTES && x.dias <= VENTANA_DESPUES)
    .sort((a, b) => Math.abs(a.dias) - Math.abs(b.dias))
    .slice(0, 10);
  let mejor: { ids: string[]; puntos: number; motivos: string[] } | null = null;
  const objetivo = Math.round(m.monto * 100);
  const probar = (desde: number, elegidos: typeof cand, suma: number) => {
    if (elegidos.length >= 2 && suma === objetivo) {
      const texto = Math.max(...elegidos.map((x) => x.t.puntos));
      const fecha = Math.round(elegidos.reduce((a, x) => a + Math.max(0, puntosFecha(x.dias)), 0) / elegidos.length);
      const puntos = Math.min(100, 50 + fecha + texto);
      if (!mejor || puntos > mejor.puntos)
        mejor = { ids: elegidos.map((x) => x.e.id), puntos, motivos: [`La suma de ${elegidos.length} comprobantes da el monto exacto`, ...new Set(elegidos.flatMap((x) => x.t.motivos))] };
    }
    if (elegidos.length === 4) return;
    for (let i = desde; i < cand.length; i++) probar(i + 1, [...elegidos, cand[i]], suma + Math.round(cand[i].e.monto * 100));
  };
  probar(0, [], 0);
  return mejor;
}

export function conciliar(movimientos: Movimiento[], cfdis: Cfdi[], rfc: string, decisiones: Decisiones = { manuales: [], rechazos: [] }): Resultado {
  const { esperados, ajenos } = esperadosDe(cfdis, rfc);
  const porId = new Map(esperados.map((e) => [e.id, e]));
  const rechazos = new Set(decisiones.rechazos);
  const movUsado = new Set<number>();
  const espUsado = new Set<string>();
  const pares: Par[] = [];
  const avisos: Aviso[] = [];

  for (const d of decisiones.manuales) {
    const ids = d.esperados.filter((id) => porId.has(id) && !espUsado.has(id));
    if (!ids.length || movUsado.has(d.movimiento) || !movimientos[d.movimiento]) continue;
    movUsado.add(d.movimiento);
    ids.forEach((id) => espUsado.add(id));
    const suma = centavos(ids.reduce((a, id) => a + porId.get(id)!.monto, 0));
    const dif = centavos(movimientos[d.movimiento].monto - suma);
    pares.push({ movimiento: d.movimiento, esperados: ids, puntos: 100, estado: 'manual', motivos: ['Lo emparejaste tú', ...(Math.abs(dif) > 0.01 ? [`Diferencia de ${pesos(dif)}`] : [])] });
  }

  // Uno a uno: todos los pares posibles, del más probable al menos.
  const candidatos: { m: number; e: string; p: Puntos }[] = [];
  for (const m of movimientos) {
    if (movUsado.has(m.id)) continue;
    for (const e of esperados) {
      if (espUsado.has(e.id) || rechazos.has(`${m.id}|${e.id}`)) continue;
      const p = puntuar(m, e);
      if (p && p.total >= UMBRAL_SUGERIDO) candidatos.push({ m: m.id, e: e.id, p });
    }
  }
  candidatos.sort((a, b) => b.p.bruto - a.p.bruto || Math.abs(a.p.dias) - Math.abs(b.p.dias) || a.m - b.m);
  for (const c of candidatos) {
    if (movUsado.has(c.m) || espUsado.has(c.e)) continue;
    movUsado.add(c.m);
    espUsado.add(c.e);
    pares.push({ movimiento: c.m, esperados: [c.e], puntos: c.p.total, estado: c.p.total >= UMBRAL_CONCILIADO ? 'conciliado' : 'sugerido', motivos: c.p.motivos });
  }

  // Un movimiento que paga varias facturas (o una factura menos su nota de crédito).
  for (const m of movimientos) {
    if (movUsado.has(m.id)) continue;
    const libres = esperados.filter((e) => !espUsado.has(e.id) && !rechazos.has(`${m.id}|${e.id}`));
    const c = combinar(m, libres);
    if (!c) continue;
    movUsado.add(m.id);
    c.ids.forEach((id) => espUsado.add(id));
    pares.push({ movimiento: m.id, esperados: c.ids, puntos: c.puntos, estado: c.puntos >= UMBRAL_CONCILIADO ? 'conciliado' : 'sugerido', motivos: c.motivos });
  }
  pares.sort((a, b) => a.movimiento - b.movimiento);

  const fechas = movimientos.map((m) => m.fecha).sort();
  const periodo = fechas.length ? { inicio: fechas[0], fin: fechas[fechas.length - 1] } : null;
  const enPeriodo = (f: string) => !!periodo && f >= periodo.inicio && f <= periodo.fin;
  const pendientes = esperados.filter((e) => !espUsado.has(e.id) && (enPeriodo(e.fecha) || (e.clase === 'ppd' && !!periodo && e.fecha <= periodo.fin)));
  const movimientosSinPar = movimientos.filter((m) => !movUsado.has(m.id)).map((m) => m.id);

  // Avisos con fundamento o consecuencia práctica
  for (const p of pares)
    for (const id of p.esperados) {
      const e = porId.get(id)!;
      if (e.clase !== 'ppd') continue;
      const mov = movimientos[p.movimiento];
      const limite = `${sumarMeses(mov.fecha.slice(0, 7) + '-01', 1).slice(0, 8)}05`;
      avisos.push({
        nivel: 'alerta',
        movimiento: p.movimiento,
        esperado: id,
        texto: e.emitida
          ? `${e.etiqueta} se cobró el ${mov.fecha} y no hay complemento de pago: se emite a más tardar el quinto día natural del mes siguiente (${limite}).`
          : `${e.etiqueta} se pagó el ${mov.fecha} y no hay complemento de pago: pídeselo a ${e.contraparte.nombre || e.contraparte.rfc}; sin él no acreditas el IVA.`,
      });
    }
  for (const e of pendientes) {
    if (e.clase === 'pue')
      avisos.push({ nivel: 'alerta', esperado: e.id, texto: `${e.etiqueta} (${pesos(Math.abs(e.monto))}) es PUE y no aparece ${e.emitida ? 'cobrada' : 'pagada'} en el estado de cuenta: si no se pagó en el mes, debió emitirse como PPD.` });
    else if (e.clase === 'ppd') avisos.push({ nivel: 'info', esperado: e.id, texto: `${e.etiqueta}: quedan ${pesos(Math.abs(e.monto))} por ${e.emitida ? 'cobrar' : 'pagar'}.` });
    else if (e.clase === 'pago') avisos.push({ nivel: 'alerta', esperado: e.id, texto: `${e.etiqueta} declara un pago de ${pesos(Math.abs(e.monto))} el ${e.fecha} que no aparece en el estado de cuenta.` });
  }
  for (const id of movimientosSinPar) {
    const m = movimientos[id];
    avisos.push({ nivel: m.monto > 0 ? 'alerta' : 'info', movimiento: id, texto: m.monto > 0 ? `Depósito de ${pesos(m.monto)} del ${m.fecha} sin factura: si es un ingreso, falta emitir su CFDI.` : `Cargo de ${pesos(-m.monto)} del ${m.fecha} sin factura: revisa si tienes su CFDI.` });
  }
  if (ajenos.length) avisos.push({ nivel: 'info', texto: `${ajenos.length} ${ajenos.length === 1 ? 'CFDI no tiene' : 'CFDI no tienen'} tu RFC (${rfc}) como emisor ni receptor y no se usaron.` });

  const sum = (ids: number[]) => centavos(ids.reduce((a, i) => a + Math.abs(movimientos[i].monto), 0));
  return {
    esperados,
    pares,
    movimientosSinPar,
    pendientes,
    avisos,
    periodo,
    resumen: {
      movimientos: movimientos.length,
      conciliados: pares.filter((p) => p.estado !== 'sugerido').length,
      sugeridos: pares.filter((p) => p.estado === 'sugerido').length,
      sinPar: movimientosSinPar.length,
      pendientes: pendientes.length,
      montoConciliado: sum(pares.filter((p) => p.estado !== 'sugerido').map((p) => p.movimiento)),
      montoSinPar: sum(movimientosSinPar),
    },
  };
}
