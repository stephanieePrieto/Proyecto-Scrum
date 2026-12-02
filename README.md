# ScrumFlow

Plataforma web para gestionar proyectos Scrum/Kanban en equipo: equipos, proyectos,
backlog, sprints, tablero Kanban, Planning Poker, horas, métricas, impedimentos,
reuniones, releases, curso de Scrum con certificado e integración con GitHub.

> **Instalación verificada desde cero el 1–2 de diciembre de 2026** (PostgreSQL 16,
> Node 24): base creada con 56 tablas, curso con 5 lecciones y 16 quizzes,
> `GET /api/salud` en `ok`, registro `201`, login `200` y latido `204`.
> Los pasos de abajo son los que se ejecutaron en esa verificación.

---

## Qué hace

- **Cuentas:** registro e inicio de sesión con JWT, aviso de privacidad versionado
  (hay que aceptarlo para usar la app), eliminación de cuenta con anonimización,
  autenticación en dos pasos (TOTP, código por correo, códigos de respaldo y
  dispositivos de confianza de 14 días).
- **Equipos y proyectos:** roles por proyecto (Scrum Master, Product Owner,
  Developer). Al elegir un proyecto se muestra el panel de ese rol y el menú solo
  muestra lo que ese rol puede usar. Cada persona solo ve los proyectos en los
  que participa.
- **Backlog:** épicas con descripción, historias con criterios de aceptación
  individuales, priorización y Definition of Done por proyecto, sprint e historia.
- **Sprints:** creación y activación (un solo sprint activo por proyecto),
  capacidad del equipo frente a lo comprometido, cierre de sprint.
- **Tablero Kanban:** columnas Por empezar, En progreso, En revisión y Terminado,
  con límite WIP, filtros por sprint y tarjetas con puntos y épica.
- **Planning Poker:** voto secreto, revelado simultáneo y re-voto.
- **Seguimiento:** registro de horas reales, burndown de horas y de puntos,
  métricas y gráficas por proyecto, sprint y persona.
- **Impedimentos, reuniones y releases:** impedimentos con solución, reuniones
  Scrum en el calendario y releases con sprints agrupados.
- **Curso de Scrum:** 4 lecciones, quizzes por lección y quiz final integrador;
  el certificado se emite con 95% o más. Tutorial de la app por rol.
- **GitHub:** cada proyecto puede enlazar un repositorio público y ver sus
  commits y participación (caché de 5 minutos).
- **Tiempo real y auditoría:** notificaciones por Socket.io y bitácora de
  auditoría inmutable (se conserva 12 meses tras eliminar una cuenta).
- **Respaldos:** exportación diaria automática en JSON (se guardan los 10
  archivos más recientes) y restauración con `npm run backup:restaurar`.

## Tecnologías

- **Backend:** Node.js 20 o superior (verificado con Node 24.22.1 y npm 10.9.4),
  Express 5, PostgreSQL 16 o superior (verificado con 16; el equipo usa 18 en
  Windows), Socket.io, `pg`, `jsonwebtoken`, `bcryptjs`, `otplib`, `nodemailer`.
- **Frontend:** HTML, CSS y JavaScript sin framework, servido por el mismo
  servidor (carpeta `public/`).
- **Pruebas:** Jest y Supertest (`npm test`).

## Estructura

```text
src/
├── server.js            # Entrada: servidor HTTPS + sockets + planificador de respaldos
├── app.js               # App Express: monta cada módulo como /api/<nombre>
├── config/              # env.js (variables) y db.js (pool de PostgreSQL)
├── middlewares/         # autenticar, identificar, auditar, permisos
├── modulos/             # auth, usuarios, equipos, proyectos, sprints, tablero,
│                        # historias, tareas, poker, horas, metricas, impedimentos,
│                        # reuniones, releases, curso-scrum, github, notificaciones...
├── services/            # respaldo.service.js (respaldos y monitor de disponibilidad)
└── sockets/             # notificaciones en tiempo real
public/                  # páginas, CSS y JS del frontend
database/
├── schema.sql           # estructura base
├── migraciones/aplicar/ # 22 migraciones (y migraciones/revertir/ para deshacerlas)
├── seed*.sql            # datos iniciales y de demostración
├── permisos_aplicacion.sql / bitacora_permisos.sql / permisos_2fa.sql
scripts/
├── publicar-aviso-privacidad.js
└── respaldo-cli.js
docs/                    # documentación (ver "Documentación" abajo)
```

## Puesta en marcha desde cero

### 1. Requisitos

- Node.js 20 LTS o superior y npm.
- PostgreSQL 16 o superior, con `psql` disponible.
- `openssl` para generar los certificados locales.
- Git.

### 2. Clonar e instalar dependencias

```bash
git clone https://github.com/stephanieePrieto/Proyecto-Scrum.git
cd Proyecto-Scrum
npm install
```

### 3. Archivo `.env`

Copia el ejemplo y ajusta los valores (`.env` está en `.gitignore`, nunca se sube):

```bash
cp .env.example .env
```

| Variable                                               | Qué es                                                                  | Valor de ejemplo / por defecto                                                            |
| ------------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `NODE_ENV`                                             | Entorno                                                                 | `development`                                                                             |
| `PORT`                                                 | Puerto HTTP (redirección)                                               | `3000`                                                                                    |
| `DATABASE_URL`                                         | Conexión a PostgreSQL                                                   | `postgresql://scrumflow_app:TU_CLAVE@localhost:5432/scrum`                                |
| `JWT_SECRET` / `JWT_REFRESH_SECRET`                    | Secretos de los tokens (en producción, mínimo 32 caracteres aleatorios) | generar valores propios                                                                   |
| `APP_URL`                                              | URL pública de la app                                                   | `https://localhost:3000`                                                                  |
| `HTTPS_ACTIVO`                                         | Servir por HTTPS                                                        | `true`                                                                                    |
| `HTTPS_PUERTO`                                         | Puerto HTTPS (con `.env.example`, `3000`)                               | `3000`                                                                                    |
| `SSL_KEY_PATH` / `SSL_CERT_PATH`                       | Certificado local                                                       | `./certs/localhost-key.pem` y `./certs/localhost.pem`                                     |
| `FORZAR_HTTPS`                                         | Redirigir HTTP a HTTPS                                                  | `false`                                                                                   |
| `CORREO_MODO`                                          | `consola` (simula el envío, para desarrollo) o `smtp` (envío real)      | `consola`                                                                                 |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USUARIO`, `SMTP_CLAVE` | Correo real (solo si `CORREO_MODO=smtp`)                                | ver `.env.example`                                                                        |
| `TOTP_ENCRYPTION_KEY`                                  | Clave de 32 bytes en base64 para cifrar secretos TOTP                   | generar con `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"` |
| `TOKEN_2FA_TEMPORAL_MINUTOS`                           | Vida del token temporal de 2FA                                          | `15` en `.env.example` (5 si no se define)                                                |
| `OTP_CORREO_MINUTOS`                                   | Vida del código OTP por correo                                          | `3`                                                                                       |
| `MAX_INTENTOS_2FA`                                     | Intentos fallidos de 2FA antes del bloqueo                              | `5`                                                                                       |
| `GITHUB_TOKEN`                                         | Token de solo lectura para la integración con GitHub (opcional)         | ver `docs/integracion-github.md`                                                          |

### 4. Certificados locales (HTTPS)

El servidor arranca por HTTPS y lee el certificado de `./certs/`. Sin
certificado, avisa al arrancar y el TLS no funciona. Genera uno autofirmado
para desarrollo (los navegadores mostrarán una advertencia: hay que aceptar
el riesgo para `localhost`):

```bash
mkdir -p certs
openssl req -x509 -newkey rsa:2048 \
  -keyout certs/localhost-key.pem -out certs/localhost.pem \
  -days 365 -nodes -subj "/CN=localhost"
```

`certs/` también está en `.gitignore`.

### 5. Base de datos

> El detalle completo (versión Windows con PowerShell y pgAdmin, orden de
> reversión y verificación) está en `docs/ejecucion-base-de-datos.md`.

**La forma rápida: un solo comando.** El script
`scripts/instalar-base-datos.mjs` (`npm run db:setup`) crea los roles y la
base si no existen, ejecuta `schema.sql`, las 22 migraciones, los seeds y
los permisos en el orden verificado, pone la contraseña del rol de la
aplicación y comprueba al final que la instalación quedó completa (56
tablas, curso con 5 lecciones y 16 quizzes) y que el rol puede conectarse.
Al final muestra la línea `DATABASE_URL` para el `.env`:

```bash
# La contraseña del superusuario va en PGPASSWORD (o en .pgpass)
export PGPASSWORD=TU_CLAVE_POSTGRES
npm run db:setup
# Con otro nombre de base, sin seeds, o con una clave propia para el rol:
npm run db:setup -- --db scrum --sin-seeds --clave-app TU_CLAVE_APP
npm run db:setup -- --ayuda
```

El script se puede volver a correr sin problema: si los roles y la base ya
existen, los reutiliza.

**Si prefieres hacerlo a mano**, abajo va el resumen en Linux/macOS con
`psql`. Los scripts se ejecutan como superusuario (`postgres`) con
`-v ON_ERROR_STOP=1` para que se detenga al primer error.

**5.1. Crear los roles y la base.** Los roles deben existir **antes** de
`schema.sql`, porque ese archivo ya les concede permisos:

```bash
sudo -u postgres psql -tAc "CREATE ROLE scrumflow_app LOGIN PASSWORD 'TU_CLAVE'"
sudo -u postgres psql -tAc "CREATE ROLE scrumflow_admin NOLOGIN"
sudo -u postgres psql -tAc "CREATE DATABASE scrum ENCODING 'UTF8' TEMPLATE template0"
```

Usa el mismo nombre de base y la misma clave en `DATABASE_URL` (paso 3).
El nombre `scrum` es el del ejemplo; puede ser otro.

**5.2. Estructura base y migraciones, en este orden.** La carpeta
`database/migraciones/aplicar/` tiene 22 migraciones; el orden importa
algunas dependen de las anteriores:

```bash
cd database
for f in schema.sql \
  migraciones/aplicar/sesiones.sql \
  migraciones/aplicar/autenticacion_2fa.sql \
  migraciones/aplicar/autenticacion_2fa_intentos.sql \
  migraciones/aplicar/autenticacion_2fa_recuperacion.sql \
  migraciones/aplicar/consentimiento_privacidad.sql \
  migraciones/aplicar/preferencias_app.sql \
  migraciones/aplicar/preferencias_app_tema.sql \
  migraciones/aplicar/zona_horaria_opcional.sql \
  migraciones/aplicar/modo_flujo_continuo.sql \
  migraciones/aplicar/notificaciones_preferencias_canales.sql \
  migraciones/aplicar/notificaciones_preferencias_tipo.sql \
  migraciones/aplicar/columnas_tablero_predeterminadas.sql \
  migraciones/aplicar/nombres_columnas_default.sql \
  migraciones/aplicar/reparar_codificacion_columna_revision.sql \
  migraciones/aplicar/epicas_descripcion.sql \
  migraciones/aplicar/criterios_aceptacion.sql \
  migraciones/aplicar/planning_poker.sql \
  migraciones/aplicar/planning_poker_historial.sql \
  migraciones/aplicar/curso_scrum.sql \
  migraciones/aplicar/github_y_tutorial_por_rol.sql \
  migraciones/aplicar/solucion_dod_releases_reuniones.sql \
  migraciones/aplicar/bitacora_inmutable.sql; do
  sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 -f "$f" || break
done
```

**5.3. Datos iniciales:**

```bash
for f in seed.sql seed_bitacora.sql seed_metricas.sql seed_curso_scrum.sql; do
  sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 -f "$f" || break
done
```

Opcional, para un proyecto de demostración (Equipo Gamma, con sprints
cerrados, horas y un impedimento), después de `seed.sql`:

```bash
sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 -f seed-proyecto-nuevo.sql
```

**5.4. Permisos.** Van al final, porque `permisos_aplicacion.sql` transfiere
las tablas al rol propietario. Cada vez que agregues una migración nueva,
vuelve a correr `permisos_aplicacion.sql` y después `bitacora_permisos.sql`:

```bash
sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 \
  -v rol_app=scrumflow_app -v rol_propietario=scrumflow_admin \
  -f permisos_aplicacion.sql
sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 \
  -v rol_app=scrumflow_app -v rol_propietario=scrumflow_admin \
  -f bitacora_permisos.sql
sudo -u postgres psql -d scrum -v ON_ERROR_STOP=1 -f permisos_2fa.sql
```

**5.5. Contraseña del usuario de la aplicación.** Hazlo desde `psql` para que
no quede en el historial del shell:

```bash
sudo -u postgres psql -d scrum
```

Dentro de `psql`:

```
\password scrumflow_app
\q
```

**5.6. Verificación.** Dentro de `psql`, conectado a la base:

```
\dt
SELECT COUNT(*) FROM curso_lecciones;   -- debe dar 5 (lecciones 1 a 4 y la 999)
SELECT COUNT(*) FROM curso_quizzes;     -- debe dar 16 (4 preguntas por lección)
```

En la verificación del 2 de diciembre de 2026 la base quedó con 56 tablas.

### 6. Publicar el aviso de privacidad

Sin un aviso publicado no se puede registrar nadie: el registro exige aceptar
la versión vigente. El texto está en `docs/avisos-privacidad/aviso-v1.0.txt`
(para publicar otra versión, crea `aviso-v1.1.txt` con el mismo formato):

```bash
node scripts/publicar-aviso-privacidad.js --version v1.0 \
  --archivo docs/avisos-privacidad/aviso-v1.0.txt --sin-correo
```

Con `--sin-correo` no se avisa por correo a los usuarios existentes. Sin esa
opción, el script intenta enviar el aviso con la configuración de correo del
`.env` (ver `CORREO_MODO` arriba).

### 7. Arrancar el servidor

```bash
npm run dev    # desarrollo, reinicia al cambiar archivos
# o
npm start      # producción
```

Abre `https://localhost:3000` (acepta la advertencia del certificado
autofirmado). Para comprobar que el servidor y la base están bien:

```bash
curl -k https://localhost:3000/api/salud
# {"estado":"ok","baseDeDatos":"conectada","ahora":"..."}
```

### 8. Primeros pasos en la app

1. Regístrate desde la página de registro (acepta el aviso de privacidad v1.0).
2. Crea un equipo y añade a tus compañeras y compañeros.
3. Crea un proyecto dentro del equipo: quien lo crea queda registrado como
   Scrum Master. Invita a los demás con su rol (Product Owner o Developer);
   cada invitado ve el proyecto solo después de aceptar la invitación.
4. Dentro del proyecto, el panel cambia según tu rol; crea épicas e historias,
   abre un sprint y mueve las tarjetas en el tablero.

## Pruebas

```bash
npm test       # Jest con cobertura
npm run test:ci
```

## Respaldos

```bash
npm run backup:crear      # exporta la base a backups/respaldo-manual-<fecha>.json
npm run backup:listar
npm run backup:limpiar    # conserva los 10 más recientes
npm run backup:restaurar  # npm run backup:restaurar <archivo.json>
```

El servidor también genera un respaldo automático cada 24 horas desde que
arranca. El detalle está en `docs/respaldo.md`.

## Documentación

| Documento                               | Contenido                                                                                                      |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `docs/ejecucion-base-de-datos.md`       | Creación de la base paso a paso (Windows/PowerShell y pgAdmin), orden de migraciones, reversión y verificación |
| `docs/api-2fa.md`                       | Endpoints de la autenticación en dos pasos                                                                     |
| `docs/implementacion-2fa.md`            | Cómo está implementado el 2FA (tablas, rutas, cifrado, bloqueos)                                               |
| `docs/integracion-github.md`            | Conectar un repositorio público de GitHub a un proyecto                                                        |
| `docs/respaldo.md`                      | Plan de continuidad, respaldos y restauración                                                                  |
| `docs/respuestas-curso-scrum.md`        | Solucionario del curso de Scrum (quizzes y quiz final)                                                         |
| `docs/avisos-privacidad/aviso-v1.0.txt` | Texto vigente del aviso de privacidad                                                                          |

## Solución de problemas

- **El servidor no arranca: "No se pudo conectar a PostgreSQL"** — revisa
  `DATABASE_URL` en `.env` y que PostgreSQL esté corriendo. El usuario
  `scrumflow_app` debe tener su contraseña asignada (paso 5.5).
- **`psql: schema.sql: ERROR: role "scrumflow_app" does not exist`** — faltó
  crear los roles antes de `schema.sql` (paso 5.1).
- **El navegador no abre `https://localhost:3000`** — el servidor siempre sirve
  por HTTPS, así que genera los certificados del paso 4 aunque sea para
  desarrollo local, y acepta la advertencia del certificado autofirmado.
  `HTTPS_ACTIVO=false` solo desactiva la redirección de HTTP a HTTPS, no
  convierte el servidor en HTTP.
- **El registro responde `409 AVISO_CAMBIADO`** — no hay un aviso publicado o
  la versión aceptada no es la vigente; publica el aviso (paso 6).
- **Las rutas protegidas responden `403 AVISO_PENDIENTE`** — la cuenta no ha
  aceptado el aviso vigente; inicia sesión y acéptalo.
- **El tablero muestra `En revisiÃ³n`** — aplica
  `migraciones/aplicar/reparar_codificacion_columna_revision.sql` (es seguro
  volver a correrlo).
- **Después de agregar una migración nueva**, vuelve a correr
  `permisos_aplicacion.sql` y `bitacora_permisos.sql` (paso 5.4).
