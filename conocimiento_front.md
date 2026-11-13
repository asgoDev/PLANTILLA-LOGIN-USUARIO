# Conocimiento Frontend — Plantilla Login & Control de Usuarios

> Memoria de largo plazo del frontend. No es un changelog.
> Registra decisiones, convenciones y trampas verificadas.
> Última revisión: 2026-11-05.
> Contexto global: [`PROJECT_CONTEXT.md`](./PROJECT_CONTEXT.md).

---

## 1. Identidad técnica y estructura

- React 18 + Vite 6, JavaScript/JSX (sin TypeScript).
- Tailwind CSS 3 con tokens semánticos y temas por `data-theme`.
- TanStack Query v5 para estado del servidor.
- Zustand 5 con `persist` para auth, UI y modales.
- React Hook Form + `@hookform/resolvers` + Zod para formularios.
- Axios para HTTP; React Router v6; `react-hot-toast` para avisos.
- Iconografía: Material Symbols Outlined; tipografía Montserrat.
- Build: `pnpm build` (Vite). No hay test, lint ni typecheck.

```text
src/
├── App.jsx                     # Rutas, verificación de sesión y tema
├── main.jsx                    # Providers globales
├── components/layout/          # AppLayout, ProtectedRoute, Sidebar, TopBar, ModalOutlet
├── components/ui/              # Button, Input, Icon, Avatar, ModalShell, DetailRow
├── config/site.config.js       # Identidad de referencia
├── hooks/                      # useUserQueries, useAuditoriaQueries, useDashboardQueries, useProfileQueries
├── lib/queryClient.js
├── pages/                      # Login, Dashboard, Users, Auditoria, Profile, ChangePassword, NotFound
├── services/                   # api + servicios por módulo
├── stores/                     # authStore, uiStore, modalStore, userStore, auditoriaStore
└── validations/                # auth, user, profile
```

## 2. Flujo de datos y query keys

```text
Componente -> hook -> service axios -> API
           -> envelope -> hook desempaqueta data/pagination -> componente
```

| Query key | Hook | Uso |
|---|---|---|
| `['users', 'list', { page, ...filters }]` | `useUsers` | Listado paginado; devuelve envelope completo |
| `['users', 'detail', id]` | `useUserById` | Detalle; `enabled: !!id` |
| `['auditoria', 'logs', { page, ...filters }]` | `useAuditoriaLogs` | Logs; `staleTime` 1 min |
| `['auditoria', 'modules']` | `useAuditoriaModules` | Módulos; `staleTime` 10 min |
| `['dashboard', 'stats', userId]` | `useDashboardStats` | Métricas por usuario |
| `['profile']` | `useProfile` | Perfil propio |

Invalidaciones:

- Crear/actualizar/eliminar usuario: `['users']`; al actualizar también el detalle.
- Actualizar perfil o foto: `['profile']` y sincronización manual con `authStore.user`.
- Cambio de contraseña: no invalida queries; el perfil conserva su countdown y el flujo obligatorio cierra sesión inmediatamente.

Configuración global (`lib/queryClient.js`): `staleTime` 5 min, `gcTime` 10 min, `retry` 1, `refetchOnWindowFocus: false`.

## 3. Autenticación y sesión

- `authStore` persiste en `localStorage` bajo `auth-storage`: `user`, `isAuthenticated`, `sessionExpiry`, `accessToken`.
- El refresh token **no** se guarda en el store: viaja por cookie `httpOnly` con path `/api/auth`.
- Login:

  1. `POST /auth/login`.
  2. Se desempaqueta `response.data.data`.
  3. Se guardan `user`, `accessToken` y `sessionExpiry`.
  4. Si el identificador es solo numérico, `LoginPage` antepone `V-` antes de enviarlo.

- `api.js` inyecta `Authorization: Bearer` desde Zustand y, como fallback, desde `localStorage`.
- Ante `401`, el interceptor:
  - evita reintentar login/refresh/logout;
  - encola peticiones concurrentes;
  - llama `POST /auth/refresh` usando la cookie; el body queda vacío porque el refresh token no se guarda en el store;
  - actualiza `accessToken` y `sessionExpiry`;
  - notifica a otras pestañas con `BroadcastChannel('auth-refresh')`;
  - reintenta la petición original.
- Si el refresh falla, limpia auth, notifica logout y redirige a `/login`.
- Ante `403 PASSWORD_CHANGE_REQUIRED`, el interceptor redirige a `/cambiar-password` como respaldo de la guarda visual.
- `App.jsx` verifica la sesión al montar, cada 5 min y al recuperar foco. Si `sessionExpiry` ya pasó, hace logout.
- El intervalo lee `sessionExpiry` desde `useAuthStore.getState()` en cada comprobación; no captura una expiración anterior (R-16 resuelto).
- `ProtectedRoute` comprueba autenticación y redirige a `/cambiar-password` cuando `user.debeCambiarPassword` es verdadero; la autorización por rol sigue en las páginas y el backend.
- `/cambiar-password` usa el schema y mutation de cambio de contraseña; al completar, cierra sesión y requiere nuevo login.

## 4. Formularios y validación

- Login: `validations/auth.js`; acepta email, cédula `V-`/`E-` o solo dígitos (el componente antepone `V-`).
- Usuarios: `validations/user.js`; creación con nombre, apellido, cédula, email, password, rol, teléfono, dirección y fecha de nacimiento. Edición omite password vacío y conserva cédula en el formulario, aunque el backend la descarta.
- Perfil: `validations/profile.js`; nombre, apellido, email, teléfono, dirección y foto.
- Contraseña: mínimo 8, mayúscula, minúscula, número; debe diferir de la actual y coincidir con la confirmación.
- La validación del cliente es UX; el backend vuelve a validar con Zod.
- El teléfono se autoformatea a `04XX-XXXXXXX` en `ProfilePage` y `UserFormPage`.
- Los errores de servidor se muestran con toast; en usuarios se intenta mapear duplicados de cédula/email a errores de campo.

## 5. Design system y UI

- Tokens Tailwind semánticos: `background`, `surface`, `primary`, `secondary`, `error`, `on-surface`, etc.
- Temas definidos en `index.css` mediante `[data-theme="..."]`: `default`, `red`, `ocean`, `rose`, `slate`, `dark`, `midnight`, `matrix`.
- El tema inicial se aplica con un script bloqueante en `index.html` leyendo `ui-storage`, para evitar FOUC.
- `site.config.js` documenta identidad y tipografía, pero el browser usa los valores de `index.html`; ambos deben actualizarse juntos (R-20).
- Componentes reutilizables: `Button`, `Input`, `Icon`, `Avatar`, `DetailRow`, `ModalShell`.
- Modales globales con `modalStore` + `ModalOutlet` y `createPortal`; registro en `MODAL_REGISTRY`.
- Layout: sidebar colapsable, topbar con menú de usuario, main con scroll propio.
- `TopBar` incluye un enlace a `/configuracion`, ruta que no existe (R-17).

## 6. Roles, navegación y guardas

| Ruta | Componente | Guarda |
|---|---|---|
| `/login` | LoginPage | Público; redirige si autenticado |
| `/` | DashboardPage | Autenticado; redirige al cambio obligatorio si aplica |
| `/cambiar-password` | ChangePasswordPage | Autenticado |
| `/usuarios` | UsersPage | `admin` dentro de la página |
| `/usuarios/nuevo` | UserFormPage | `admin` |
| `/usuarios/:id` | UserFormPage | `admin` |
| `/auditoria` | AuditoriaPage | `admin` |
| `/perfil` | ProfilePage | Autenticado |
| `*` | NotFoundPage | Público |

- `Sidebar` filtra "Usuarios" y "Auditoría" para `admin`.
- Las páginas administrativas hacen `Navigate to="/"` si el rol no es `admin`.
- `DashboardPage` selecciona el componente por rol con un mapa; si no hay dashboard, muestra `DashboardUnavailable`.
- No hay guardas de rol centralizadas en el router; están duplicadas en Sidebar y páginas. Se acepta como decisión actual, no como riesgo P1.

## 7. Módulos y páginas

- **Login:** formulario, branding, manejo de errores.
- **Dashboard:** hero + dashboard admin con tarjetas de usuarios/auditoría y acciones rápidas; rol sin provider muestra estado no disponible.
- **Usuarios:** listado paginado, filtros por rol/estado, búsqueda local en la página actual, detalle modal, alta/edición, activar/desactivar.
- **Auditoría:** filtros por módulo/acción/resultado/fechas/usuario, detalle modal y exportación CSV del lote actual.
- **Perfil:** datos personales, contacto, cuenta, foto (Cloudinary o maqueta), cambio de contraseña y logout con countdown.
- **NotFound:** ruta comodín.

## 8. Rendimiento y estado

- TanStack Query evita refetch agresivo: foco desactivado y `staleTime` por dominio.
- El listado de usuarios pagina en servidor, pero la búsqueda de texto filtra solo el lote actual (no hay `search` en la API).
- La auditoría pagina en servidor; el CSV exporta solo los registros cargados.
- El dashboard usa `Promise.all` en backend y cachea en cliente 3 min.
- `BroadcastChannel` evita refresh simultáneos entre pestañas.
- No hay code splitting explícito ni lazy loading de rutas.
- El estado global se limita a auth, UI y modales; el estado del servidor vive en TanStack Query.

## 9. Seguridad frontend

- No se guarda el refresh token en el store ni en `localStorage`; sí el access token, que es el riesgo R-01.
- El interceptor no debe desactivarse ni duplicarse en servicios.
- En desarrollo, `VITE_API_URL` queda vacío y Vite proxifica `/api` a `VITE_API_PROXY_TARGET` (default `http://localhost:5000`).
- No construir URLs absolutas de API en componentes; usar `services/`.
- No confiar en ocultar botones: el backend aplica autorización.
- Cloudinary se usa con preset unsigned; `VITE_CLOUDINARY_API_KEY` está declarada en `.env.example` pero el código no la usa. Es deuda menor de configuración, no un secreto.
- Sin configuración de Cloudinary, `cloudinaryService` genera un Data URL base64 y lo envía como `fotoPerfil`; el backend lo acepta y lo persiste (R-11).
- No incluir tokens, contraseñas ni PII real en ejemplos, tests manuales o documentación.
- `index.html` tiene `noindex, nofollow`.

## 10. Convenciones de código

- Componentes en PascalCase; hooks con prefijo `use`; servicios en camelCase.
- Mantener JSX, Tailwind y el estilo del archivo; no reformatear archivos completos.
- Un servicio por dominio; no llamar `axios` directamente desde páginas.
- Un hook por recurso/acción; documentar la query key si se añade.
- Los DTO del backend usan `id`, no `_id`; el frontend no debe introducir `_id`.
- Errores al usuario en español y con toast; no exponer stack ni detalles internos.
- Enlaces relativos en documentación; fechas ISO.

## 11. Comandos y verificación

En `frontend/`:

```bash
pnpm install
pnpm run dev      # Vite en 5173
pnpm run build
pnpm run preview
```

No hay `test`, `lint` ni `typecheck`. La verificación mínima antes de cerrar es `pnpm build`.

## 12. Deudas y trampas conocidas

| ID | Trampa |
|---|---|
| R-01 | `accessToken` persistido en `localStorage` |
| R-03 | CSRF posible si el backend acepta cookie en mutaciones |
| R-07 | Resuelto: errores de middleware siguen el envelope estándar |
| R-11 | Foto en modo maqueta guarda Data URL base64 |
| R-13 | Resuelto: proxy usa `VITE_API_PROXY_TARGET`, default localhost:5000 |
| R-16 | Resuelto: el intervalo consulta la expiración vigente del store |
| R-17 | Enlace muerto a `/configuracion` |
| R-20 | `site.config.js` duplicado en `index.html` |

Detalle: [`documentacion/riesgos_pendientes.md`](./documentacion/riesgos_pendientes.md).

## 13. Checklist para añadir o modificar una pantalla

- [ ] Identificar ruta, rol y guarda correspondiente.
- [ ] Reutilizar `services/` y `hooks/`; no crear fetch directo.
- [ ] Definir query key y política de invalidación.
- [ ] Validar formularios con Zod y mostrar errores de servidor.
- [ ] Reutilizar componentes UI y tokens de tema.
- [ ] Verificar estados de carga, vacío y error.
- [ ] Confirmar que la seguridad real está en el backend.
- [ ] Actualizar `PROJECT_CONTEXT.md` si cambia el flujo o la ruta.
- [ ] Registrar en `documentacion/implementado_frontend.md`.
- [ ] Ejecutar `pnpm build`.

## 14. Preferencias del propietario (no negociables)

- No guardar refresh tokens en el cliente.
- No desactivar el interceptor de refresh ni la verificación de sesión.
- No introducir TypeScript, librerías de UI o cambios de stack sin aprobación.
- Mantener el diseño responsive, los temas y el idioma español.
- La documentación se corrige antes de cerrar; si el código y el documento discrepan, gana el código.
