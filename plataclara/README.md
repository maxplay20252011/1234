# PlataClara

App móvil (React Native + Expo + TypeScript) de finanzas personales para Argentina:
panel de gastos, motor de ahorro y calendario de vencimientos. **Esta es la Fase 1.**

> **Estado honesto:** el código tipa, los 99 tests de lógica pasan y el bundle de Android compila,
> pero **la UI todavía no se corrió en un dispositivo o emulador**. Todos los datos de promos, tasas,
> tarifas y vencimientos son **de ejemplo / sin verificar** (la app lo muestra). La inflación (IPC)
> está vacía a propósito: no se inventa.

## Qué incluye la Fase 1

| Módulo | Qué hace |
|---|---|
| Panel y gastos | Carga manual, import CSV con mapeo de columnas, categorías automáticas con reglas propias, presupuestos con alertas, ARS/USD con cotización guardada por movimiento |
| Motor de ahorro | Cruza tus gastos con el catálogo de promos y tus medios de pago, guía mensual de 3 acciones por impacto en $, suscripciones duplicadas, gastos hormiga, comparador de tarifas, reto semanal, alcancía virtual, simulador plazo fijo / dólar / FCI siempre contra inflación |
| Vencimientos | Calendario según perfil y terminación de CUIT, estados hecho/omitido, recordatorios locales, vencimientos propios |
| Seguridad | Base SQLite cifrada (SQLCipher), PIN + biometría como bloqueo de la app, exportar y borrar todo |

Pantalla de inicio: **«Cuánto podés ahorrar este mes»** = ingreso − gastos fijos − gasto variable proyectado,
con el potencial extra de las acciones de la guía debajo.

## Cómo correrla

Requiere **development build** (no funciona en Expo Go por SQLCipher).

```bash
cd plataclara
npm install
npx expo prebuild          # genera android/ e ios/
npx expo run:android       # o: npx expo run:ios (requiere macOS + Xcode)
```

Con EAS: `eas build --profile development --platform android`.

## Tests y chequeos

```bash
npm test                   # vitest: lógica de dominio y capa de datos
npm run typecheck          # tsc --noEmit
npm run data:validate      # valida los JSON de /data contra los esquemas Zod
```

Los tests cubren: dinero y fechas, parseo/import de CSV y deduplicación, categorizador, presupuestos,
motor de promos (topes por período, días de la semana, medios de pago), ideas de ahorro, simulador,
guía, hero del inicio, vencimientos y recordatorios, política de bloqueo del PIN, migraciones y repos
(contra SQLite real vía `node:sqlite`).

## Arquitectura

```
data/                     catálogos versionados (JSON) — fuera del código
src/core/                 dinero (centavos enteros), fechas, DB, seguridad, catálogos, tema
src/modules/<modulo>/domain   lógica pura, sin React Native (testeable en Node)
src/app/                  pantallas (Expo Router)
tests/                    vitest
```

- Dinero siempre en **centavos enteros**; `decimal.js` para tasas e inflación. Nunca floats.
- Movimientos en USD guardan la cotización del momento. Sin cotización, se omiten y se avisa: no se inventa.
- Lógica de dominio separada de la UI y de la base (`Db` es una interfaz con adaptador expo-sqlite y otro de test).

## Actualizar datos (promos, tasas, tarifas, vencimientos, feriados, IPC)

1. Copiá el JSON del mes en `data/<catalogo>/` (por ej. `data/promos/2027-01.json`) o editá el existente.
2. Respetá el sobre: `schemaVersion`, `dataVersion`, `publishedAt`, `validFrom/validTo`, `source` (`name`, `url`, `retrievedAt`), `status`, `verifiedBy`, `items`.
3. Si lo verificaste contra la fuente oficial: `status: "verified"` y `verifiedBy: "<quién>"`. Si el nombre de la fuente contiene «ejemplo», la app lo marca como **Datos de ejemplo**.
4. Cambiá el import en `src/core/data/registry.ts` para que apunte al archivo nuevo.
5. `npm run data:validate` y `npm test`.

Estados que ve el usuario: **Verificado**, **Sin verificar**, **Vencido** (pasó `validTo`), **Datos de ejemplo**.

### Qué hay que verificar antes de usar la app en serio

- `data/vencimientos/2026.json`: reglas y días por terminación de CUIT contra el calendario oficial de **ARCA**.
- `data/feriados/2026-2027.json`: solo tiene feriados inamovibles, Carnaval y Viernes Santo; **faltan los trasladables**. Verificar contra el boletín oficial.
- `data/rates/`, `data/promos/`, `data/tarifas/`: son ejemplos inventados. Cargar datos reales con su fuente.
- `data/inflation/ipc.json`: vacío. Cargar IPC publicado por **INDEC**.

## Privacidad y seguridad

- Todo local. Sin servidores, sin analítica, sin publicidad. No se envía nada a terceros.
- Base cifrada con SQLCipher; la clave (32 bytes aleatorios) vive en el almacén seguro del teléfono (`expo-secure-store`).
- **El PIN es un bloqueo de la app, no la clave de la base**: protege contra alguien que agarra el teléfono desbloqueado, no contra un atacante con acceso al sistema de archivos y al llavero. Cinco intentos libres y luego espera creciente (30 s × 2ⁿ, máximo 1 h).
- Nunca se guardan ni piden contraseñas de bancos, ARCA ni brokers.
- Exportar genera un JSON **sin cifrar**: la app lo avisa.
- Ley 25.326: acceso, rectificación y supresión desde Más → Mis datos.

## Límites conocidos de la Fase 1

- **PDF no se importa** (cada banco usa un formato distinto). Solo CSV con mapeo manual de columnas; no hay parsers por banco porque no hay muestras reales.
- **Cotización del dólar manual** (hay una interfaz `FxRateProvider` lista para enchufar una fuente online, con consentimiento).
- Sin IPC ni tasas reales cargadas (ver arriba).
- Los recordatorios usan notificaciones locales; iOS permite como máximo 64 pendientes.
- Un solo perfil/moneda base (ARS).
- No se corrió en dispositivo: puede haber detalles visuales o de plataforma sin descubrir.

## Fases siguientes (pendientes de tu OK)

2: resto de impuestos, módulos 4, 7, 11 y cartera/watchlist/calculadoras · 3: módulos 8, 9, 14 y resto de 6 · 4: 5, 10, 12, 13, 15.

Información educativa. No es asesoramiento financiero. Consultá con un asesor registrado en CNV.
