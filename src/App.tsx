import { useEffect, useMemo, useState } from 'react';
import { esOfx, leerCsvBanco, leerOfx, type Columnas, type Movimiento } from './core/banco';
import { leerLote, rfcPropio, type Cfdi } from './core/cfdi';
import { conciliar, type Decisiones, type Par } from './core/concilia';
import { leerArchivos, decodificar } from './core/archivos';
import { aCsv } from './core/csv';
import { descargar } from './formato';
import { Carga, type EstadoCarga } from './components/Carga';
import { Resumen } from './components/Resumen';
import { Movimientos, Pendientes } from './components/Movimientos';
import { Aviso, abrirDescargo } from './components/Aviso';

const EJEMPLOS = [
  '2026-08-A-curso-PPD', '2026-09-A108', '2026-10-A109', '2026-10-A110', '2026-10-honorarios-KAHO', '2026-10-nota-credito', '2026-10-pago-2', '2026-10-proveedor-IIA',
  '2026-11-A-curso-PPD', '2026-11-A111', '2026-11-A111 (copia)', '2026-11-A112', '2026-11-A113', '2026-11-honorarios-KAHO', '2026-11-proveedor-IIA',
  '2026-12-A114', '2026-12-A115', '2026-12-error-iva', '2026-12-honorarios-KAHO', '2026-12-proveedor-IIA',
];
const LIMITE_BANCO = 10 * 1024 * 1024;
const LIMITE_FACTURAS = 200 * 1024 * 1024;
const sinDecisiones = (): Decisiones => ({ manuales: [], rechazos: [] });

// Folio se publica junto a Concilia, así que se enlaza como carpeta vecina; en la raíz (desarrollo) no hay vecina.
const BASE = import.meta.env.BASE_URL;
const URL_FOLIO = BASE === '/' ? 'https://christianivandev.github.io/folio/' : `${BASE}../folio/`;

export function App() {
  const [movimientos, setMovimientos] = useState<Movimiento[]>([]);
  const [textoBanco, setTextoBanco] = useState<{ nombre: string; texto: string } | null>(null);
  const [cfdis, setCfdis] = useState<Cfdi[]>([]);
  const [carga, setCarga] = useState<EstadoCarga>({ banco: null, facturas: null });
  const [rfc, setRfc] = useState('');
  const [decisiones, setDecisiones] = useState<Decisiones>(sinDecisiones);
  const [esEjemplo, setEsEjemplo] = useState(true);
  const [mensaje, setMensaje] = useState('');

  const sugerido = useMemo(() => rfcPropio(cfdis), [cfdis]);
  const r = useMemo(() => conciliar(movimientos, cfdis, rfc, decisiones), [movimientos, cfdis, rfc, decisiones]);

  const ponerBanco = (nombre: string, texto: string, columnas?: Columnas) => {
    const l = esOfx(nombre, texto) ? leerOfx(texto) : leerCsvBanco(texto, columnas);
    setMovimientos(l.movimientos);
    setTextoBanco({ nombre, texto });
    setCarga((c) => ({ ...c, banco: { nombre, movimientos: l.movimientos.length, errores: l.errores, encabezado: l.encabezado, columnas: l.columnas } }));
    setDecisiones(sinDecisiones());
  };

  const ponerFacturas = (entradas: { nombre: string; texto: string }[], ignorados: string[], nuevas: boolean) => {
    const lote = leerLote(entradas, new DOMParser());
    setCfdis(lote.cfdis);
    setCarga((c) => ({ ...c, facturas: { archivos: entradas.length, cfdis: lote.cfdis.length, duplicados: lote.duplicados, fallidos: lote.fallidos, ignorados } }));
    if (nuevas || !rfc) setRfc(rfcPropio(lote.cfdis));
    setDecisiones(sinDecisiones());
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const base = `${import.meta.env.BASE_URL}ejemplos/`;
        const xml = await Promise.all(EJEMPLOS.map(async (n) => ({ nombre: `${n}.xml`, texto: decodificar(new Uint8Array(await (await fetch(base + encodeURIComponent(`${n}.xml`))).arrayBuffer())) })));
        const csv = await (await fetch(`${base}estado-de-cuenta.csv`)).text();
        if (!vivo) return;
        ponerFacturas(xml, [], true);
        ponerBanco('estado-de-cuenta.csv', csv);
      } catch {
        if (vivo) setMensaje('No se pudo cargar el ejemplo. Carga tus archivos abajo.');
      }
    })();
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const empezar = () => {
    setMovimientos([]);
    setCfdis([]);
    setTextoBanco(null);
    setCarga({ banco: null, facturas: null });
    setRfc('');
    setDecisiones(sinDecisiones());
    setEsEjemplo(false);
  };

  const cargarBanco = async (f: File) => {
    if (f.size > LIMITE_BANCO) return setMensaje('El estado de cuenta pasa de 10 MB.');
    setEsEjemplo(false);
    setMensaje('');
    ponerBanco(f.name, decodificar(new Uint8Array(await f.arrayBuffer())));
  };
  const cargarFacturas = async (fs: File[]) => {
    if (fs.reduce((a, f) => a + f.size, 0) > LIMITE_FACTURAS) return setMensaje('Las facturas pasan de 200 MB en total.');
    setEsEjemplo(false);
    setMensaje('');
    const { entradas, ignorados } = await leerArchivos(fs);
    ponerFacturas(entradas, ignorados, true);
  };

  const confirmar = (p: Par) => setDecisiones((d) => ({ ...d, manuales: [...d.manuales, { movimiento: p.movimiento, esperados: p.esperados }] }));
  const descartar = (p: Par) =>
    setDecisiones((d) =>
      p.estado === 'manual'
        ? { ...d, manuales: d.manuales.filter((x) => x.movimiento !== p.movimiento) }
        : { ...d, rechazos: [...d.rechazos, ...p.esperados.map((id) => `${p.movimiento}|${id}`)] },
    );
  const emparejar = (movimiento: number, esperados: string[]) => setDecisiones((d) => ({ ...d, manuales: [...d.manuales, { movimiento, esperados }] }));

  const exportar = () => {
    const porId = new Map(r.esperados.map((e) => [e.id, e]));
    const filas: (string | number)[][] = [['fecha', 'descripcion', 'referencia', 'monto', 'estado', 'puntos', 'comprobantes', 'uuid', 'contraparte_rfc', 'motivos']];
    for (const m of movimientos) {
      const p = r.pares.find((x) => x.movimiento === m.id);
      const es = p ? p.esperados.map((id) => porId.get(id)!) : [];
      filas.push([m.fecha, m.descripcion, m.referencia, m.monto.toFixed(2), p ? p.estado : 'sin factura', p?.puntos ?? '', es.map((e) => e.etiqueta).join(' + '), es.map((e) => e.cfdi.uuid).join(' '), [...new Set(es.map((e) => e.contraparte.rfc))].join(' '), p?.motivos.join('; ') ?? '']);
    }
    for (const e of r.pendientes) filas.push([e.fecha, '', '', '', 'factura sin movimiento', '', e.etiqueta, e.cfdi.uuid, e.contraparte.rfc, (e.monto).toFixed(2)]);
    descargar(`conciliacion-${r.periodo?.inicio ?? 'sin-periodo'}.csv`, aCsv(filas), 'text/csv');
  };

  const listo = movimientos.length > 0 && cfdis.length > 0 && rfc.length >= 12;

  return (
    <div className="app">
      <header className="cabecera">
        <a className="marca" href="./">
          <span className="marca__icono" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 7h11" />
              <path d="M12 4l3 3-3 3" />
              <path d="M20 17H9" />
              <path d="M12 14l-3 3 3 3" />
            </svg>
          </span>
          Concilia
        </a>
        <div className="cabecera__acciones">
          <button type="button" className="boton" onClick={exportar} disabled={!listo}>
            Descargar conciliación
          </button>
        </div>
      </header>

      <main className="contenido">
        <div className="intro">
          <h1>Cada movimiento del banco con su factura.</h1>
          <p>
            Concilia cruza tu estado de cuenta con tus CFDI. Propone pares por monto, fecha y nombre, encuentra los depósitos que pagan varias facturas o una factura menos su
            nota de crédito, y te avisa de las PUE sin cobro, las PPD cobradas sin complemento de pago y los depósitos sin factura.
          </p>
        </div>

        {mensaje && <p className="mensaje" role="status">{mensaje}</p>}

        {esEjemplo && (
          <div className="ejemplo" role="status">
            <p>
              <strong>Estás viendo un ejemplo:</strong> una escuela con 20 XML de prueba (uno repetido) y un estado de cuenta ficticio de octubre a diciembre de 2026.
            </p>
            <button type="button" className="boton boton--principal" onClick={empezar}>
              Empezar con mis datos
            </button>
          </div>
        )}

        {listo ? (
          <>
            <Resumen r={r} movimientos={movimientos} />
            <Movimientos movimientos={movimientos} r={r} confirmar={confirmar} descartar={descartar} emparejar={emparejar} />
            <Pendientes r={r} />
          </>
        ) : (
          !esEjemplo && (
            <section className="bloque vacio">
              <h2>Carga tu estado de cuenta y tus facturas</h2>
              <p className="bloque__nota">En cuanto estén los dos y tu RFC, aparecen los pares.</p>
            </section>
          )
        )}

        <Carga
          estado={carga}
          rfc={rfc}
          rfcSugerido={sugerido}
          cambiarRfc={(x) => {
            setRfc(x);
            setDecisiones(sinDecisiones());
          }}
          cargarBanco={cargarBanco}
          cargarFacturas={cargarFacturas}
          cambiarColumnas={(c) => textoBanco && ponerBanco(textoBanco.nombre, textoBanco.texto, c)}
        />

        <section className="notas" aria-labelledby="como-titulo">
          <h2 id="como-titulo">Cómo se empareja</h2>
          <ul>
            <li>
              <strong>Qué se espera ver en el banco:</strong> el total de cada factura PUE el día que se emite; de cada PPD, lo que no cubran sus complementos; cada pago de un
              complemento en su fecha; y las notas de crédito restando. Las emitidas son entradas y las recibidas, salidas.
            </li>
            <li>
              <strong>Puntos (de 0 a 100):</strong> hasta 60 por el monto (exacto, a menos de un peso o a menos de 0.3 %), hasta 25 por la cercanía de la fecha (de 5 días
              antes a 60 después) y el resto por el texto del banco: el nombre de la contraparte, aun con errores de captura, su RFC o el folio de la factura.
            </li>
            <li>
              <strong>Orden:</strong> primero lo que tú fijaste, luego los pares de uno a uno del más probable al menos, y al final las sumas de 2 a 4 comprobantes de la misma
              contraparte que dan el monto al centavo. Desde 75 puntos se concilia; entre 55 y 75 queda para revisar. Un monto que no cuadra y sin nombre nunca se concilia solo.
            </li>
            <li>
              <strong>Complemento de pago:</strong> una factura PPD cobrada lleva su CFDI con complemento a más tardar el quinto día natural del mes siguiente al del pago, según la
              Resolución Miscelánea Fiscal.
            </li>
            <li>
              <strong>No incluye:</strong> estatus de cancelación ante el SAT, nóminas, moneda extranjera en la cuenta ni revisión del sello. Para revisar tus facturas una por
              una está{' '}
              <a href={URL_FOLIO} rel="noopener" target="_blank">
                Folio
              </a>
              .
            </li>
          </ul>
        </section>
      </main>

      <footer className="pie">
        <p>
          Concilia no guarda ni envía tus archivos: todo se calcula en este navegador y se borra al cerrar la pestaña. Es una herramienta de apoyo, no tu contabilidad:{' '}
          <button type="button" className="enlace-descargo" onClick={abrirDescargo}>
            descargo de responsabilidad
          </button>
          .{' '}
          <a href="https://github.com/ChristianIvanDev/concilia" rel="noopener" target="_blank">
            Código en GitHub
          </a>
        </p>
      </footer>
      <Aviso
        clave="concilia:descargo:v1"
        nombre="Concilia"
        fuenteOficial="tu contador, tu banco y el portal del SAT"
        especificos={[
          <>
            <strong>Los pares son propuestas.</strong> Un mismo monto puede corresponder a facturas distintas; revisa cada par antes de registrarlo en tu contabilidad.
          </>,
          <>
            <strong>No consulta al SAT.</strong> Una factura cancelada o un complemento faltante solo se detectan con los archivos que cargues.
          </>,
        ]}
      />
    </div>
  );
}
