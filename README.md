# Plantilla de Login & Control de Usuarios

> Última actualización: 2026-11-04.

Base full-stack de código abierto con **autenticación JWT**, **control de acceso basado en roles (RBAC)** (roles `admin` / `usuario`) y **auditoría** de acciones integrado en una interfaz moderna y responsiva.

Esta plantilla está diseñada para servir como punto de partida para cualquier sistema web que requiera control de acceso y gestión de usuarios.

## Características principales

- **Autenticación robusta**: Login por email o cédula, cookies HttpOnly seguras y flujo de renovación con refresh tokens.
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
| **Seguridad / Auth** | JWT (Access + Refresh Token) + Bcrypt |

## Estructura del Proyecto

```text
backend/
├── scripts/
│   └── seed.js                     # Crea el primer admin
│
├── src/
│   ├── infrastructure/             # Configuración de servicios externos e infraestructura
│   │   ├── database/
│   │   │   └── db.js               # Conexión a MongoDB (Mongoose)
│   │   ├── jwt/                    # Proveedores y configs de JWT (tokens de acceso/refresh)
│   │   └── redis/                  # Cliente Redis opcional (blacklist y rate limit)
│   │
│   ├── modules/                    # Módulos de dominio y lógica de negocio
│   │   ├── auditoria/              # Logs de auditoría
│   │   │   ├── auditoria.controller.js
│   │   │   ├── auditoria.model.js
│   │   │   ├── auditoria.routes.js
│   │   │   └── auditoria.service.js
│   │   │
│   │   ├── auth/                   # Autenticación (Login, refresh, logout, me)
│   │   │   ├── auth.controller.js
│   │   │   ├── auth.model.js
│   │   │   ├── auth.routes.js
│   │   │   ├── auth.service.js
│   │   │   └── auth.validation.js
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
3. En desarrollo, deja `VITE_API_URL` vacía para usar el proxy de Vite hacia `http://localhost:5000`. Puedes cambiar el destino con `VITE_API_PROXY_TARGET`; el backend usa `PORT` (5000 por defecto). En producción configura `VITE_API_URL` con la URL de la API. No pegues valores de tu `.env` en reportes.
4. Instala las dependencias y corre el servidor de desarrollo:
   ```bash
   pnpm install
   pnpm run dev
   ```

## Endpoints de la API Relevantes

- `GET /api/health` — Estado operacional y disponibilidad de MongoDB/Redis.
- `POST /api/auth/login` — Inicio de sesión y asignación de tokens.
- `POST /api/auth/refresh` — Refresco del token de acceso expirado.
- `POST /api/auth/logout` — Cierre de sesión y revocación del refresh token.
- `GET /api/auth/me` — Sesión actual.
- `GET /api/dashboard/stats` — Métricas por rol (hoy implementado para `admin`; otros roles reciben 404 si no tienen provider).
- `CRUD /api/users` — Gestión completa de usuarios (requiere rol `admin`).
- `GET /api/auditoria` — Consulta de logs (requiere rol `admin`).
- `GET/PUT /api/profile` — Perfil propio y cambio de contraseña.
- `PUT /api/profile/password` — Cambio obligatorio en el primer inicio o voluntario desde el perfil.

Las rutas también existen bajo `/api/v1/...`, excepto `health`. El contrato completo está en [`backend_api_guide.md`](./backend_api_guide.md).

Ruteo de base por entorno: la app usa `MONGO_URI` (nunca con `NODE_ENV=test`), la suite y `scripts/limpiar-datos.js` usan `MONGO_URI_TEST` (base terminada en `_test` y distinta de `MONGO_URI`) y el seed usa `MONGO_URI` solo con `--confirmar-base-real`. La regla vive en `backend/src/infrastructure/database/destino-bd.js`.

## Despliegue detrás de proxies (IP del cliente)

La IP auditada, la que guarda la sesión (`session.ipAddress`) y la que usan los limitadores sale **solo** de `req.ip`, o sea de lo que calcula Express con `app.set('trust proxy', …)`. Ningún módulo lee `X-Forwarded-For`, `X-Real-IP` ni cabeceras propias del cliente: el único punto de decisión es `backend/src/shared/network/ip.js`.

El número de saltos confiables se configura con `TRUST_PROXY` (entero; por defecto `1`; `false` o `0` lo desactivan). Solo se aplica con `NODE_ENV=production`, así que el deploy necesita las dos variables. `true` no se acepta: confiar en toda la cadena dejaría que el cliente eligiera su propia IP añadiendo entradas a la cabecera.

Cadena de este proyecto: cliente → Vercel (rewrite de `/api/:path*`) → Render → Express. Son **dos proxies**, así que en Render:

| Variable | Valor en Render |
|---|---|
| `NODE_ENV` | `production` |
| `TRUST_PROXY` | `2` |

Calibración obligatoria al cambiar la topología:

1. Inicia sesión desde un dispositivo y anota su IP pública.
2. Mira el campo `ip` del login en la auditoría (`GET /api/auditoria` como `admin`) o el `ipAddress` de la sesión: debe ser esa IP pública.
3. Si aparece una IP privada (`10.x`, `192.168.x`, `172.16–31.x`) o la de un proxy (Vercel/Render), el número de saltos está mal: prueba `1`, y si tampoco, `3`; reinicia el servicio y repite el paso 2.
4. No lo "arregles" leyendo cabeceras de reenvío: mover el número de saltos es la única palanca.

Pasarse de saltos es peor que quedarse corto: con más proxies confiables de los que hay, Express toma un valor que el cliente sí controla, la IP deja de ser evidencia y el límite por IP se puede esquivar. Por eso el login suma un límite por **identificador intentado** (hash del identificador normalizado, 10 intentos cada 15 minutos) que no depende de la IP.

## Documentación

| Documento | Para qué |
|---|---|
| [`AGENTS.md`](./AGENTS.md) | Reglas obligatorias para agentes y punto de entrada |
| [`backend_api_guide.md`](./backend_api_guide.md) | Contrato HTTP exacto del backend |
| `documentacion/local/` | Planes y notas de trabajo; no se versiona |

La arquitectura, las decisiones durables, las trampas conocidas, el registro de riesgos (R-01..R-22) y el historial del proyecto se consultan en la memoria del proyecto (Engram), no en archivos del repositorio.

## Estado actual y seguridad

- Roles: `admin` y `usuario`; no hay multi-tenancy.
- No hay suite de tests ni CI. Verificación actual: `node --check` en backend y `pnpm build` en frontend.
- El access token se persiste en `localStorage` (R-01) y el cambio de contraseña no revoca refresh tokens existentes (R-02). Son deudas P1 registradas en la memoria del proyecto; no las empeores.
- No leas ni pegues valores de `.env` ni de `backend/request.http`.
