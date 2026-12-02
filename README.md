# Plantilla de Login & Control de Usuarios

> Última actualización: 2026-11-04.

Base full-stack de código abierto con **autenticación con sesiones por cookie**, **control de acceso basado en roles (RBAC)** (roles `admin` / `usuario`) y **auditoría** de acciones integrado en una interfaz moderna y responsiva.

Esta plantilla está diseñada para servir como punto de partida para cualquier sistema web que requiera control de acceso y gestión de usuarios.

## Características principales

- **Autenticación robusta**: Login por email o cédula, cookie de sesión `HttpOnly` y sesión persistente de 8 horas.
- **Panel Administrativo (CRUD)**: Gestión completa de usuarios (creación, edición, consulta, activación/desactivación) protegida para roles de administrador.
- **Dashboard de Control**: Estadísticas básicas en tiempo real (usuarios registrados, activos, eventos de auditoría).
- **Diseño Moderno & Responsivo**: Interfaz fluida y limpia, sidebar colapsable, menú adaptativo y alertas de sistema.
- **Sistema de Auditoría**: Registro automático de eventos clave en el sistema para control de seguridad.
- **Validación robusta**: Validación de esquemas tanto en frontend como en backend usando Zod.
- **Gestión de Estado**: Manejo de estado del cliente mediante Zustand (`authStore`, `userStore`, `uiStore`).
- **Seguridad**: Implementación de Helmet, rate-limiting contra ataques de fuerza bruta y saneamiento de consultas de MongoDB.

## Stack Tecnológico

| Capa | Tecnologías utilizadas |
|------|-------------|
| **Backend** | Node.js (ESM) + Express 4 + Mongoose 8 + Zod |
| **Frontend** | React 18 + Vite + Tailwind CSS + Zustand |
| **Base de Datos** | MongoDB (usando Mongoose) |
| **Seguridad / Auth** | better-auth (sesión por cookie) + bcrypt en el hash + rate limiting |

## Estructura del Proyecto

```text
backend/
├── scripts/
│   └── seed.js                     # Crea el primer admin
│
├── src/
│   ├── infrastructure/             # Configuración de servicios externos e infraestructura
│   │   ├── database/
│   │   │   ├── db.js               # Conexión a MongoDB (Mongoose)
│   │   │   └── destino-bd.js       # Ruteo de base por entorno (app, tests, seed, limpieza)
│   │   └── redis/                  # Cliente Redis opcional (rate limit y health)
│   │
│   ├── modules/                    # Módulos de dominio y lógica de negocio
│   │   ├── auditoria/              # Logs de auditoría
│   │   │   ├── auditoria.controller.js
│   │   │   ├── auditoria.model.js
│   │   │   ├── auditoria.routes.js
│   │   │   └── auditoria.service.js
│   │   │
│   │   ├── auth/                   # Autenticación (login, logout, me, capabilities)
│   │   │   ├── auth.controller.js
│   │   │   ├── auth.routes.js
│   │   │   ├── auth.service.js
│   │   │   ├── auth.validation.js
│   │   │   └── better-auth.js      # Configuración de better-auth (única, server-side)
│   │   │
│   │   ├── dashboard/              # Estadísticas e información del dashboard
│   │   │   ├── dashboard.controller.js
│   │   │   ├── dashboard.routes.js
│   │   │   └── dashboard.service.js
│   │   │
│   │   ├── profile/                # Perfil propio y cambio de contraseña
│   │   │   ├── profile.controller.js
│   │   │   ├── profile.routes.js
│   │   │   └── profile.service.js
│   │   │
│   │   └── users/                  # Gestión de usuarios
│   │       ├── user.controller.js
│   │       ├── user.model.js
│   │       ├── user.provision.service.js  # Único punto de alta (password o invitación)
│   │       ├── user.routes.js
│   │       ├── user.service.js
│   │       └── user.validation.js
│   │
│   ├── shared/                     # Código compartido y middlewares globales
│   │   ├── dtos/                   # Contratos de salida (id, nunca _id)
│   │   ├── errors/                 # Clases de errores personalizadas
│   │   ├── middleware/             # Middlewares (autenticación, rate limiter, auditoría, manejo de errores, validaciones)
│   │
│   ├── container.js                # Inyección de dependencias manual
│   ├── routes/                     # Router raíz y v1 (/api y /api/v1)
│   │
│   └── server.js                   # Punto de entrada de la aplicación Express
│
├── .env.example                    # Plantilla de variables de entorno
├── package.json                    # Dependencias y scripts npm/pnpm
└── request.http                    # Archivo de pruebas rápidas (VS Code REST Client)
```

No hay workspace raíz: `backend/` y `frontend/` tienen su propio `package.json` y lockfile.

---


## Inicio Rápido

### 1. Configuración del Backend

1. Ingresa a la carpeta del backend:
   ```bash
   cd backend
   ```
2. Crea el archivo de configuración `.env` a partir de la plantilla:
   ```bash
   cp .env.example .env
   ```
3. Edita `.env` con tus credenciales de MongoDB, las claves secretas de better-auth, la URL del frontend y una `SEED_PASSWORD` fuerte y única. No hay contraseña por defecto; el seed rechaza la variable vacía, contraseñas débiles y los valores predeterminados conocidos.

   Para `BETTER_AUTH_SECRET` no uses una frase que hayas inventado: la clave firma las cookies de sesión, así que su entropía es lo que protege la sesión si la cookie se filtra. Generá 32 bytes aleatorios:

   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
   ```

   Una frase larga solo es aceptable si las palabras las eligió una máquina (dados o un generador tipo Diceware, seis palabras o más). Una oración memorable escrita por una persona tiene mucha menos entropía de la que aparenta y no sirve para este secreto, aunque supere los 64 caracteres.
4. Instala las dependencias y ejecuta el seed inicial para el administrador:
   ```bash
   pnpm install
   pnpm run seed -- --confirmar-base-real   # Crea el primer administrador en la base de MONGO_URI
   ```
   El seed imprime la base de destino antes y después de conectar y exige el flag `--confirmar-base-real`: sin él se niega a escribir, porque apunta a la base real de `MONGO_URI`. Sembrar en otra base (por ejemplo una de pruebas) exige cambiar `MONGO_URI`, no un flag distinto. El administrador deberá cambiar la contraseña al iniciar sesión.
5. Inicia el servidor de desarrollo:
   ```bash
   pnpm run dev
   ```

### 2. Configuración del Frontend

1. Ingresa a la carpeta del frontend:
   ```bash
   cd frontend
   ```
2. Crea el archivo de configuración `.env` a partir de la plantilla:
   ```bash
   cp .env.example .env
   ```
3. En desarrollo, deja `VITE_API_URL` vacía para usar el proxy de Vite hacia `http://localhost:5000`. Puedes cambiar el destino con `VITE_API_PROXY_TARGET`; el backend usa `PORT` (5000 por defecto). **En producción también debe quedar vacía**: el cliente llama a `/api` en el mismo origen y el rewrite del hosting lo reenvía al backend (ver *Despliegue en producción*). Poner ahí la URL del backend rompe la sesión, porque la cookie deja de ser del mismo origen. No pegues valores de tu `.env` en reportes.
4. Instala las dependencias y corre el servidor de desarrollo:
   ```bash
   pnpm install
   pnpm run dev
   ```

## Endpoints de la API Relevantes

- `GET /api/health` — Estado operacional y disponibilidad de MongoDB/Redis.
- `POST /api/auth/login` — Inicio de sesión. Devuelve `user` y `sessionExpiry` y emite la cookie de sesión; **no** devuelve tokens.
- `POST /api/auth/logout` — Revoca la sesión actual y limpia la cookie.
- `GET /api/auth/me` — Sesión actual.
- `GET /api/auth/capabilities` — Qué capacidades ofrece el servidor (`emailEnabled`, `recoveryEnabled`). Público y sin datos personales.
- `GET /api/dashboard/stats` — Métricas por rol (hoy implementado para `admin`; otros roles reciben 404 si no tienen provider).
- `CRUD /api/users` — Gestión completa de usuarios (requiere rol `admin`).
- `POST /api/users/:id/reset-password` — Restablecimiento por un admin: contraseña temporal devuelta una sola vez o enlace (requiere transporte de email).
- `POST /api/users/:id/revoke-sessions` — Expulsa todas las sesiones de un usuario (requiere rol `admin`).
- `GET /api/auditoria` — Consulta de logs (requiere rol `admin`).
- `GET/PUT /api/profile` — Perfil propio. El email no es editable desde la API.
- `PUT /api/profile/password` — Cambio obligatorio en el primer inicio o voluntario desde el perfil.

`POST /api/auth/refresh` y `POST /api/auth/sign-up/email` **no existen**: responden `404 ROUTE_NOT_FOUND`. La sesión se renueva sola mientras la cookie sea válida y dura 8 horas fijas.

Las rutas también existen bajo `/api/v1/...`, excepto `health`. El contrato completo está en [`backend_api_guide.md`](./backend_api_guide.md).

Ruteo de base por entorno: la app usa `MONGO_URI` (nunca con `NODE_ENV=test`), la suite y `scripts/limpiar-datos.js` usan `MONGO_URI_TEST` (base terminada en `_test` y distinta de `MONGO_URI`) y el seed usa `MONGO_URI` solo con `--confirmar-base-real`. La regla vive en `backend/src/infrastructure/database/destino-bd.js`.

## Despliegue detrás de proxies (IP del cliente)

La IP auditada, la que guarda la sesión (`session.ipAddress`) y la que usan los limitadores sale **solo** de `req.ip`, o sea de lo que calcula Express con `app.set('trust proxy', …)`. Ningún módulo lee `X-Forwarded-For`, `X-Real-IP` ni cabeceras propias del cliente: el único punto de decisión es `backend/src/shared/network/ip.js`.

El número de saltos confiables se configura con `TRUST_PROXY` (entero; por defecto `1`; `false` o `0` lo desactivan). Solo se aplica con `NODE_ENV=production`, así que el deploy necesita las dos variables. `true` no se acepta: confiar en toda la cadena dejaría que el cliente eligiera su propia IP añadiendo entradas a la cabecera.

Cadena medida en este deploy: cliente → Cloudflare → Vercel (rewrite de `/api/:path*`) → Render → Express. Son **cuatro saltos**, así que en Render:

| Variable | Valor en Render |
|---|---|
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `4` |

La calibración se hizo subiendo de uno en uno y mirando el campo `ip` del login en la auditoría: con `2` aparecía una IP de Cloudflare (`172.71.x.x`), con `3` una de AWS —el edge de Vercel— y con `4` la IP pública real del cliente. **No subir más**: un salto de más hace que gane una entrada que el cliente puede inventar en la cabecera. Si la topología cambia (por ejemplo, dejar de usar el rewrite y llamar al backend directo), el número baja.

Calibración obligatoria al cambiar la topología:

1. Inicia sesión desde un dispositivo y anota su IP pública.
2. Mira el campo `ip` del login en la auditoría (`GET /api/auditoria` como `admin`) o el `ipAddress` de la sesión: debe ser esa IP pública.
3. Si aparece una IP privada (`10.x`, `192.168.x`, `172.16–31.x`) o la de un proxy (Cloudflare, Vercel, Render), el número de saltos está mal: ajusta en ±1, reinicia el servicio y repite el paso 2.
4. No lo "arregles" leyendo cabeceras de reenvío: mover el número de saltos es la única palanca.

Pasarse de saltos es peor que quedarse corto: con más proxies confiables de los que hay, Express toma un valor que el cliente sí controla, la IP deja de ser evidencia y el límite por IP se puede esquivar. Por eso el login suma un límite por **identificador intentado** (hash del identificador normalizado, 10 intentos cada 15 minutos) que no depende de la IP.

## Despliegue en producción

El deploy de referencia usa Render para el backend, Vercel para el frontend y MongoDB Atlas como base. Las dos piezas se comunican por el **mismo origen**: el navegador nunca habla con Render directamente.

**Backend (Render)**

- Root directory: `backend`
- Build: `pnpm install --frozen-lockfile`
- Start: `node src/server.js`
- Health check: `/api/health`

| Variable | Valor |
|---|---|
| `MONGO_URI` | cadena de Atlas con el nombre de base incluido (una URI sin base se rechaza a propósito) |
| `BETTER_AUTH_SECRET` | 32 bytes aleatorios (ver *Inicio Rápido*) |
| `BETTER_AUTH_URL` | la URL pública del backend |
| `FRONTEND_URL` | el dominio de producción del frontend: es el CORS y el origen confiable de better-auth. Los previews con otro dominio reciben `403 INVALID_ORIGIN` |
| `AUTH_EMAIL_ENABLED` | `false` mientras no haya transporte de email |
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `4` (ver *Despliegue detrás de proxies*) |

**Frontend (Vercel)**

- Root directory: `frontend`
- Framework: Vite. Build `pnpm build`, output `dist`
- `VITE_API_URL` **vacía**
- `frontend/vercel.json` reescribe `/api/:path*` al backend **antes** del fallback SPA. Si el fallback queda primero, toda la API devuelve `index.html`.

**Semilla**: el plan gratuito de Render no tiene shell, así que el primer administrador se crea desde la máquina local contra Atlas (misma base que usa el deploy):

```bash
cd backend
node --env-file=.env scripts/seed.js --confirmar-base-real
```

Nunca se ejecuta `scripts/limpiar-datos.js` contra la base real: se niega por diseño, porque solo opera sobre bases terminadas en `_test`.

## Documentación

| Documento | Para qué |
|---|---|
| [`AGENTS.md`](./AGENTS.md) | Reglas obligatorias para agentes y punto de entrada |
| [`backend_api_guide.md`](./backend_api_guide.md) | Contrato HTTP exacto del backend |
| `documentacion/local/` | Planes y notas de trabajo; no se versiona |

La arquitectura, las decisiones durables, las trampas conocidas, el registro de riesgos (R-01..R-22) y el historial del proyecto se consultan en la memoria del proyecto (Engram), no en archivos del repositorio.

## Estado actual y seguridad

- Roles: `admin` y `usuario`; no hay multi-tenancy.
- Autenticación: sesión por cookie `HttpOnly` firmada por better-auth, `SameSite=Lax` y validación de `Origin` en los wrappers. No hay JWT, ni `accessToken`, ni tokens en `localStorage`: R-01, R-02 y R-03 quedaron cerrados con la migración.
- **Sesión única**: un login nuevo revoca el anterior. El dispositivo desplazado se entera en su siguiente petición, no por push.
- Tests: suite de comportamiento con `node:test` y `supertest` contra una base `_test`, más suites sin base para lo que no necesita red. Todavía **no hay CI** ni lint.
- Riesgos abiertos fuera del alcance de la migración: R-06, R-09, R-10 (atenuado), R-11, R-12 (parcial), R-14, R-17, R-19 y R-20. Su estado vive en la memoria del proyecto.
- No leas ni pegues valores de `.env` ni de `backend/request.http`.
