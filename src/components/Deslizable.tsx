import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Tabla que se desliza cuando no cabe. Solo entonces se llega a ella con Tab, para moverla con las flechas. */
export function Deslizable({ nombre, clase = 'tabla-envoltura', children }: { nombre: string; clase?: string; children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  const [sobra, setSobra] = useState(false);
  useEffect(() => {
    const e = caja.current!;
    const medir = () => setSobra(e.scrollWidth > e.clientWidth);
    medir();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(medir);
    ro.observe(e);
    if (e.firstElementChild) ro.observe(e.firstElementChild);
    return () => ro.disconnect();
  }, []);
  return (
    <div ref={caja} className={clase} {...(sobra ? { tabIndex: 0, role: 'region', 'aria-label': nombre } : {})}>
      {children}
    </div>
  );
}
