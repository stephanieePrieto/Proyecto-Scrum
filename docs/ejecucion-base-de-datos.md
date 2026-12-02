# Ejecución de la base de datos (ScrumFlow / AgileDesk)

Guía para crear la base desde cero en Windows, con PowerShell o con la consola `psql` de pgAdmin 4.

> **Verificado el 2 de diciembre de 2026** en PostgreSQL 16 (Linux): la secuencia
> completa de abajo se ejecutó sin errores y dejó 56 tablas, 5 lecciones y 16
> quizzes del curso. En esa verificación se corrigieron dos bloqueos que
> impedían terminar la instalación: `migraciones/aplicar/curso_scrum.sql`
> había perdido su DDL (se restauraron los 5 `CREATE TABLE` del curso) y
> `permisos_2fa.sql` fallaba en la línea 31 (`ALTER FUNCTION IF EXISTS ...
OWNER TO` no es sintaxis válida en PostgreSQL; se quitó el `IF EXISTS`).
> El resumen de estos pasos, para Linux/macOS, está en el `README.md`.
>
> **Forma rápida:** todo lo de abajo lo hace un solo comando,
> `npm run db:setup` (script `scripts/instalar-base-datos.mjs`): crea los
> roles y la base si no existen, corre el schema, las 22 migraciones, los
> seeds y los permisos en el orden verificado, y comprueba al final que la
> instalación quedó completa. Sirve en Windows y en Linux. Este documento
> queda como referencia del orden exacto y de cómo hacerlo a mano.

---

## 1. Antes de empezar

- PostgreSQL 13 o superior instalado. El instalador de Windows ya incluye `pgcrypto`, que usa `seed.sql`.
- La contraseña del usuario `postgres` (superusuario).
- Los archivos en una carpeta `database` con esta estructura:

```
database/
├── schema.sql
├── seed.sql
├── seed_bitacora.sql
├── seed_metricas.sql
├── seed_curso_scrum.sql
├── seed-proyecto-nuevo.sql
├── permisos_aplicacion.sql
├── bitacora_permisos.sql
├── permisos_2fa.sql
├── permisos_2fa_revertir.sql
└── migraciones/
    ├── aplicar/
    │   ├── sesiones.sql
    │   ├── autenticacion_2fa.sql
    │   ├── autenticacion_2fa_intentos.sql
    │   ├── autenticacion_2fa_recuperacion.sql
    │   ├── consentimiento_privacidad.sql
    │   ├── preferencias_app.sql
    │   ├── preferencias_app_tema.sql
    │   ├── zona_horaria_opcional.sql
    │   ├── modo_flujo_continuo.sql
    │   ├── notificaciones_preferencias_canales.sql
    │   ├── notificaciones_preferencias_tipo.sql
    │   ├── columnas_tablero_predeterminadas.sql
    │   ├── nombres_columnas_default.sql
    │   ├── reparar_codificacion_columna_revision.sql
    │   ├── epicas_descripcion.sql
    │   ├── criterios_aceptacion.sql
    │   ├── planning_poker.sql
    │   ├── planning_poker_historial.sql
    │   ├── curso_scrum.sql
    │   ├── github_y_tutorial_por_rol.sql
    │   ├── solucion_dod_releases_reuniones.sql
    │   └── bitacora_inmutable.sql
    └── revertir/
        ├── sesiones_revertir.sql
        ├── autenticacion_2fa_revertir.sql
        ├── autenticacion_2fa_intentos_revertir.sql
        ├── autenticacion_2fa_recuperacion_revertir.sql
        ├── consentimiento_privacidad_revertir.sql
        ├── preferencias_app_revertir.sql
        ├── preferencias_app_tema_revertir.sql
        ├── zona_horaria_opcional_revertir.sql
        ├── modo_flujo_continuo_revertir.sql
        ├── notificaciones_preferencias_canales_revertir.sql
        ├── notificaciones_preferencias_tipo_revertir.sql
        ├── columnas_tablero_predeterminadas_revertir.sql
        ├── planning_poker_revertir.sql
        ├── planning_poker_historial_revertir.sql
        ├── curso_scrum_revertir.sql
        ├── solucion_dod_releases_reuniones_revertir.sql
        └── bitacora_inmutable_revertir.sql
```

Los archivos en migraciones están divididos entre los ejecutables y sus reversiones (`migraciones/aplicar` y `migraciones/revertir`). No todas las
migraciones tienen reversión: `criterios_aceptacion.sql`,
`epicas_descripcion.sql`, `github_y_tutorial_por_rol.sql`,
`nombres_columnas_default.sql` y `reparar_codificacion_columna_revision.sql`
no tienen archivo de reversión.

---

## 2. Variables (PowerShell)

Pegar este bloque al inicio de una sesión de PowerShell y ajustar los valores marcados.

```powershell
# Ajustar estos valores antes de ejecutar
$PSQL     = "C:\Program Files\PostgreSQL\18\bin\psql.exe"   # cambiar 18 por su versión
$SERVIDOR = "localhost"
$PUERTO   = "5432"
$BD       = "scrum"                                     # nombre de la base
$SUPER    = "postgres"                                      # superusuario
$ADMIN    = "scrumflow_admin"                               # dueño de la estructura
$APP      = "scrumflow_app"                                 # usuario de la aplicación
$CARPETA  = "C:\Users\TU_USUARIO\Documentos\scrumflow\database" # cambiar la dirección a donde se encuentre database

# Codificación UTF-8 para que los acentos se vean bien
$env:PGCLIENTENCODING = "UTF8"

# Función para ejecutar un archivo y detenerse si hay error
function Ejecutar {
    param(
        [string]$Usuario,
        [string]$Ruta,
        [string[]]$Extra = @()
    )
    & $PSQL -h $SERVIDOR -p $PUERTO -U $Usuario -d $BD -v ON_ERROR_STOP=1 @Extra -f "$CARPETA\$Ruta"
    if ($LASTEXITCODE -ne 0) {
        throw "Error al ejecutar $Ruta. Corrige el problema antes de seguir."
    }
}
```

Para no escribir la contraseña en cada comando, puedes usar `$env:PGPASSWORD = "tu_contraseña"` antes de los comandos. Si prefieres no guardarla en texto, déjala vacía: `psql` te la pedirá cada vez.

---

## 3. Dónde debes estar ubicado

- **PowerShell:** los comandos usan la ruta completa (`$CARPETA\...`), así que no importa desde qué carpeta los ejecutes. Si escribes rutas relativas como `-f schema.sql`, primero entra a la carpeta con `cd $CARPETA`.
- **psql (pgAdmin 4):** los comandos `\i` y `\cd` se resuelven desde la carpeta donde se abrió psql, no desde donde tú estás. Por eso empieza con `\cd` a la carpeta `database` antes de cualquier `\i`.
- **Consola de pgAdmin, no el Query Tool:** las instrucciones `\i`, `\set`, `\cd` y `\password` solo funcionan en la consola de psql. El Query Tool de pgAdmin no las entiende.
- **Quién ejecuta cada paso:** los scripts de permisos (`permisos_aplicacion.sql`, `bitacora_permisos.sql`, `permisos_2fa.sql`) necesitan un superusuario. El resto puede correrse como `postgres` sin problema.
- **Los roles van primero:** `schema.sql` ya concede permisos a `scrumflow_app` (por ejemplo, sobre `review_delegaciones`), así que los dos roles deben existir antes de ejecutar `schema.sql`. Si no existen, `schema.sql` falla con `role "scrumflow_app" does not exist`.

---

## 4. Orden de ejecución

Ejecuta los pasos en orden. Cada uno depende de los anteriores.

| Paso | Archivo                                                         | Usuario    | Requisito                                       |
| ---- | --------------------------------------------------------------- | ---------- | ----------------------------------------------- |
| 0    | Crear los roles `scrumflow_app` y `scrumflow_admin`             | `postgres` | Ninguno                                         |
| 1    | Crear la base                                                   | `postgres` | Ninguno                                         |
| 2    | `schema.sql`                                                    | `postgres` | Roles del paso 0 y base vacía                   |
| 3    | `migraciones/aplicar/sesiones.sql`                              | `postgres` | `schema.sql`                                    |
| 4    | `migraciones/aplicar/autenticacion_2fa.sql`                     | `postgres` | `sesiones.sql`                                  |
| 5    | `migraciones/aplicar/autenticacion_2fa_intentos.sql`            | `postgres` | `autenticacion_2fa.sql`                         |
| 6    | `migraciones/aplicar/autenticacion_2fa_recuperacion.sql`        | `postgres` | `schema.sql`                                    |
| 7    | `migraciones/aplicar/consentimiento_privacidad.sql`             | `postgres` | `schema.sql`                                    |
| 8    | `migraciones/aplicar/preferencias_app.sql`                      | `postgres` | `schema.sql`                                    |
| 9    | `migraciones/aplicar/preferencias_app_tema.sql`                 | `postgres` | `schema.sql`                                    |
| 10   | `migraciones/aplicar/zona_horaria_opcional.sql`                 | `postgres` | `schema.sql`                                    |
| 11   | `migraciones/aplicar/modo_flujo_continuo.sql`                   | `postgres` | `schema.sql`                                    |
| 12   | `migraciones/aplicar/notificaciones_preferencias_canales.sql`   | `postgres` | `schema.sql`. **Debe ir antes que el paso 13.** |
| 13   | `migraciones/aplicar/notificaciones_preferencias_tipo.sql`      | `postgres` | Paso 12                                         |
| 14   | `migraciones/aplicar/columnas_tablero_predeterminadas.sql`      | `postgres` | `schema.sql`                                    |
| 15   | `migraciones/aplicar/nombres_columnas_default.sql`              | `postgres` | Paso 14                                         |
| 16   | `migraciones/aplicar/reparar_codificacion_columna_revision.sql` | `postgres` | Paso 14                                         |
| 17   | `migraciones/aplicar/epicas_descripcion.sql`                    | `postgres` | `schema.sql`                                    |
| 18   | `migraciones/aplicar/criterios_aceptacion.sql`                  | `postgres` | `schema.sql` (usa `historias`)                  |
| 19   | `migraciones/aplicar/planning_poker.sql`                        | `postgres` | `schema.sql`                                    |
| 20   | `migraciones/aplicar/planning_poker_historial.sql`              | `postgres` | Paso 19                                         |
| 21   | `migraciones/aplicar/curso_scrum.sql`                           | `postgres` | `schema.sql`                                    |
| 22   | `migraciones/aplicar/github_y_tutorial_por_rol.sql`             | `postgres` | `schema.sql`                                    |
| 23   | `migraciones/aplicar/solucion_dod_releases_reuniones.sql`       | `postgres` | `schema.sql`                                    |
| 24   | `migraciones/aplicar/bitacora_inmutable.sql`                    | `postgres` | `schema.sql`                                    |
| 25   | `seed.sql`                                                      | `postgres` | `schema.sql` y migraciones                      |
| 26   | `seed_bitacora.sql`                                             | `postgres` | Paso 25                                         |
| 27   | `seed_metricas.sql`                                             | `postgres` | Paso 25                                         |
| 28   | `seed_curso_scrum.sql`                                          | `postgres` | Paso 21                                         |
| 29   | `permisos_aplicacion.sql`                                       | `postgres` | Todas las tablas ya creadas                     |
| 30   | `bitacora_permisos.sql`                                         | `postgres` | Paso 29. Lleva variables (ver abajo).           |
| 31   | `permisos_2fa.sql`                                              | `postgres` | Paso 29                                         |
| 32   | Contraseña de `scrumflow_app`                                   | `postgres` | Paso 29                                         |

**Notas del orden:**

- Los permisos van al final porque `permisos_aplicacion.sql` transfiere las tablas al rol propietario. Si lo corres antes de crear las tablas, no tendrá efecto sobre ellas.
- Cada vez que agregues una migración nueva, vuelve a correr `permisos_aplicacion.sql` y después `bitacora_permisos.sql`.
- `bitacora_permisos.sql` necesita dos variables: `rol_app` y `rol_propietario`.
- `nombres_columnas_default.sql` renombra las columnas del tablero a Por empezar, En progreso, En revisión y Terminado (los nombres que hoy inserta la aplicación al crear un proyecto). En una base nueva no actualiza filas porque todavía no hay proyectos; en una base existente actualiza las columnas ya creadas.
- `github_y_tutorial_por_rol.sql` concede por sí misma los permisos de `curso_tutorial_progreso` a `scrumflow_app`; aun así, vuelve a correr `permisos_aplicacion.sql` después de agregarla.
- `seed-proyecto-nuevo.sql` es opcional: crea el Equipo Gamma y el Proyecto Demo Gamma con sprints, horas e impedimentos. Se ejecuta después de `seed.sql` y es seguro correrlo varias veces.

### Paso 0: crear los roles y la base (PowerShell)

```powershell
& $PSQL -h $SERVIDOR -p $PUERTO -U $SUPER -d postgres -c "CREATE ROLE scrumflow_app LOGIN PASSWORD 'TU_CLAVE';"
& $PSQL -h $SERVIDOR -p $PUERTO -U $SUPER -d postgres -c "CREATE ROLE scrumflow_admin NOLOGIN;"
& $PSQL -h $SERVIDOR -p $PUERTO -U $SUPER -d postgres -c "CREATE DATABASE $BD ENCODING 'UTF8' TEMPLATE template0;"
```

Usa la misma clave en `DATABASE_URL` del `.env`.

---

## 5. Ejecución completa en PowerShell

Con las variables y la función cargadas (sección 2), ejecuta:

```powershell
# Estructura
Ejecutar -Usuario $SUPER -Ruta "schema.sql"

# Migraciones
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\sesiones.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\autenticacion_2fa.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\autenticacion_2fa_intentos.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\autenticacion_2fa_recuperacion.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\consentimiento_privacidad.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\preferencias_app.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\preferencias_app_tema.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\zona_horaria_opcional.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\modo_flujo_continuo.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\notificaciones_preferencias_canales.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\notificaciones_preferencias_tipo.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\columnas_tablero_predeterminadas.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\nombres_columnas_default.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\reparar_codificacion_columna_revision.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\epicas_descripcion.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\criterios_aceptacion.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\planning_poker.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\planning_poker_historial.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\curso_scrum.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\github_y_tutorial_por_rol.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\solucion_dod_releases_reuniones.sql"
Ejecutar -Usuario $SUPER -Ruta "migraciones\aplicar\bitacora_inmutable.sql"

# Datos de prueba
Ejecutar -Usuario $SUPER -Ruta "seed.sql"
Ejecutar -Usuario $SUPER -Ruta "seed_bitacora.sql"
Ejecutar -Usuario $SUPER -Ruta "seed_metricas.sql"
Ejecutar -Usuario $SUPER -Ruta "seed_curso_scrum.sql"

# Permisos
Ejecutar -Usuario $SUPER -Ruta "permisos_aplicacion.sql" -Extra @("-v", "rol_app=$APP", "-v", "rol_propietario=$ADMIN")
Ejecutar -Usuario $SUPER -Ruta "bitacora_permisos.sql"   -Extra @("-v", "rol_app=$APP", "-v", "rol_propietario=$ADMIN")
Ejecutar -Usuario $SUPER -Ruta "permisos_2fa.sql"
```

Al terminar, asigna la contraseña del usuario de la aplicación. Es mejor hacerlo desde la consola de psql con `\password`, porque así no queda escrita en el historial de PowerShell:

```powershell
& $PSQL -h $SERVIDOR -p $PUERTO -U $SUPER -d $BD
```

Dentro de psql:

```
\password scrumflow_app
\q
```

---

## 6. Ejecución en la consola psql de pgAdmin 4

1. En pgAdmin, abre **Tools > PSQL Tool** (en algunas versiones aparece como **PSQL Tool** en el menú Tools; si no lo encuentras, usa PowerShell de la sección 5).
2. Pega los comandos en orden. Primero configura el entorno:

```
\encoding UTF8
\set ON_ERROR_STOP on
\cd "C:/Users/TU_USUARIO/Documentos/scrumflow/database"
\c scrumflow
```

3. Crea los roles (si aún no existen) y luego ejecuta los archivos. `\i` usa la ruta relativa a `\cd`:

```
CREATE ROLE scrumflow_app LOGIN PASSWORD 'TU_CLAVE';
CREATE ROLE scrumflow_admin NOLOGIN;
\i schema.sql
\i migraciones/aplicar/sesiones.sql
\i migraciones/aplicar/autenticacion_2fa.sql
\i migraciones/aplicar/autenticacion_2fa_intentos.sql
\i migraciones/aplicar/autenticacion_2fa_recuperacion.sql
\i migraciones/aplicar/consentimiento_privacidad.sql
\i migraciones/aplicar/preferencias_app.sql
\i migraciones/aplicar/preferencias_app_tema.sql
\i migraciones/aplicar/zona_horaria_opcional.sql
\i migraciones/aplicar/modo_flujo_continuo.sql
\i migraciones/aplicar/notificaciones_preferencias_canales.sql
\i migraciones/aplicar/notificaciones_preferencias_tipo.sql
\i migraciones/aplicar/columnas_tablero_predeterminadas.sql
\i migraciones/aplicar/nombres_columnas_default.sql
\i migraciones/aplicar/reparar_codificacion_columna_revision.sql
\i migraciones/aplicar/epicas_descripcion.sql
\i migraciones/aplicar/criterios_aceptacion.sql
\i migraciones/aplicar/planning_poker.sql
\i migraciones/aplicar/planning_poker_historial.sql
\i migraciones/aplicar/curso_scrum.sql
\i migraciones/aplicar/github_y_tutorial_por_rol.sql
\i migraciones/aplicar/solucion_dod_releases_reuniones.sql
\i migraciones/aplicar/bitacora_inmutable.sql
\i seed.sql
\i seed_bitacora.sql
\i seed_metricas.sql
\i seed_curso_scrum.sql
```

4. Permisos. `bitacora_permisos.sql` lee las variables con `\set`, así que defínelas antes:

```
\set rol_app scrumflow_app
\set rol_propietario scrumflow_admin
\i permisos_aplicacion.sql
\i bitacora_permisos.sql
\i permisos_2fa.sql
\password scrumflow_app
```

Si una instrucción falla, psql se detiene (`ON_ERROR_STOP`). Corrige el error y vuelve a empezar desde ese archivo. No todos los scripts son seguros de volver a correr: algunos cambian datos cada vez. Revisa el encabezado de cada archivo antes de repetirlo.

---

## 7. Verificación

Dentro de psql, conectado a `scrumflow`:

```
\dt
SELECT COUNT(*) FROM curso_lecciones;
SELECT COUNT(*) FROM curso_quizzes;
SELECT COUNT(*) FROM avisos_privacidad;
```

Después de todo el proceso, `curso_lecciones` debe tener 5 filas (lecciones 1 a 4 y la 999) y `curso_quizzes` debe tener 16 (4 preguntas por lección). Si tus números son distintos, revisa que `seed_curso_scrum.sql` se haya ejecutado completo. `avisos_privacidad` debe tener 0 filas hasta que publiques el aviso (ver el `README.md`, paso 6). En la verificación del 2 de diciembre de 2026 la base quedó con 56 tablas en total.

---

## 8. Revertir la base

Las reversiones se ejecutan en este orden. Revertir borra datos de las tablas que se eliminan.

| Paso | Archivo                                                                 | Qué borra                                                                         |
| ---- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1    | `migraciones/revertir/bitacora_inmutable_revertir.sql`                  | Solo el bloqueo de TRUNCATE                                                       |
| 2    | `permisos_2fa_revertir.sql`                                             | Permisos de `scrumflow_app` sobre tablas 2FA                                      |
| 3    | `migraciones/revertir/solucion_dod_releases_reuniones_revertir.sql`     | Columnas de DoD y solución, tablas `releases` y `eventos_participantes`           |
| 4    | `migraciones/revertir/curso_scrum_revertir.sql`                         | Tablas del curso y su progreso                                                    |
| 5    | `migraciones/revertir/planning_poker_historial_revertir.sql`            | Índice parcial; restaura UNIQUE si es posible                                     |
| 6    | `migraciones/revertir/planning_poker_revertir.sql`                      | Tablas de Planning Poker y sus votos                                              |
| 7    | `migraciones/revertir/columnas_tablero_predeterminadas_revertir.sql`    | Columnas predeterminadas sin tareas                                               |
| 8    | `migraciones/revertir/notificaciones_preferencias_tipo_revertir.sql`    | Claves de desviación e impedimento                                                |
| 9    | `migraciones/revertir/notificaciones_preferencias_canales_revertir.sql` | Vuelve a las claves globales                                                      |
| 10   | `migraciones/revertir/modo_flujo_continuo_revertir.sql`                 | Columna `modo_flujo` de proyectos                                                 |
| 11   | `migraciones/revertir/zona_horaria_opcional_revertir.sql`               | Vuelve a poner zona horaria obligatoria                                           |
| 12   | `migraciones/revertir/preferencias_app_tema_revertir.sql`               | Restaura el `DEFAULT` anterior (tema "sistema"). No cambia los valores guardados. |
| 13   | `migraciones/revertir/preferencias_app_revertir.sql`                    | No borra la columna ni sus datos                                                  |
| 14   | `migraciones/revertir/consentimiento_privacidad_revertir.sql`           | Tabla `avisos_privacidad` y columnas de consentimiento                            |
| 15   | `migraciones/revertir/autenticacion_2fa_recuperacion_revertir.sql`      | Tabla de recuperación                                                             |
| 16   | `migraciones/revertir/autenticacion_2fa_intentos_revertir.sql`          | Tabla de intentos por usuario                                                     |
| 17   | `migraciones/revertir/autenticacion_2fa_revertir.sql`                   | Tablas 2FA                                                                        |
| 18   | `migraciones/revertir/sesiones_revertir.sql`                            | Tabla de sesiones                                                                 |

Los permisos de `permisos_aplicacion.sql` y `bitacora_permisos.sql` no tienen reversión. Los datos de prueba (`seed*.sql`) no tienen reversión; se van junto con las tablas que llenan. Las migraciones `criterios_aceptacion.sql`, `epicas_descripcion.sql`, `github_y_tutorial_por_rol.sql`, `nombres_columnas_default.sql` y `reparar_codificacion_columna_revision.sql` no tienen archivo de reversión.

Para ejecutarlas en PowerShell, usa la misma función `Ejecutar`, con las rutas de la tabla.

---

## 9. Pendientes y advertencias

- **Migración de canales en una base nueva:** `schema.sql` ya trae el formato por canal, así que `notificaciones_preferencias_canales.sql` no cambia nada en una base creada desde `schema.sql`. Solo aplica a bases antiguas con claves globales.
- **Contraseñas:** no dejes contraseñas en archivos que compartas. Usa `\password` o la variable `PGPASSWORD` solo durante la sesión.
- **Probar antes de producción:** la secuencia completa de este documento se ejecutó en un PostgreSQL 16 real el 2 de diciembre de 2026 sin errores (56 tablas, 5 lecciones, 16 quizzes). Si cambias el orden o agregas migraciones, vuelve a verificar con los conteos de la sección 7 antes de dar la base por buena.
