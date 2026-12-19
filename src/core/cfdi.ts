/**
 * Lector mínimo de CFDI 4.0 (y 3.3) para conciliar: quién emite y recibe, cuánto, cuándo, cómo se paga
 * y, en los complementos de pago, cada pago con sus documentos. No revisa el sello; para eso está Folio.
 */

export type Tipo = 'I' | 'E' | 'P' | 'N' | 'T';

export interface PagoCfdi {
  fecha: string;
  /** Monto en pesos (Monto × TipoCambioP). */
  monto: number;
  documentos: { uuid: string; pagado: number; saldoInsoluto: number; parcialidad: number }[];
}

export interface Cfdi {
  archivo: string;
  uuid: string;
  tipo: Tipo;
  serieFolio: string;
  fecha: string;
  metodo: string;
  moneda: string;
  /** Total en pesos (Total × TipoCambio). */
  total: number;
  emisor: { rfc: string; nombre: string };
  receptor: { rfc: string; nombre: string };
  relacionados: string[];
  pagos: PagoCfdi[];
}

const CFDI = ['http://www.sat.gob.mx/cfd/4', 'http://www.sat.gob.mx/cfd/3'];
const TFD = 'http://www.sat.gob.mx/TimbreFiscalDigital';
const PAGOS = ['http://www.sat.gob.mx/Pagos20', 'http://www.sat.gob.mx/Pagos'];

const hijos = (el: Element | Document, ns: string[], nombre: string): Element[] => {
  const out: Element[] = [];
  for (const n of ns) {
    const l = el.getElementsByTagNameNS(n, nombre);
    for (let i = 0; i < l.length; i++) out.push(l[i]);
  }
  return out;
};
const at = (el: Element | undefined, a: string) => (el?.getAttribute(a) ?? '').trim();
const num = (s: string) => {
  const x = Number(s);
  return Number.isFinite(x) ? x : 0;
};
const centavos = (x: number) => Math.round(x * 100) / 100;

export function leerCfdi(doc: Document, archivo: string): Cfdi | string {
  const raiz = doc.documentElement;
  if (!raiz || raiz.localName !== 'Comprobante' || !CFDI.includes(raiz.namespaceURI ?? '')) return 'No es un CFDI.';
  const tipo = at(raiz, 'TipoDeComprobante') as Tipo;
  if (!['I', 'E', 'P', 'N', 'T'].includes(tipo)) return 'Tipo de comprobante desconocido.';
  const uuid = at(hijos(doc, [TFD], 'TimbreFiscalDigital')[0], 'UUID').toUpperCase();
  if (!/^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/.test(uuid)) return 'No tiene timbre fiscal (UUID).';
  const tc = num(at(raiz, 'TipoCambio')) || 1;
  const emisor = hijos(raiz, CFDI, 'Emisor')[0];
  const receptor = hijos(raiz, CFDI, 'Receptor')[0];
  const pagos: PagoCfdi[] = hijos(raiz, PAGOS, 'Pago').map((p) => {
    const tcp = num(at(p, 'TipoCambioP')) || 1;
    return {
      fecha: at(p, 'FechaPago').slice(0, 10),
      monto: centavos(num(at(p, 'Monto')) * tcp),
      documentos: hijos(p, PAGOS, 'DoctoRelacionado').map((d) => ({
        uuid: at(d, 'IdDocumento').toUpperCase(),
        pagado: num(at(d, 'ImpPagado')),
        saldoInsoluto: num(at(d, 'ImpSaldoInsoluto')),
        parcialidad: num(at(d, 'NumParcialidad')),
      })),
    };
  });
  return {
    archivo,
    uuid,
    tipo,
    serieFolio: `${at(raiz, 'Serie')}${at(raiz, 'Folio')}`,
    fecha: at(raiz, 'Fecha').slice(0, 10),
    metodo: at(raiz, 'MetodoPago'),
    moneda: at(raiz, 'Moneda'),
    total: centavos(num(at(raiz, 'Total')) * tc),
    emisor: { rfc: at(emisor, 'Rfc').toUpperCase(), nombre: at(emisor, 'Nombre') },
    receptor: { rfc: at(receptor, 'Rfc').toUpperCase(), nombre: at(receptor, 'Nombre') },
    relacionados: hijos(raiz, CFDI, 'CfdiRelacionado').map((r) => at(r, 'UUID').toUpperCase()),
    pagos,
  };
}

export interface Lote {
  cfdis: Cfdi[];
  duplicados: string[];
  fallidos: { archivo: string; motivo: string }[];
}

/** Lee varios XML; los repetidos (mismo UUID) cuentan una sola vez. */
export function leerLote(entradas: { nombre: string; texto: string }[], parser: { parseFromString(s: string, t: string): Document }): Lote {
  const vistos = new Set<string>();
  const lote: Lote = { cfdis: [], duplicados: [], fallidos: [] };
  for (const e of entradas) {
    let doc: Document;
    try {
      doc = parser.parseFromString(e.texto, 'application/xml');
    } catch {
      lote.fallidos.push({ archivo: e.nombre, motivo: 'XML mal formado.' });
      continue;
    }
    if (doc.getElementsByTagName('parsererror').length) {
      lote.fallidos.push({ archivo: e.nombre, motivo: 'XML mal formado.' });
      continue;
    }
    const c = leerCfdi(doc, e.nombre);
    if (typeof c === 'string') lote.fallidos.push({ archivo: e.nombre, motivo: c });
    else if (vistos.has(c.uuid)) lote.duplicados.push(e.nombre);
    else {
      vistos.add(c.uuid);
      lote.cfdis.push(c);
    }
  }
  return lote;
}

/** El RFC que más se repite como emisor o receptor: casi siempre es el tuyo. */
export function rfcPropio(cfdis: Cfdi[]): string {
  const cuenta = new Map<string, number>();
  for (const c of cfdis) for (const r of new Set([c.emisor.rfc, c.receptor.rfc])) cuenta.set(r, (cuenta.get(r) ?? 0) + 1);
  return [...cuenta.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
}
