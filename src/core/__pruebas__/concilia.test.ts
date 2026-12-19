import { describe, expect, test } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { DOMParser } from '@xmldom/xmldom';
import { leerLote, rfcPropio, type Cfdi } from '../cfdi';
import { leerCsvBanco, leerFecha, leerImporte, leerOfx, type Movimiento } from '../banco';
import { conciliar, parecido, puntuar, esperadosDe } from '../concilia';

const dir = 'public/ejemplos/';
const parser = new DOMParser() as unknown as { parseFromString(s: string, t: string): Document };
const lote = leerLote(readdirSync(dir).filter((f) => f.endsWith('.xml')).map((f) => ({ nombre: f, texto: readFileSync(dir + f, 'utf8') })), parser);
const banco = leerCsvBanco(readFileSync(dir + 'estado-de-cuenta.csv', 'utf8'));
const RFC = 'EKU9003173C9';

const cfdi = (o: Partial<Cfdi>): Cfdi => ({
  archivo: 'x.xml', uuid: 'AAAAAAAA-0000-0000-0000-000000000001', tipo: 'I', serieFolio: 'A1', fecha: '2026-10-01', metodo: 'PUE', moneda: 'MXN', total: 1000,
  emisor: { rfc: RFC, nombre: 'YO' }, receptor: { rfc: 'XAXX010101000', nombre: 'COMERCIAL DEL NORTE' }, relacionados: [], pagos: [], ...o,
});
const mov = (o: Partial<Movimiento>): Movimiento => ({ id: 0, fecha: '2026-10-02', descripcion: '', referencia: '', monto: 1000, ...o });

describe('lectura', () => {
  test('CFDI de ejemplo: un duplicado por UUID, ninguno fallido', () => {
    expect(lote.cfdis).toHaveLength(19);
    expect(lote.duplicados).toEqual(['2026-11-A111.xml']);
    expect(lote.fallidos).toEqual([]);
    expect(rfcPropio(lote.cfdis)).toBe(RFC);
  });
  test('complemento de pago con su documento', () => {
    const p = lote.cfdis.find((c) => c.tipo === 'P')!;
    expect(p.pagos).toEqual([{ fecha: '2026-10-14', monto: 34800, documentos: [{ uuid: '62D6D686-2E6F-4A69-A548-E8D63893E7D6', pagado: 34800, saldoInsoluto: 0, parcialidad: 2 }] }]);
  });
  test('estado de cuenta: salta el título y el saldo inicial', () => {
    expect(banco.errores).toEqual([]);
    expect(banco.movimientos).toHaveLength(21);
    expect(banco.movimientos[0]).toMatchObject({ fecha: '2026-10-02', monto: 15080, referencia: 'A108' });
    expect(banco.movimientos.find((m) => m.descripcion.includes('INDISTRIA'))!.monto).toBe(-2637.84);
  });
  test('fechas e importes como los escriben los bancos', () => {
    expect(['15/10/2026', '15-10-26', '2026-10-15', '15/OCT/2026', '15 oct. 2026', '20261015120000'].map(leerFecha)).toEqual(Array(6).fill('2026-10-15'));
    expect(leerFecha('31/02/2026')).toBeNull();
    expect(['$1,234.56', '(1,234.56)', '1234.56-', '1.234,56', '', 'abc'].map(leerImporte)).toEqual([1234.56, -1234.56, -1234.56, 1234.56, 0, null]);
  });
  test('CSV con una columna de monto con signo y punto y coma', () => {
    const r = leerCsvBanco('Fecha;Descripción;Importe\n01/10/2026;PAGO;-1.500,00\n02/10/2026;COBRO;2.000,00\nTotal;;500');
    expect(r.movimientos.map((m) => m.monto)).toEqual([-1500, 2000]);
  });
  test('OFX 1.x sin etiquetas de cierre', () => {
    const r = leerOfx('OFXHEADER:100\n<OFX><BANKTRANLIST><STMTTRN>\n<TRNTYPE>CREDIT\n<DTPOSTED>20261006\n<TRNAMT>4850.00\n<FITID>991\n<NAME>CASAS CHAVEZ\n<MEMO>A109\n</STMTTRN><STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261019<TRNAMT>-2637.84<FITID>992<NAME>INDISTRIA</STMTTRN></BANKTRANLIST></OFX>');
    expect(r.movimientos).toEqual([
      { id: 0, fecha: '2026-10-06', descripcion: 'CASAS CHAVEZ · A109', referencia: '991', monto: 4850 },
      { id: 1, fecha: '2026-10-19', descripcion: 'INDISTRIA', referencia: '992', monto: -2637.84 },
    ]);
  });
});

describe('puntos', () => {
  const [e] = esperadosDe([cfdi({})], RFC).esperados;
  test('monto exacto, a tiempo, con nombre y folio: 100', () => {
    expect(puntuar(mov({ descripcion: 'SPEI COMERCIAL DEL NORTE A1' }), e)!.total).toBe(100);
  });
  test('sin texto: monto exacto y fecha cercana bastan para conciliar', () => {
    expect(puntuar(mov({}), e)!.total).toBe(85);
  });
  test('signo contrario, monto lejano o fecha fuera de la ventana no son candidatos', () => {
    expect(puntuar(mov({ monto: -1000 }), e)).toBeNull();
    expect(puntuar(mov({ monto: 1100 }), e)).toBeNull();
    expect(puntuar(mov({ fecha: '2026-12-15' }), e)).toBeNull();
    expect(puntuar(mov({ fecha: '2026-09-20' }), e)).toBeNull();
  });
  test('nombres con errores de captura y abreviados', () => {
    expect(parecido('COMERCIAL DEL NORTE SA DE CV', 'SPEI COMERCAL NORTE')).toBe(1);
    expect(parecido('XOCHILT CASAS CHAVEZ', 'XOCHITL CASAS')).toBeCloseTo(2 / 3);
  });
});

describe('el ejemplo', () => {
  const r = conciliar(banco.movimientos, lote.cfdis, RFC);
  const de = (texto: string) => {
    const m = banco.movimientos.find((x) => x.descripcion.includes(texto) || x.referencia.includes(texto))!;
    const p = r.pares.find((x) => x.movimiento === m.id);
    return p ? { ...p, etiquetas: p.esperados.map((id) => r.esperados.find((e) => e.id === id)!.etiqueta) } : null;
  };
  test('un depósito que es una factura menos su nota de crédito', () => {
    expect(de('XODAR JIMENEZ INGRID')!.etiquetas).toEqual(['Factura A110', 'Nota de crédito NC1']);
  });
  test('una parcialidad contra su complemento de pago', () => {
    expect(de('PARCIALIDAD')!.etiquetas).toEqual(['Complemento P2']);
  });
  test('el mismo monto cada mes se empareja con la factura de ese mes', () => {
    const h = banco.movimientos.filter((m) => m.monto === -11440).map((m) => r.pares.find((p) => p.movimiento === m.id)!.esperados[0]);
    expect(h.map((id) => r.esperados.find((e) => e.id === id)!.etiqueta)).toEqual(['Factura H43', 'Factura H44', 'Factura H45']);
  });
  test('un depósito con 50 centavos de menos y sin nombre queda para revisar', () => {
    expect(de('SUC 0452')).toMatchObject({ estado: 'sugerido', etiquetas: ['Factura A114'] });
  });
  test('avisos: PPD cobrada sin complemento, PUE sin cobro y depósito sin factura', () => {
    const t = r.avisos.map((a) => a.texto);
    expect(t).toContain('Factura A117 (PPD) se cobró el 2026-12-10 y no hay complemento de pago: se emite a más tardar el quinto día natural del mes siguiente (2027-01-05).');
    expect(t.some((x) => x.startsWith('Factura A118 ($7,475.00) es PUE y no aparece cobrada'))).toBe(true);
    expect(t.some((x) => x.startsWith('Depósito de $12,000.00 del 2026-11-20 sin factura'))).toBe(true);
  });
  test('la PPD liquidada por su complemento no queda pendiente', () => {
    expect(r.pendientes.map((e) => e.etiqueta)).toEqual(['Factura A118']);
  });
  test('resumen', () => {
    expect(r.resumen).toMatchObject({ movimientos: 21, conciliados: 15, sugeridos: 1, sinPar: 5, pendientes: 1 });
  });
  test('las decisiones de la persona mandan', () => {
    const m = banco.movimientos.find((x) => x.descripcion.includes('DEPOSITO EN EFECTIVO') && x.monto === 12000)!;
    const a118 = r.esperados.find((e) => e.etiqueta === 'Factura A118')!;
    const sug = de('SUC 0452')!;
    const r2 = conciliar(banco.movimientos, lote.cfdis, RFC, { manuales: [{ movimiento: m.id, esperados: [a118.id] }], rechazos: [`${sug.movimiento}|${sug.esperados[0]}`] });
    expect(r2.pares.find((p) => p.movimiento === m.id)).toMatchObject({ estado: 'manual', motivos: ['Lo emparejaste tú', 'Diferencia de $4,525.00'] });
    expect(r2.pares.find((p) => p.movimiento === sug.movimiento)).toBeUndefined();
  });
});
