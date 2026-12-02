/**
 * @file scripts/instalar-base-datos.mjs
 * @description Instala la base de datos de ScrumFlow desde cero con un solo
 *   comando: crea los roles y la base de datos (si no existen), ejecuta
 *   database/schema.sql, las 22 migraciones en el orden verificado, los
 *   seeds y los scripts de permisos, y comprueba al final que la
 *   instalación quedó completa (56 tablas, curso con 5 lecciones y
 *   16 quizzes) y que el rol de la aplicación puede conectarse.
 *
 *   Uso:
 *     npm run db:setup
 *     npm run db:setup -- --db scrum --sin-seeds
 *     npm run db:setup -- --ayuda
 *
 *   La contraseña del superusuario se toma de PGPASSWORD (o de .pgpass);
 *   la del rol de la aplicación, de --clave-app o de SCRUMFLOW_APP_PASSWORD.
 *   Si no se da ninguna, se genera una aleatoria y se muestra al final
 *   junto con la línea DATABASE_URL para el .env.
 *
 *   Requisitos: PostgreSQL 16+ y psql en el PATH (o --psql con la ruta).
 *   En Windows, si psql no está en el PATH, usa por ejemplo:
 *     --psql "C:\Program Files\PostgreSQL\18\bin\psql.exe"
 */

import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR_BASE = join(RAIZ, "database");
const DIR_MIGRACIONES = join(DIR_BASE, "migraciones", "aplicar");

// Orden verificado de instalación (2026-12-02). No cambiar el orden:
// notificaciones_preferencias_canales.sql debe ir antes que
// notificaciones_preferencias_tipo.sql, y columnas_tablero_predeterminadas.sql
// antes que nombres_columnas_default.sql.
const MIGRACIONES = [
    "sesiones.sql",
    "autenticacion_2fa.sql",
    "autenticacion_2fa_intentos.sql",
    "autenticacion_2fa_recuperacion.sql",
    "consentimiento_privacidad.sql",
    "preferencias_app.sql",
    "preferencias_app_tema.sql",
    "zona_horaria_opcional.sql",
    "modo_flujo_continuo.sql",
    "notificaciones_preferencias_canales.sql",
    "notificaciones_preferencias_tipo.sql",
    "columnas_tablero_predeterminadas.sql",
    "nombres_columnas_default.sql",
    "reparar_codificacion_columna_revision.sql",
    "epicas_descripcion.sql",
    "criterios_aceptacion.sql",
    "planning_poker.sql",
    "planning_poker_historial.sql",
    "curso_scrum.sql",
    "github_y_tutorial_por_rol.sql",
    "solucion_dod_releases_reuniones.sql",
    "bitacora_inmutable.sql",
];

const SEEDS = [
    "seed.sql",
    "seed_bitacora.sql",
    "seed_metricas.sql",
    "seed_curso_scrum.sql",
];

const AYUDA = `
Uso: node scripts/instalar-base-datos.mjs [opciones]

Opciones:
  --db <nombre>        Nombre de la base de datos (por defecto: scrum)
  --host <host>        Servidor PostgreSQL (por defecto: el de PGHOST o socket local)
  --puerto <puerto>    Puerto (por defecto: el de PGPORT o 5432)
  --usuario <usuario>  Superusuario para crear roles y base (por defecto: postgres)
  --rol-app <rol>      Rol de la aplicación (por defecto: scrumflow_app)
  --rol-admin <rol>    Rol propietario de las tablas (por defecto: scrumflow_admin)
  --clave-app <clave>  Contraseña del rol de la aplicación (por defecto: la de
                       SCRUMFLOW_APP_PASSWORD, o se genera una aleatoria)
  --psql <ruta>        Ruta al ejecutable psql (por defecto: psql en el PATH)
  --sin-seeds          No ejecuta los seeds (sin datos de ejemplo ni curso)
  --ayuda              Muestra esta ayuda

La contraseña del superusuario se toma de PGPASSWORD (o de .pgpass).
`;

function leerOpciones(argv) {
    const opciones = {
        db: process.env.SCRUMFLOW_DB || "scrum",
        host: process.env.PGHOST || null,
        puerto: process.env.PGPORT || "5432",
        usuario: process.env.PGUSER || "postgres",
        rolApp: "scrumflow_app",
        rolAdmin: "scrumflow_admin",
        claveApp: process.env.SCRUMFLOW_APP_PASSWORD || null,
        psql: process.env.PSQL || "psql",
        sinSeeds: false,
    };
    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        const valor = argv[i + 1];
        if (arg === "--ayuda" || arg === "-h") {
            console.log(AYUDA);
            process.exit(0);
        } else if (arg === "--sin-seeds") {
            opciones.sinSeeds = true;
        } else if (arg === "--db") {
            opciones.db = valor; i += 1;
        } else if (arg === "--host") {
            opciones.host = valor; i += 1;
        } else if (arg === "--puerto") {
            opciones.puerto = valor; i += 1;
        } else if (arg === "--usuario") {
            opciones.usuario = valor; i += 1;
        } else if (arg === "--rol-app") {
            opciones.rolApp = valor; i += 1;
        } else if (arg === "--rol-admin") {
            opciones.rolAdmin = valor; i += 1;
        } else if (arg === "--clave-app") {
            opciones.claveApp = valor; i += 1;
        } else if (arg === "--psql") {
            opciones.psql = valor; i += 1;
        } else {
            console.error(`Opción desconocida: ${arg}\n${AYUDA}`);
            process.exit(2);
        }
    }
    return opciones;
}

function escaparLiteral(texto) {
    return `'${String(texto).replace(/'/g, "''")}'`;
}

function errorPsql(resultado, paso) {
    console.error(`\n[ERROR] Falló el paso: ${paso}`);
    const salida = [resultado.stdout, resultado.stderr].filter(Boolean).join("\n");
    const lineas = salida.trim().split("\n");
    console.error(lineas.slice(-25).join("\n") || "(sin salida de psql)");
    process.exit(1);
}

function psql(opciones, base, args, envExtra = {}) {
    const comunes = [];
    if (opciones.host) comunes.push("-h", opciones.host);
    comunes.push("-p", opciones.puerto, "-U", opciones.usuario);
    if (base) comunes.push("-d", base);
    const resultado = spawnSync(opciones.psql, [...comunes, ...args], {
        encoding: "utf8",
        env: { ...process.env, ...envExtra },
    });
    if (resultado.error) {
        if (resultado.error.code === "ENOENT") {
            console.error(
                `\n[ERROR] No se encontró psql (${opciones.psql}).\n` +
                "Instala PostgreSQL y agrega su carpeta bin al PATH, o pasa la ruta con --psql.\n" +
                "En Windows suele ser: --psql \"C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe\"",
            );
            process.exit(1);
        }
        throw resultado.error;
    }
    return resultado;
}

function consulta(opciones, base, sql, envExtra = {}) {
    const resultado = psql(opciones, base, ["-t", "-A", "-c", sql], envExtra);
    if (resultado.status !== 0) errorPsql(resultado, `consulta: ${sql}`);
    return resultado.stdout.trim();
}

function ejecutarArchivo(opciones, base, ruta, variables = {}) {
    const args = ["-v", "ON_ERROR_STOP=1", "-f", ruta];
    for (const [clave, valor] of Object.entries(variables)) {
        args.push("-v", `${clave}=${valor}`);
    }
    const resultado = psql(opciones, base, args);
    if (resultado.status !== 0) errorPsql(resultado, ruta);
}

function paso(nombre, fn) {
    process.stdout.write(`- ${nombre} ... `);
    fn();
    console.log("OK");
}

function generarClave() {
    return randomBytes(18).toString("hex");
}

function main() {
    const opciones = leerOpciones(process.argv.slice(2));
    console.log(`Instalando la base de datos "${opciones.db}" de ScrumFlow...\n`);

    // 1. Roles (solo si no existen).
    paso(`Roles ${opciones.rolApp} y ${opciones.rolAdmin}`, () => {
        for (const [rol, login] of [
            [opciones.rolApp, "LOGIN"],
            [opciones.rolAdmin, "NOLOGIN"],
        ]) {
            const existe = consulta(
                opciones,
                "postgres",
                `SELECT 1 FROM pg_roles WHERE rolname = ${escaparLiteral(rol)}`,
            );
            if (!existe) {
                const resultado = psql(opciones, "postgres", [
                    "-v",
                    "ON_ERROR_STOP=1",
                    "-c",
                    `CREATE ROLE ${rol} ${login};`,
                ]);
                if (resultado.status !== 0) errorPsql(resultado, `CREATE ROLE ${rol}`);
            }
        }
    });

    // 2. Base de datos (solo si no existe).
    paso(`Base de datos ${opciones.db}`, () => {
        const existe = consulta(
            opciones,
            "postgres",
            `SELECT 1 FROM pg_database WHERE datname = ${escaparLiteral(opciones.db)}`,
        );
        if (!existe) {
            const resultado = psql(opciones, "postgres", [
                "-v",
                "ON_ERROR_STOP=1",
                "-c",
                `CREATE DATABASE ${opciones.db} OWNER ${opciones.rolAdmin};`,
            ]);
            if (resultado.status !== 0) errorPsql(resultado, `CREATE DATABASE ${opciones.db}`);
        }
    });

    // 3. Esquema base.
    paso("database/schema.sql", () => {
        ejecutarArchivo(opciones, opciones.db, join(DIR_BASE, "schema.sql"));
    });

    // 4. Migraciones, en el orden verificado.
    for (const archivo of MIGRACIONES) {
        paso(`Migración ${archivo}`, () => {
            ejecutarArchivo(opciones, opciones.db, join(DIR_MIGRACIONES, archivo));
        });
    }

    // 5. Seeds (datos de ejemplo y curso).
    if (!opciones.sinSeeds) {
        for (const archivo of SEEDS) {
            paso(`Seed ${archivo}`, () => {
                ejecutarArchivo(opciones, opciones.db, join(DIR_BASE, archivo));
            });
        }
    } else {
        console.log("- Seeds omitidos (--sin-seeds).");
    }

    // 6. Permisos.
    const variables = {
        rol_app: opciones.rolApp,
        rol_propietario: opciones.rolAdmin,
    };
    paso("database/permisos_aplicacion.sql", () => {
        ejecutarArchivo(opciones, opciones.db, join(DIR_BASE, "permisos_aplicacion.sql"), variables);
    });
    paso("database/bitacora_permisos.sql", () => {
        ejecutarArchivo(opciones, opciones.db, join(DIR_BASE, "bitacora_permisos.sql"), variables);
    });
    paso("database/permisos_2fa.sql", () => {
        ejecutarArchivo(opciones, opciones.db, join(DIR_BASE, "permisos_2fa.sql"));
    });

    // 7. Contraseña del rol de la aplicación.
    const claveGenerada = !opciones.claveApp;
    if (claveGenerada) opciones.claveApp = generarClave();
    paso(`Contraseña de ${opciones.rolApp}`, () => {
        const resultado = psql(opciones, "postgres", [
            "-v",
            "ON_ERROR_STOP=1",
            "-c",
            `ALTER ROLE ${opciones.rolApp} PASSWORD ${escaparLiteral(opciones.claveApp)};`,
        ]);
        if (resultado.status !== 0) errorPsql(resultado, `ALTER ROLE ${opciones.rolApp}`);
    });

    // 8. Verificación final.
    console.log("\nVerificando la instalación:");
    const tablas = consulta(
        opciones,
        opciones.db,
        "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'",
    );
    console.log(`- Tablas: ${tablas}`);
    if (!opciones.sinSeeds) {
        const lecciones = consulta(opciones, opciones.db, "SELECT count(*) FROM curso_lecciones");
        const quizzes = consulta(opciones, opciones.db, "SELECT count(*) FROM curso_quizzes");
        const avisos = consulta(opciones, opciones.db, "SELECT count(*) FROM avisos_privacidad");
        console.log(`- Lecciones del curso: ${lecciones} (se esperan 5)`);
        console.log(`- Quizzes del curso: ${quizzes} (se esperan 16)`);
        console.log(`- Avisos de privacidad publicados: ${avisos} (se esperan 0)`);
        if (lecciones !== "5" || quizzes !== "16") {
            console.error("\n[ERROR] El curso no quedó completo. Revisa los seeds.");
            process.exit(1);
        }
    }
    const conexionApp = psql(
        opciones,
        opciones.db,
        ["-t", "-A", "-c", "SELECT 1"],
        { PGUSER: opciones.rolApp, PGPASSWORD: opciones.claveApp },
    );
    if (conexionApp.status !== 0 || conexionApp.stdout.trim() !== "1") {
        errorPsql(conexionApp, `conexión como ${opciones.rolApp}`);
    }
    console.log(`- Conexión como ${opciones.rolApp}: OK`);

    console.log("\nInstalación completa.");
    console.log("Para el .env del proyecto:");
    const host = opciones.host || "localhost";
    console.log(
        `DATABASE_URL=postgresql://${opciones.rolApp}:${opciones.claveApp}@${host}:${opciones.puerto}/${opciones.db}`,
    );
    if (claveGenerada) {
        console.log(
            "\nLa contraseña del rol de la aplicación se generó automáticamente; guárdala en un lugar seguro.",
        );
    }
    console.log(
        "\nSiguiente paso: publica el aviso de privacidad con\n" +
        "  node scripts/publicar-aviso-privacidad.js --version v1.0 --archivo docs/avisos-privacidad/aviso-v1.0.txt --sin-correo",
    );
}

main();
