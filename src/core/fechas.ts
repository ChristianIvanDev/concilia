/** Fechas como texto AAAA-MM-DD, sin horas ni zonas horarias. */

const RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function esFecha(s: string): boolean {
  const m = RE.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

const aUtc = (s: string) => {
  const [a, m, d] = s.split('-').map(Number);
  return Date.UTC(a, m - 1, d);
};

const deUtc = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Suma meses de calendario. Si el día no existe en el mes de llegada, se toma el último día de ese
 * mes (31 de agosto + 18 meses = 28 o 29 de febrero).
 */
export function sumarMeses(s: string, meses: number): string {
  const [a, m, d] = s.split('-').map(Number);
  const total = m - 1 + meses;
  const anio = a + Math.floor(total / 12);
  const mes = ((total % 12) + 12) % 12;
  const ultimo = new Date(Date.UTC(anio, mes + 1, 0)).getUTCDate();
  return deUtc(Date.UTC(anio, mes, Math.min(d, ultimo)));
}

/** Días de a hasta b (positivo si b es posterior). */
export function diasEntre(a: string, b: string): number {
  return Math.round((aUtc(b) - aUtc(a)) / 86_400_000);
}

export function hoy(): string {
  return new Date().toLocaleDateString('sv');
}

export function fechaLarga(s: string): string {
  if (!esFecha(s)) return s;
  return new Date(aUtc(s)).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
