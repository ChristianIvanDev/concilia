import { useMemo, useState } from 'react';
import type { Movimiento } from '../core/banco';
import { puntuar, type Esperado, type Par, type Resultado } from '../core/concilia';
import { fechaLarga } from '../core/fechas';
import { pesos } from '../formato';
import { Deslizable } from './Deslizable';

type Filtro = 'todos' | 'revisar' | 'sinpar' | 'conciliados';

interface Props {
  movimientos: Movimiento[];
  r: Resultado;
  confirmar: (p: Par) => void;
  descartar: (p: Par) => void;
  emparejar: (movimiento: number, esperados: string[]) => void;
}

const ESTADO = { conciliado: 'Conciliado', sugerido: 'Para revisar', manual: 'Tuyo' };

export function Movimientos({ movimientos, r, confirmar, descartar, emparejar }: Props) {
  const [filtro, setFiltro] = useState<Filtro>('todos');
  const [abierto, setAbierto] = useState<number | null>(null);
  const porMov = useMemo(() => new Map(r.pares.map((p) => [p.movimiento, p])), [r.pares]);
  const porId = useMemo(() => new Map(r.esperados.map((e) => [e.id, e])), [r.esperados]);
  const usados = useMemo(() => new Set(r.pares.flatMap((p) => p.esperados)), [r.pares]);

  const cuenta = {
    todos: movimientos.length,
    revisar: r.pares.filter((p) => p.estado === 'sugerido').length,
    sinpar: r.movimientosSinPar.length,
    conciliados: r.pares.filter((p) => p.estado !== 'sugerido').length,
  };
  const visibles = movimientos.filter((m) => {
    const p = porMov.get(m.id);
    if (filtro === 'revisar') return p?.estado === 'sugerido';
    if (filtro === 'sinpar') return !p;
    if (filtro === 'conciliados') return p && p.estado !== 'sugerido';
    return true;
  });
  const avisosDe = (m: number) => r.avisos.filter((a) => a.movimiento === m && a.esperado);

  /** Comprobantes libres del mismo signo, primero los más probables. */
  const opciones = (m: Movimiento): Esperado[] =>
    r.esperados
      .filter((e) => !usados.has(e.id) && Math.sign(e.monto) === Math.sign(m.monto))
      .map((e) => ({ e, p: puntuar(m, e)?.bruto ?? -Math.abs(Math.abs(e.monto) - Math.abs(m.monto)) / 1e6 }))
      .sort((a, b) => b.p - a.p)
      .slice(0, 40)
      .map((x) => x.e);

  return (
    <section className="bloque" aria-labelledby="movimientos-titulo">
      <h2 id="movimientos-titulo">Movimientos</h2>
      <div className="segmentos pestanas" role="group" aria-label="Filtrar movimientos">
        {(
          [
            ['todos', 'Todos'],
            ['revisar', 'Para revisar'],
            ['sinpar', 'Sin factura'],
            ['conciliados', 'Conciliados'],
          ] as [Filtro, string][]
        ).map(([k, n]) => (
          <button key={k} type="button" className="segmento" aria-pressed={filtro === k} onClick={() => setFiltro(k)}>
            {n} <span className="tenue">{cuenta[k]}</span>
          </button>
        ))}
      </div>
      <Deslizable nombre="Movimientos del estado de cuenta">
        <table className="tabla tabla--datos">
          <caption className="oculto">Cada movimiento del estado de cuenta con los comprobantes que le corresponden</caption>
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Movimiento</th>
              <th scope="col" className="num">Monto</th>
              <th scope="col">Comprobante</th>
              <th scope="col">Estado</th>
              <th scope="col"><span className="oculto">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {visibles.map((m) => {
              const p = porMov.get(m.id);
              const av = avisosDe(m.id);
              return (
                <tr key={m.id} className={!p ? 'fila-sinpar' : undefined}>
                  <td className="fecha">{fechaLarga(m.fecha)}</td>
                  <td className="movimiento">
                    {m.descripcion || <span className="tenue">Sin descripción</span>}
                    {m.referencia && <span className="sub mono">{m.referencia}</span>}
                  </td>
                  <td className={`num ${m.monto > 0 ? 'texto-bien' : ''}`}>{m.monto > 0 ? `+${pesos(m.monto)}` : pesos(m.monto)}</td>
                  <td className="comprobantes">
                    {p ? (
                      <>
                        {p.esperados.map((id) => {
                          const e = porId.get(id)!;
                          return (
                            <span key={id} className="comprobante">
                              <strong>{e.etiqueta}</strong> {pesos(e.monto)}
                              <span className="sub">
                                {e.contraparte.nombre || e.contraparte.rfc} · {fechaLarga(e.fecha)}
                              </span>
                            </span>
                          );
                        })}
                        <span className="sub motivos">{p.motivos.join(' · ')}</span>
                        {av.map((a, i) => (
                          <span key={i} className="sub texto-aviso">{a.texto}</span>
                        ))}
                      </>
                    ) : abierto === m.id ? (
                      <label className="emparejar">
                        <span className="oculto">Comprobante para este movimiento</span>
                        <select
                          className="texto"
                          defaultValue=""
                          autoFocus
                          onChange={(e) => {
                            if (e.target.value) emparejar(m.id, [e.target.value]);
                            setAbierto(null);
                          }}
                        >
                          <option value="">Elige un comprobante…</option>
                          {opciones(m).map((e) => (
                            <option key={e.id} value={e.id}>
                              {e.etiqueta} · {pesos(e.monto)} · {e.contraparte.nombre || e.contraparte.rfc} · {e.fecha}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <span className="tenue">{m.monto > 0 ? 'Depósito sin factura' : 'Cargo sin factura'}</span>
                    )}
                  </td>
                  <td>{p ? <span className={`estado estado--${p.estado}`}>{ESTADO[p.estado]}{p.estado !== 'manual' && ` · ${p.puntos}`}</span> : <span className="estado estado--sinpar">Sin par</span>}</td>
                  <td className="acciones">
                    {p?.estado === 'sugerido' && (
                      <>
                        <button type="button" className="boton boton--chico" onClick={() => confirmar(p)}>Confirmar</button>
                        <button type="button" className="boton boton--chico boton--quieto" onClick={() => descartar(p)}>Descartar</button>
                      </>
                    )}
                    {p && p.estado !== 'sugerido' && (
                      <button type="button" className="boton boton--chico boton--quieto" onClick={() => descartar(p)}>
                        Deshacer
                      </button>
                    )}
                    {!p && abierto !== m.id && (
                      <button type="button" className="boton boton--chico" onClick={() => setAbierto(m.id)}>
                        Emparejar
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Deslizable>
      {visibles.length === 0 && <p className="bloque__nota">No hay movimientos en esta vista.</p>}
    </section>
  );
}

export function Pendientes({ r }: { r: Resultado }) {
  if (!r.pendientes.length) return null;
  const aviso = (id: string) => r.avisos.find((a) => a.esperado === id && a.movimiento === undefined);
  return (
    <section className="bloque" aria-labelledby="pendientes-titulo">
      <h2 id="pendientes-titulo">Facturas sin movimiento</h2>
      <p className="bloque__nota">Comprobantes del periodo que no aparecen en el estado de cuenta.</p>
      <Deslizable nombre="Facturas sin movimiento">
        <table className="tabla tabla--datos">
          <caption className="oculto">Facturas y complementos sin movimiento bancario</caption>
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Comprobante</th>
              <th scope="col">Contraparte</th>
              <th scope="col" className="num">Monto</th>
            </tr>
          </thead>
          <tbody>
            {r.pendientes.map((e) => (
              <tr key={e.id}>
                <td className="fecha">{fechaLarga(e.fecha)}</td>
                <td>
                  {e.etiqueta}
                  <span className="sub mono">{e.cfdi.uuid}</span>
                  {aviso(e.id) && <span className="sub texto-aviso">{aviso(e.id)!.texto}</span>}
                </td>
                <td>
                  {e.contraparte.nombre}
                  <span className="sub mono">{e.contraparte.rfc}</span>
                </td>
                <td className="num">{pesos(e.monto)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Deslizable>
    </section>
  );
}
