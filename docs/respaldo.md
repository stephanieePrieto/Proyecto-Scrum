# Plan de Continuidad Operativa, Respaldos y Restauración (< 4 Horas) — ScrumFlow

## 1. Objetivos de Recuperación y Disponibilidad

- **RPO (Punto Objetivo de Recuperación):** Máximo **24 horas** (respaldo completo diario automatizado).
- **RTO (Tiempo Objetivo de Recuperación):** Máximo **4 horas** ante falla grave de la base de datos primaria.
- **SLA de Disponibilidad Mensual:** Mínimo **99.5%** en horario laboral (máximo ~3.6 horas de inactividad acumulada al mes).

## 2. Respaldos Diarios Automatizados

- **Herramienta:** exportación en JSON desde `src/services/respaldo.service.js`
  (lee todas las tablas públicas y las guarda en un solo archivo; no usa
  `pg_dump`).
- **Ejecución:** automática cada 24 horas desde que arranca el servidor
  (`setInterval` de 24 h en `iniciarPlanificadorRespaldosYMonitor`), no a una
  hora fija del día. También se puede generar bajo demanda con
  `npm run backup:crear`.
- **Ubicación y Retención:** carpeta `backups/` en la raíz del proyecto, con
  archivos `respaldo-<etiqueta>-<fecha-hora>.json`. Se conservan los 10
  archivos más recientes (`limpiarRespaldosAntiguos(10)`); no hay retención
  de 30 días.
- **Errores:** si el respaldo automático falla, el error solo se escribe en
  la consola del servidor (`[Respaldo Automático] Error:`). No se envía
  ninguna alerta por correo.

## 3. Procedimiento de Conmutación y Restauración (RTO < 4 Horas)

1. **Detección (0 – 5 min):** el sistema registra la disponibilidad cada 5
   minutos (`GET /api/salud/disponibilidad`). Si la base primaria cae
   (`ECONNREFUSED` / `57P01`), las lecturas usan `DATABASE_REPLICA_URL`
   (si está configurada en `.env`) o la app sirve automáticamente
   `public/pages/mantenimiento.html` (`HTTP 503`).
2. **Diagnóstico del servicio (5 – 20 min):** Verificar el servicio
   `postgresql-x64-18` en Servicios de Windows y revisar espacio en disco.
3. **Restauración desde respaldo (20 – 45 min):**
   - Localizar el respaldo más reciente en `backups/`.
   - Restaurar la base de datos con el CLI (restaura el JSON en la base
     actual, en orden de dependencias y dentro de una transacción; las
     tablas inmutables de bitácora se preservan):
     ```powershell
     npm run backup:restaurar respaldo-manual-2026-12-01T10-00-00-000Z.json
     ```
4. **Verificación y reapertura (45 – 60 min):** Validar `GET /api/salud` y
   `GET /api/salud/disponibilidad`. La página `mantenimiento.html` redirige
   automáticamente a los usuarios al detectar que el servicio volvió.

## 4. Comandos disponibles

```bash
npm run backup:crear      # genera backups/respaldo-manual-<fecha>.json
npm run backup:listar     # lista los respaldos guardados
npm run backup:limpiar    # conserva los 10 más recientes
npm run backup:restaurar  # npm run backup:restaurar <archivo.json>
```

No existe un comando `npm run backup` ni `npm run backup:restore`. La
restauración no usa una base temporal ni mide el tiempo contra las 4 horas:
el RTO es un objetivo del plan, no una medición automática.
