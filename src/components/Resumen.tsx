import type { Movimiento } from '../core/banco';
import type { Resultado } from '../core/concilia';
import { fechaLarga } from '../core/fechas';
import { entero, pesos } from '../formato';

export function Resumen({ r, movimientos }: { r: Resultado; movimientos: Movimiento[] }) {
  const s = r.resumen;
  const sugeridos = r.pares.filter((p) => p.estado === 'sugerido');
  const montoSug = sugeridos.reduce((a, p) => a + Math.abs(movimientos[p.movimiento].monto), 0);
  const total = s.movimientos || 1;
  const partes = [
    { clase: 'conciliado', n: s.conciliados, nombre: 'Conciliados' },
    { clase: 'sugerido', n: s.sugeridos, nombre: 'Para revisar' },
    { clase: 'sinpar', n: s.sinPar, nombre: 'Sin factura' },
  ];
  const errores = r.avisos.filter((a) => a.nivel !== 'info');

  return (
    <section className="bloque" aria-labelledby="resumen-titulo">
      <h2 id="resumen-titulo">{r.periodo ? `Del ${fechaLarga(r.periodo.inicio)} al ${fechaLarga(r.periodo.fin)}` : 'Conciliación'}</h2>
      <div className="cifras">
        <div className="cifra cifra--bien">
          <span className="cifra__etiqueta">Movimientos conciliados</span>
          <span className="cifra__valor">
            {entero(s.conciliados)} <span className="cifra__de">de {entero(s.movimientos)}</span>
          </span>
          <span className="cifra__nota">{pesos(s.montoConciliado)}</span>
        </div>
        <div className={`cifra${s.sugeridos ? ' cifra--aviso' : ''}`}>
          <span className="cifra__etiqueta">Para revisar</span>
          <span className="cifra__valor">{entero(s.sugeridos)}</span>
          <span className="cifra__nota">{pesos(montoSug)}</span>
        </div>
        <div className={`cifra${s.sinPar ? ' cifra--mal' : ''}`}>
          <span className="cifra__etiqueta">Movimientos sin factura</span>
          <span className="cifra__valor">{entero(s.sinPar)}</span>
          <span className="cifra__nota">{pesos(s.montoSinPar)}</span>
        </div>
        <div className={`cifra${s.pendientes ? ' cifra--aviso' : ''}`}>
          <span className="cifra__etiqueta">Facturas sin movimiento</span>
          <span className="cifra__valor">{entero(s.pendientes)}</span>
          <span className="cifra__nota">{pesos(r.pendientes.reduce((a, e) => a + Math.abs(e.monto), 0))}</span>
        </div>
      </div>

      <div className="avance" role="img" aria-label={partes.map((p) => `${p.nombre}: ${p.n}`).join(', ')}>
        {partes.filter((p) => p.n > 0).map((p) => (
          <span key={p.clase} className={`avance__parte avance__parte--${p.clase}`} style={{ flexGrow: p.n / total }} title={`${p.nombre}: ${p.n}`} />
        ))}
      </div>
      <ul className="leyenda" aria-hidden="true">
        {partes.map((p) => (
          <li key={p.clase}>
            <span className={`muestra muestra--${p.clase}`} />
            {p.nombre} · {p.n}
          </li>
        ))}
      </ul>

      {errores.length > 0 && (
        <>
          <h3 className="subtitulo">Lo que hay que atender</h3>
          <ul className="avisos">
            {errores.map((a, i) => (
              <li key={i} className={`aviso-${a.nivel}`}>
                <span className="aviso-marca">{a.nivel === 'error' ? 'Error' : 'Alerta'}</span> {a.texto}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
