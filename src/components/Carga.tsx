import { useRef } from 'react';
import type { Columnas } from '../core/banco';
import { entero } from '../formato';

const CAMPOS: { k: keyof Columnas; nombre: string }[] = [
  { k: 'fecha', nombre: 'Fecha' },
  { k: 'descripcion', nombre: 'Descripción' },
  { k: 'referencia', nombre: 'Referencia' },
  { k: 'abono', nombre: 'Abono (entra)' },
  { k: 'cargo', nombre: 'Cargo (sale)' },
  { k: 'monto', nombre: 'Monto con signo' },
];

export interface EstadoCarga {
  banco: { nombre: string; movimientos: number; errores: string[]; encabezado: string[]; columnas: Columnas } | null;
  facturas: { archivos: number; cfdis: number; duplicados: string[]; fallidos: { archivo: string; motivo: string }[]; ignorados: string[] } | null;
}

interface Props {
  estado: EstadoCarga;
  rfc: string;
  rfcSugerido: string;
  cambiarRfc: (rfc: string) => void;
  cargarBanco: (f: File) => void;
  cargarFacturas: (f: File[]) => void;
  cambiarColumnas: (c: Columnas) => void;
}

export function Carga({ estado, rfc, rfcSugerido, cambiarRfc, cargarBanco, cargarFacturas, cambiarColumnas }: Props) {
  const banco = useRef<HTMLInputElement>(null);
  const facturas = useRef<HTMLInputElement>(null);
  const b = estado.banco;
  const f = estado.facturas;

  return (
    <section className="bloque" aria-labelledby="carga-titulo">
      <h2 id="carga-titulo">Tus archivos</h2>
      <p className="bloque__nota">Se leen en tu navegador y no se suben a ningún lado.</p>
      <div className="tablas">
        <div className="tabla-carga">
          <div className="tabla-carga__texto">
            <h3>Estado de cuenta</h3>
            <p>El CSV que descargas de tu banca en línea, o un archivo OFX. Si el banco pone renglones de título antes del encabezado, se saltan.</p>
            {b && (
              <p className="tabla-carga__cuantos">
                {b.nombre}: {entero(b.movimientos)} movimientos
              </p>
            )}
          </div>
          <div className="tabla-carga__acciones">
            <button type="button" className="boton" onClick={() => banco.current?.click()}>
              Cargar estado de cuenta
            </button>
          </div>
          {b && b.encabezado.length > 0 && (
            <fieldset className="columnas">
              <legend>Columnas del CSV</legend>
              {CAMPOS.map((c) => (
                <label key={c.k} className="columna">
                  <span>{c.nombre}</span>
                  <select className="texto" value={b.columnas[c.k]} onChange={(e) => cambiarColumnas({ ...b.columnas, [c.k]: Number(e.target.value) })}>
                    <option value={-1}>(ninguna)</option>
                    {b.encabezado.map((h, i) => (
                      <option key={i} value={i}>
                        {h || `Columna ${i + 1}`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
          )}
          {b && b.errores.length > 0 && (
            <ul className="errores tabla-carga__mensaje" role="status">
              {b.errores.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="tabla-carga">
          <div className="tabla-carga__texto">
            <h3>Facturas</h3>
            <p>Tus CFDI emitidos y recibidos en XML, sueltos o en ZIP como los de la descarga masiva del SAT. Los repetidos cuentan una vez.</p>
            {f && (
              <p className="tabla-carga__cuantos">
                {entero(f.cfdis)} CFDI de {entero(f.archivos)} archivos
                {f.duplicados.length > 0 && `, ${f.duplicados.length} repetidos`}
              </p>
            )}
          </div>
          <div className="tabla-carga__acciones">
            <button type="button" className="boton" onClick={() => facturas.current?.click()}>
              Cargar facturas
            </button>
          </div>
          {f && (f.fallidos.length > 0 || f.ignorados.length > 0) && (
            <ul className="errores tabla-carga__mensaje" role="status">
              {f.fallidos.slice(0, 20).map((x, i) => (
                <li key={i}>
                  {x.archivo}: {x.motivo}
                </li>
              ))}
              {f.ignorados.length > 0 && <li>Se ignoraron {f.ignorados.length} archivos que no son XML ni ZIP.</li>}
            </ul>
          )}
        </div>
      </div>

      <div className="corte">
        <label className="campo">
          <span className="campo__titulo">Tu RFC</span>
          <input className="texto mono" value={rfc} maxLength={13} spellCheck={false} autoComplete="off" onChange={(e) => cambiarRfc(e.target.value.toUpperCase().replace(/[^A-ZÑ&0-9]/g, ''))} />
        </label>
        <p className="campo__ayuda">
          Con él se sabe qué facturas emitiste (cobros) y cuáles recibiste (pagos).
          {rfcSugerido && rfcSugerido !== rfc && (
            <>
              {' '}
              <button type="button" className="enlace-descargo" onClick={() => cambiarRfc(rfcSugerido)}>
                Usar {rfcSugerido}
              </button>
              , el que más aparece en tus facturas.
            </>
          )}
        </p>
      </div>

      <input ref={banco} type="file" accept=".csv,.ofx,.qfx,.txt,text/csv" className="oculto" tabIndex={-1} aria-hidden="true" onChange={(e) => { const x = e.target.files?.[0]; if (x) cargarBanco(x); e.target.value = ''; }} />
      <input ref={facturas} type="file" multiple accept=".xml,.zip,text/xml,application/zip" className="oculto" tabIndex={-1} aria-hidden="true" onChange={(e) => { const x = [...(e.target.files ?? [])]; if (x.length) cargarFacturas(x); e.target.value = ''; }} />
    </section>
  );
}
