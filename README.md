<img src="public/favicon.svg" width="72" height="72" alt="">

# Concilia

**Cada movimiento del banco con su factura.** Concilia cruza tu estado de cuenta con tus CFDI y propone qué factura corresponde a cada depósito y a cada cargo:

- encuentra los depósitos que pagan varias facturas o una factura menos su nota de crédito;
- avisa de lo que falta: facturas PUE sin cobro, facturas PPD cobradas sin complemento de pago, y depósitos y cargos sin factura.

Todo se calcula en tu navegador.

**Pruébalo:** https://christianivandev.github.io/concilia/

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/resumen-oscuro.png">
  <img alt="Resumen de la conciliación de octubre a diciembre: 15 de 21 movimientos conciliados, uno para revisar, cinco sin factura y una factura sin movimiento, con la lista de lo que hay que atender" src="docs/resumen-claro.png">
</picture>

## Qué hace

- **Lee tu estado de cuenta tal como lo descargas:**
  - CSV de cualquier banco, con coma o punto y coma y renglones de título antes del encabezado;
  - fechas como `15/10/2026`, `15/OCT/2026` o `2026-10-15`;
  - importes con `$`, paréntesis o signo;
  - archivos OFX.

  Las columnas se detectan solas y puedes cambiarlas.
- **Lee tus CFDI** en XML sueltos o en ZIP, como los de la descarga masiva del SAT: ingresos, egresos y complementos de pago. Los repetidos cuentan una vez.
- **Propone pares con puntos de 0 a 100:** el monto, la cercanía de la fecha y lo que dice el banco (el nombre de la contraparte aunque venga con errores, su RFC o el folio de la factura). Cada par explica sus motivos.
- **Combinaciones:** un depósito que suma de 2 a 4 comprobantes de la misma contraparte al centavo, notas de crédito incluidas.
- **Tú decides:** confirma o descarta lo que queda para revisar, deshaz un par o empareja a mano un movimiento con cualquier comprobante libre.
- **Avisos que importan:**
  - una PPD cobrada sin complemento, con su fecha límite;
  - una PUE que no aparece pagada;
  - un complemento cuyo pago no está en el banco;
  - depósitos sin factura.
- **Descarga la conciliación** en CSV, con el UUID y el RFC de cada par.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/movimientos-oscuro.png">
  <img alt="Tabla de movimientos: cada uno con su comprobante, los motivos del par y su estado; un depósito de 4,830 pesos se empareja con una factura de 5,800 menos una nota de crédito de 970" src="docs/movimientos-claro.png">
</picture>

## Cómo se empareja

1. **Qué se espera ver en el banco.** Cada CFDI se vuelve un movimiento esperado, con el signo de tu cuenta:
   - una PUE, por su total el día que se emitió;
   - una PPD, por lo que no cubren sus complementos (el saldo insoluto de su parcialidad más reciente);
   - cada pago de un complemento, en su `FechaPago`;
   - una nota de crédito, restando.
2. **Puntos:**
   - hasta 60 por el monto (exacto, a menos de un peso o a menos de 0.3 %);
   - hasta 25 por la fecha (de 5 días antes a 60 después);
   - el resto por el texto: el nombre se compara palabra por palabra, tolerando una letra cambiada, de más, de menos o dos letras al revés.
3. **Orden:**
   - primero lo que fijaste tú;
   - luego los pares de uno a uno, del más probable al menos (si dos facturas iguales compiten, gana la de la fecha más cercana);
   - al final, las sumas.

   Desde 75 puntos se concilia y entre 55 y 75 queda para revisar. Un monto que no cuadra al centavo y sin nada en el texto nunca se concilia solo.

### Fuentes

En [FUENTES.md](FUENTES.md). El ejemplo usa los XML de prueba de [Folio](https://github.com/ChristianIvanDev/folio) y un estado de cuenta ficticio.

## Qué no hace

- No consulta al SAT: no sabe si una factura está cancelada.
- No revisa el sello ni la estructura de las facturas; para eso está [Folio](https://christianivandev.github.io/folio/).
- No maneja cuentas en moneda extranjera ni nóminas.
- No guarda tus decisiones entre sesiones: descarga la conciliación antes de cerrar.

## Descargo de responsabilidad

Al abrir Concilia por primera vez tienes que aceptar un descargo:

- Los pares son propuestas que debes revisar.
- No es tu contabilidad.
- No consulta al SAT.

La aceptación se guarda en tu navegador (`localStorage`) con la fecha. Puedes volver a leer el descargo desde el pie de la página.

## Privacidad

Concilia no tiene servidor, cuentas, cookies ni analítica. El estado de cuenta y las facturas se leen en la pestaña y se borran al cerrarla. En tu navegador solo se guarda que aceptaste el descargo.

## Desarrollo

```sh
npm install
npm run dev        # servidor local
npm test           # pruebas
npm run typecheck
npm run build
npm run capturas   # capturas del README, con el servidor local encendido
```

Hecho con React, TypeScript, Vite y [fflate](https://github.com/101arrowz/fflate) para los ZIP. Las pruebas cubren:

- la lectura de los CFDI de ejemplo y de estados de cuenta en CSV y OFX;
- fechas e importes en varios formatos;
- los puntos;
- los nombres con errores de captura;
- cada caso del ejemplo: la factura menos su nota, la parcialidad contra su complemento, el mismo monto cada mes, el depósito para revisar y los avisos;
- las decisiones manuales.

## Licencia

[MIT](LICENSE)
