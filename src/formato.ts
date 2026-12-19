export const pesos = (x: number) => x.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', minimumFractionDigits: 2 });
export const pesosCortos = (x: number) => x.toLocaleString('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 });
export const porciento = (x: number, d = 1) => `${x.toLocaleString('es-MX', { minimumFractionDigits: d, maximumFractionDigits: d })} %`;
export const entero = (x: number) => x.toLocaleString('es-MX');

export function descargar(nombre: string, datos: string, tipo: string) {
  const url = URL.createObjectURL(new Blob([datos], { type: tipo }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Lee un número escrito como 150,000 o 21.5; vacío o inválido da NaN. */
export function leerNumero(s: string): number {
  const limpio = s.replace(/[\s,$%]/g, '');
  return limpio === '' ? NaN : Number(limpio);
}

export const dolares = (x: number) => x.toLocaleString('es-MX', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).replace(/^/, 'US');
export const cantidad = (x: number) => x.toLocaleString('es-MX', { maximumFractionDigits: 4 });
