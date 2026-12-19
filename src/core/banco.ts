/** Estado de cuenta: CSV de cualquier banco (con columnas que se detectan o se eligen) u OFX. */
import { leerCsv } from './csv';

export interface Movimiento {
  id: number;
  fecha: string;
  descripcion: string;
  referencia: string;
  /** Positivo si entra dinero (abono), negativo si sale (cargo). */
  monto: number;
}

export interface Columnas {
  fecha: number;
  descripcion: number;
  referencia: number;
  cargo: number;
  abono: number;
  /** Una sola columna con signo, si el banco no separa cargos y abonos. */
  monto: number;
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

const NOMBRES: Record<keyof Columnas, RegExp> = {
  fecha: /^(fecha|fecha de operacion|fecha operacion|fecha movimiento|dia|date)$/,
  descripcion: /^(descripcion|concepto|detalle|descripcion del movimiento|movimiento|leyenda|description|memo)$/,
  referencia: /^(referencia|ref|referencia numerica|folio|clave de rastreo|rastreo|reference)$/,
  cargo: /^(cargo|cargos|retiro|retiros|debe|debito|salida|salidas|withdrawal|debit)$/,
  abono: /^(abono|abonos|deposito|depositos|haber|credito|entrada|entradas|deposit|credit)$/,
  monto: /^(monto|importe|cantidad|amount)$/,
};

export function detectarColumnas(encabezado: string[]): Columnas {
  const h = encabezado.map(norm);
  const busca = (k: keyof Columnas) => h.findIndex((x) => NOMBRES[k].test(x));
  return { fecha: busca('fecha'), descripcion: busca('descripcion'), referencia: busca('referencia'), cargo: busca('cargo'), abono: busca('abono'), monto: busca('monto') };
}

const MESES: Record<string, number> = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, set: 9, oct: 10, nov: 11, dic: 12, jan: 1, apr: 4, aug: 8, dec: 12 };

/** Fechas como las escriben los bancos: 15/10/2026, 15-10-26, 2026-10-15, 15/OCT/2026, 15 oct 2026. */
export function leerFecha(s: string): string | null {
  const t = norm(s).replace(/\s+/g, ' ');
  let a: number, m: number, d: number;
  let r = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  if (r) [a, m, d] = [+r[1], +r[2], +r[3]];
  else if ((r = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2}|\d{4})\b/.exec(t))) [d, m, a] = [+r[1], +r[2], +r[3]];
  else if ((r = /^(\d{1,2})[-/. ]([a-z]{3})[a-z]*\.?[-/. ](\d{2}|\d{4})\b/.exec(t)) && MESES[r[2]]) [d, m, a] = [+r[1], MESES[r[2]], +r[3]];
  else if ((r = /^(\d{4})(\d{2})(\d{2})/.exec(t))) [a, m, d] = [+r[1], +r[2], +r[3]];
  else return null;
  if (a < 100) a += 2000;
  const f = new Date(Date.UTC(a, m - 1, d));
  if (f.getUTCFullYear() !== a || f.getUTCMonth() !== m - 1 || f.getUTCDate() !== d) return null;
  return f.toISOString().slice(0, 10);
}

/** Importes con $, comas de miles, paréntesis o signo menos. Vacío es 0. */
export function leerImporte(s: string): number | null {
  let t = s.trim().replace(/\s/g, '').replace(/^\$|mxn$/i, '').replace(/\$/g, '');
  if (t === '' || t === '-') return 0;
  let signo = 1;
  if (/^\(.*\)$/.test(t)) {
    signo = -1;
    t = t.slice(1, -1);
  }
  if (t.endsWith('-')) {
    signo = -1;
    t = t.slice(0, -1);
  }
  // 1.234,56 (formato europeo) frente a 1,234.56
  if (/^-?\d{1,3}(\.\d{3})+,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(/,/g, '');
  const x = Number(t);
  return Number.isFinite(x) ? Math.round(signo * x * 100) / 100 : null;
}

export interface LecturaBanco {
  movimientos: Movimiento[];
  errores: string[];
  encabezado: string[];
  columnas: Columnas;
}

const MAX = 20_000;

export function leerCsvBanco(texto: string, columnas?: Columnas): LecturaBanco {
  const filas = leerCsv(texto);
  // Muchos bancos ponen renglones de título antes del encabezado: se busca el primero que tenga «fecha».
  const inicio = Math.max(0, filas.findIndex((f) => detectarColumnas(f).fecha >= 0));
  const encabezado = filas[inicio] ?? [];
  const c = columnas ?? detectarColumnas(encabezado);
  const errores: string[] = [];
  if (c.fecha < 0) errores.push('No encontré la columna de fecha; elígela abajo.');
  if (c.cargo < 0 && c.abono < 0 && c.monto < 0) errores.push('No encontré columnas de cargo y abono ni de monto; elígelas abajo.');
  if (errores.length) return { movimientos: [], errores, encabezado, columnas: c };
  const movimientos: Movimiento[] = [];
  for (let n = inicio + 1; n < filas.length && movimientos.length < MAX; n++) {
    const f = filas[n];
    const fecha = leerFecha(f[c.fecha] ?? '');
    if (!fecha) {
      // Renglones de totales o saldos al pie: se saltan sin error si no traen fecha.
      if ((f[c.fecha] ?? '').trim()) errores.push(`Línea ${n + 1}: fecha «${f[c.fecha]}» no reconocida.`);
      continue;
    }
    let monto: number | null;
    if (c.monto >= 0) monto = leerImporte(f[c.monto] ?? '');
    else {
      const cargo = c.cargo >= 0 ? leerImporte(f[c.cargo] ?? '') : 0;
      const abono = c.abono >= 0 ? leerImporte(f[c.abono] ?? '') : 0;
      monto = cargo === null || abono === null ? null : Math.round((abono - Math.abs(cargo)) * 100) / 100;
    }
    if (monto === null) {
      errores.push(`Línea ${n + 1}: importe no reconocido.`);
      continue;
    }
    if (monto === 0) continue;
    movimientos.push({ id: movimientos.length, fecha, descripcion: (f[c.descripcion] ?? '').trim().slice(0, 200), referencia: (f[c.referencia] ?? '').trim().slice(0, 60), monto });
    if (errores.length > 50) break;
  }
  if (filas.length - inicio - 1 > MAX) errores.push(`Solo se leen los primeros ${MAX.toLocaleString('es-MX')} movimientos.`);
  return { movimientos, errores, encabezado, columnas: c };
}

/** OFX 1.x (SGML, sin etiquetas de cierre) y 2.x (XML). */
export function leerOfx(texto: string): LecturaBanco {
  const valor = (bloque: string, tag: string) => new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i').exec(bloque)?.[1]?.trim() ?? '';
  const bloques = texto.split(/<STMTTRN>/i).slice(1).map((b) => b.split(/<\/STMTTRN>/i)[0]);
  const errores: string[] = [];
  const movimientos: Movimiento[] = [];
  bloques.slice(0, MAX).forEach((b, i) => {
    const fecha = leerFecha(valor(b, 'DTPOSTED'));
    const monto = leerImporte(valor(b, 'TRNAMT'));
    if (!fecha || monto === null) return void errores.push(`Movimiento ${i + 1}: fecha o importe no reconocidos.`);
    if (monto === 0) return;
    const nombre = valor(b, 'NAME');
    const memo = valor(b, 'MEMO');
    movimientos.push({ id: movimientos.length, fecha, descripcion: [nombre, memo].filter(Boolean).join(' · ').slice(0, 200), referencia: (valor(b, 'CHECKNUM') || valor(b, 'REFNUM') || valor(b, 'FITID')).slice(0, 60), monto });
  });
  if (!bloques.length) errores.push('No encontré movimientos (<STMTTRN>) en el OFX.');
  return { movimientos, errores, encabezado: [], columnas: { fecha: -1, descripcion: -1, referencia: -1, cargo: -1, abono: -1, monto: -1 } };
}

export const esOfx = (nombre: string, texto: string) => /\.(ofx|qfx)$/i.test(nombre) || /<OFX>/i.test(texto.slice(0, 4000));
