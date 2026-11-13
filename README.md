# Plantilla de Login & Control de Usuarios

> Última actualización: 2026-11-04.

Base full-stack de código abierto con **autenticación JWT**, **control de acceso basado en roles (RBAC)** (roles `admin` / `usuario`) y **auditoría** de acciones integrado en una interfaz moderna y responsiva.

Esta plantilla está diseñada para servir como punto de partida para cualquier sistema web que requiera control de acceso y gestión de usuarios.

## Características principales

- **Autenticación robusta**: Login, registro de usuarios, cookies HttpOnly seguras y flujo de renovación con refresh tokens.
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
├── src/
│   ├── infrastructure/             # Configuración de servicios externos e infraestructura
│   │   ├── database/
│   │   │   └── db.js               # Conexión a MongoDB (Mongoose)
│   │   └── jwt/                    # Proveedores y configs de JWT (tokens de acceso/refresh)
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
│   │   └── users/                  # Gestión de usuarios
│   │       ├── user.controller.js
│   │       ├── user.model.js
│   │       ├── user.routes.js
│   │       ├── user.service.js
│   │       └── user.validation.js
│   │
│   ├── shared/                     # Código compartido y middlewares globales
│   │   ├── errors/                 # Clases de errores personalizadas
│   │   ├── middleware/             # Middlewares (autenticación, rate limiter, auditoría, manejo de errores, validaciones)
│   │
│   └── server.js                   # Punto de entrada de la aplicación Express
│
├── .env.example                    # Plantilla de variables de entorno
├── package.json                    # Dependencias y scripts npm/pnpm
├── request.http                    # Archivo de pruebas rápidas (VS Code REST Client)
└── pnpm-workspace.yaml             # Configuración de monorepo si aplica
```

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
3. Edita `.env` con tus credenciales de MongoDB, claves secretas para JWT, URL del frontend y una `SEED_PASSWORD` fuerte y única. No hay contraseña por defecto; el seed rechaza la variable vacía, contraseñas débiles y los valores predeterminados conocidos.
4. Instala las dependencias y ejecuta el seed inicial para el administrador:
   ```bash
   pnpm install
   pnpm run seed          # Crea el primer administrador; deberá cambiar la contraseña al iniciar sesión
   ```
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

## Documentación

| Documento | Para qué |
|---|---|
| [`AGENTS.md`](./AGENTS.md) | Reglas obligatorias para agentes y punto de entrada |
| [`MEMORY.md`](./MEMORY.md) | Estado actual, decisiones y riesgos |
| [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md) | Arquitectura, datos, flujos y rutas |
| [`conocimiento_back.md`](./conocimiento_back.md) | Decisiones durables y trampas del backend |
| [`conocimiento_front.md`](./conocimiento_front.md) | Decisiones durables y trampas del frontend |
| [`backend_api_guide.md`](./backend_api_guide.md) | Contrato HTTP exacto |
| [`.agents/rules/`](./.agents/rules/) | Reglas operativas por ámbito |
| [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md) | Backlog priorizado de riesgos |
| [`documentacion/implementado_backend.md`](./documentacion/implementado_backend.md) | Historial backend |
| [`documentacion/implementado_frontend.md`](./documentacion/implementado_frontend.md) | Historial frontend |

`documentacion/local/` es para planes y notas de trabajo; no se versiona.

## Estado actual y seguridad

- Roles: `admin` y `usuario`; no hay multi-tenancy.
- No hay suite de tests ni CI. Verificación actual: `node --check` en backend y `pnpm build` en frontend.
- El access token se persiste en `localStorage` y el cambio de contraseña no revoca refresh tokens existentes. Son deudas P1 documentadas en [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md); no las empeores.
- No leas ni pegues valores de `.env` ni de `backend/request.http`.
