/** Saca los XML de lo que el usuario suelta: archivos sueltos o ZIP (como los de la descarga masiva del SAT). */
import { unzipSync } from 'fflate';

export interface Entrada {
  nombre: string;
  texto: string;
}

const esXml = (n: string) => /\.xml$/i.test(n);
const esZip = (n: string) => /\.zip$/i.test(n);

/** Decodifica respetando la codificación declarada (algunos sistemas viejos usan ISO-8859-1). */
export function decodificar(bytes: Uint8Array): string {
  const cabecera = new TextDecoder('latin1').decode(bytes.subarray(0, 120));
  const cod = /encoding=["']([^"']+)["']/i.exec(cabecera)?.[1]?.toLowerCase() ?? 'utf-8';
  try {
    return new TextDecoder(cod).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

export function deZip(nombre: string, bytes: Uint8Array): Entrada[] {
  const contenido = unzipSync(bytes, { filter: (f) => esXml(f.name) || esZip(f.name) });
  const out: Entrada[] = [];
  for (const [ruta, datos] of Object.entries(contenido)) {
    const n = `${nombre} › ${ruta}`;
    if (esZip(ruta)) out.push(...deZip(n, datos));
    else out.push({ nombre: n, texto: decodificar(datos) });
  }
  return out;
}

export async function leerArchivos(archivos: File[]): Promise<{ entradas: Entrada[]; ignorados: string[] }> {
  const entradas: Entrada[] = [];
  const ignorados: string[] = [];
  for (const a of archivos) {
    const bytes = new Uint8Array(await a.arrayBuffer());
    if (esXml(a.name)) entradas.push({ nombre: a.name, texto: decodificar(bytes) });
    else if (esZip(a.name)) {
      try {
        entradas.push(...deZip(a.name, bytes));
      } catch {
        ignorados.push(`${a.name} (ZIP dañado)`);
      }
    } else ignorados.push(a.name);
  }
  return { entradas, ignorados };
}
