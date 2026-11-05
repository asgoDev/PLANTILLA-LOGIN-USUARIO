# Registro de Riesgos Pendientes — Plantilla Login & Control de Usuarios

> Backlog de remediación. IDs estables; no reutilizar.
> Última revisión: 2026-11-04.
> Estado y prioridades: [`MEMORY.md`](../MEMORY.md).

---

## Escala

| Prioridad | Significado |
|---|---|
| P0 | Crítico: exposición activa de datos, bypass de autenticación o secreto comprometido |
| P1 | Alto: seguridad, integridad o sesión |
| P2 | Medio: contrato, rendimiento, datos u operación |
| P3 | Bajo: UX, mantenibilidad o deuda menor |

**No se identificaron riesgos P0 verificados en la línea base del 2026-11-04.** No hay `.env` ni secretos reales versionados. Los riesgos más altos son P1.

---

## Registro

| ID | Prioridad | Área | Riesgo y ubicación | Impacto | Remediación propuesta | Estado |
|---|---|---|---|---|---|---|
| R-01 | P1 | Seguridad / frontend | `frontend/src/stores/authStore.js` persiste `accessToken`, `user` y `sessionExpiry` en `localStorage` (`auth-storage`); `services/api.js` lo usa como fallback. | Un XSS puede robar el access token (15 min) y datos de sesión. | Mantener el access token solo en memoria; refresh silencioso al cargar; endurecer CSP; eliminar el fallback de `localStorage`. | Abierto |
| R-02 | P1 | Seguridad / auth | `profile.service.js` y `user.service.js` invalidan el cache de sesión, pero no revocan refresh tokens al cambiar o resetear contraseña. | Un refresh token robado sigue siendo válido hasta 8 h después del cambio. | Añadir `tokenVersion` por usuario o revocar todos los `jti`/refresh del usuario; forzar reautenticación. | Abierto |
| R-03 | P1 | Seguridad / auth | `jwt.utils.js` usa `sameSite: 'none'` en producción; `auth.middleware.js` acepta `accessToken` por cookie; no hay token CSRF. | Peticiones cross-site pueden viajar con cookies; el CORS no impide la petición, solo la lectura de la respuesta. | Exigir `Authorization` para mutaciones, añadir CSRF token o evaluar `SameSite=Lax` si el despliegue es same-site. | Abierto |
| R-04 | P1 | Seguridad / operación | `backend/scripts/seed.js` usa una contraseña por defecto conocida si falta `SEED_PASSWORD`; `.env.example` incluye placeholders de seed. | Un despliegue sin variables puede crear un admin con contraseña conocida. | Exigir `SEED_PASSWORD` fuerte, rechazar el valor por defecto en producción y forzar cambio en el primer login. | Abierto |
| R-05 | P2 | Contrato / rendimiento | `GET /api/users` no valida query con Zod; `limit` no tiene máximo y `page`/`limit` pueden producir valores no numéricos. | Consultas costosas o respuestas enormes; comportamiento indefinido con parámetros inválidos. | Schema Zod de query: `page >= 1`, `limit` entre 1 y 100, `role`/`estado` enum. | Abierto |
| R-06 | P2 | Auditoría | `backend/src/shared/middleware/audit.middleware.js` toma el primer segmento después de `/api`; en `/api/v1/users` registra `modulo: "V1"` y con query string puede incluir `?…`. | Los filtros de auditoría por módulo fallan para clientes versionados o con query. | Ignorar segmentos de versión (`v1`, `v2`), usar `req.path` y derivar el módulo de metadatos de ruta. | Abierto |
| R-07 | P2 | Contrato | `auth.middleware.js` responde `{ message }` en 401/403; el 404 de `server.js` también; el resto usa `{ success:false, message, code? }`. | Clientes deben manejar dos formatos de error; dificulta el manejo uniforme. | Lanzar `AppError` desde middleware/rutas no encontradas y centralizar en `errorHandler`. | Abierto |
| R-08 | P2 | Seguridad / auth | `auth.service.js` verifica la blacklist y luego invalida el refresh presentado; no hay operación atómica. | Dos refresh concurrentes pueden emitir dos tokens válidos y ampliar la ventana de replay. | Insertar el hash de forma atómica antes de emitir (unique) o usar `jti` de un solo uso con transacción/lock. | Abierto |
| R-09 | P2 | Integridad / usuarios | `PUT /api/users/:id` permite cambiar `role` y `estado` del propio admin; solo `DELETE` bloquea la auto-desactivación. | Un admin puede degradarse o desactivarse y dejar el sistema sin administrador. | Bloquear cambios de `role`/`estado` sobre la propia cuenta o exigir confirmación de otro admin. | Abierto |
| R-10 | P2 | Datos / PII | La auditoría guarda `detalles.body` con PII no sensible (email, teléfono, dirección) y no tiene TTL ni archivado; antes H-06. | Retención indefinida de datos personales y crecimiento de la colección. | Allowlist de campos, TTL/archivado configurable y política de retención documentada. | Abierto |
| R-11 | P2 | Validación / datos | `PUT /api/profile/photo` acepta cualquier string; `cloudinaryService.js` puede generar un Data URL base64 y el backend lo persiste en `fotoPerfil`. | Documentos grandes en Mongo, URLs inválidas y coste de transferencia. | Validar URL https, tamaño/tipo, y subir a almacenamiento de objetos; rechazar Data URLs en producción. | Abierto |
| R-12 | P2 | Calidad | `backend/package.json` y `frontend/package.json` no tienen `test`, `lint` ni `typecheck`; no hay `.github/` ni CI. | Regresiones detectadas solo manualmente; la verificación depende de disciplina. | Añadir Vitest/Supertest para auth/roles/validación, ESLint y un workflow de CI. | Abierto |
| R-13 | P2 | Operación | `server.js` usa `PORT || 3000`, `.env.example` declara 3000, el proxy de Vite apunta a 5000 y README/`request.http` asumen 5000. | Onboarding y ejecución local inconsistentes; el frontend puede no encontrar la API. | Estandarizar un puerto (o usar `VITE_API_PROXY_TARGET`) y alinear todos los artefactos. | Abierto |
| R-14 | P2 | Higiene local | `backend/request.http` está ignorado pero contiene credenciales de prueba; `.env` locales existen fuera de git. | Riesgo de filtración si se fuerza el add, se comparte la carpeta o un agente lo lee. | Mantener ambos en `.gitignore` e ignore files; rotar credenciales si se compartieron; no citar valores. | Abierto |
| R-15 | P2 | Seguridad / auth | `auth.model.js` fija el TTL de MongoDB en 28 800 s, mientras Redis usa `JWT_REFRESH_EXPIRES`. | Si el refresh se configura a más de 8 h, el fallback Mongo pierde la revocación antes de tiempo. | Calcular el TTL desde `JWT_REFRESH_EXPIRES` y mantener Redis/Mongo sincronizados. | Abierto |
| R-22 | P2 | Seguridad / auth | `backend/src/modules/auth/auth.service.js` comprueba `estado === 'inactivo'` antes de validar la contraseña. | Un atacante con un identificador válido distingue cuentas desactivadas (403) de credenciales inválidas (401); enumeración de estado. | Validar primero la contraseña y devolver un error genérico, o revelar el estado solo tras autenticación correcta. | Abierto |
| R-16 | P3 | Frontend / sesión | `App.jsx` captura `sessionExpiry` en el closure del intervalo y no lo incluye en las dependencias del efecto. | Puede cerrar sesión en la expiración original aunque un refresh haya extendido la sesión. | Leer `useAuthStore.getState().sessionExpiry` dentro del intervalo o añadir la dependencia correcta. | Abierto |
| R-17 | P3 | UX / navegación | `frontend/src/components/layout/TopBar.jsx` enlaza a `/configuracion`, ruta no definida en `App.jsx`. | Enlace muerto que lleva a NotFound. | Eliminar el enlace o implementar la pantalla y su ruta. | Abierto |
| R-18 | P3 | Observabilidad | `GET /api/health` solo devuelve `status` y `timestamp`; no comprueba MongoDB ni Redis. | Un orquestador puede considerar sana una instancia sin dependencias. | Añadir readiness con ping a Mongo y Redis, sin exponer detalles sensibles. | Abierto |
| R-19 | P3 | Seguridad / auth | `auth.controller.js` captura el fallo de `invalidateRefreshToken` en logout y responde éxito igualmente. | El refresh token puede seguir válido si la blacklist falla. | Registrar/monitorear el fallo, reintentar y considerar respuesta degradada. | Abierto |
| R-20 | P3 | Mantenibilidad / UI | `frontend/src/config/site.config.js` duplica identidad, tema y tipografía que también viven en `frontend/index.html`. | Cambios parciales producen divergencia visual o FOUC. | Una sola fuente en build-time o generación de `index.html`; documentar el acoplamiento. | Abierto |

---

## Resueltos

| ID | Fecha | Riesgo | Evidencia |
|---|---|---|---|
| R-21 | 2026-11-04 | Documentación desactualizada: nombres de variables incorrectos, endpoints de perfil ausentes, dashboard descrito como solo admin y enlace muerto a `AUDIT_ANALYSIS_REPORT.md`. | `PROJECT_CONTEXT.md` y `backend_api_guide.md` reescritos contra el código; README con índice documental; referencia H-06 trasladada a R-10. |

---

## Plan de remediación sugerido

### Fase 1 — P1 (seguridad de sesión)

1. R-01: dejar el access token solo en memoria y probar el refresh silencioso.
2. R-02: revocar refresh tokens al cambiar/resetear contraseña.
3. R-03: decidir estrategia CSRF o exigir `Authorization` en mutaciones.
4. R-04: endurecer el seed y eliminar el default en producción.

### Fase 2 — P2 (contrato, datos y operación)

1. R-05, R-06, R-07, R-09, R-22: validación de query, módulo de auditoría, envelope de errores y auto-gestión de admin.
2. R-08, R-15: rotación atómica y TTL de blacklist coherente.
3. R-10, R-11: retención de auditoría y validación de foto.
4. R-12, R-13, R-14: tests/CI, puerto único e higiene local.

### Fase 3 — P3

R-16 a R-20 según impacto y capacidad.

---

## Definición de terminado de un riesgo

Un riesgo solo pasa a `Resuelto` cuando:

- [ ] Existe un cambio verificable en el código o la configuración.
- [ ] Se ejecutó una prueba, build o verificación con evidencia.
- [ ] Se actualizaron los documentos afectados.
- [ ] Se registró la entrada en `implementado_*.md`.
- [ ] `MEMORY.md` refleja el nuevo estado.
- [ ] El ID conserva fecha y evidencia; no se reutiliza.
