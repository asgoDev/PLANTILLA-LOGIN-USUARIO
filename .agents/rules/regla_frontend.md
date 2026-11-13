# Regla Frontend — Plantilla Login & Control de Usuarios

> Obligatoria para cualquier cambio en `frontend/`. Última revisión: 2026-11-05.
> Conflicto: instrucción del usuario > esta regla > [`AGENTS.md`](../../AGENTS.md) > código existente.
> Detalle durable: [`conocimiento_front.md`](../../conocimiento_front.md). Contexto: [`PROJECT_CONTEXT.md`](../../PROJECT_CONTEXT.md).

---

## 1. Ámbito y enfoque

- Un cambio toca una pantalla, un hook y su servicio; no rediseñes módulos completos.
- No cambies el stack, el router, el sistema de temas ni las dependencias sin autorización.
- No modifiques el backend en el mismo cambio salvo orden explícita.
- Mantén JavaScript/JSX; no introduzcas TypeScript ni librerías de UI.

## 2. Pre-vuelo obligatorio

- [ ] Leer [`AGENTS.md`](../../AGENTS.md), [`MEMORY.md`](../../MEMORY.md) y esta regla.
- [ ] Revisar `git status` y no pisar cambios ajenos.
- [ ] Identificar ruta, rol, hook, query key y servicio afectados.
- [ ] Revisar el contrato real en [`backend_api_guide.md`](../../backend_api_guide.md).
- [ ] Revisar riesgos abiertos relacionados en [`documentacion/riesgos_pendientes.md`](../../documentacion/riesgos_pendientes.md).
- [ ] Confirmar el estado de carga, vacío y error de la pantalla.
- [ ] Definir la verificación (`pnpm build` como mínimo).

## 3. Arquitectura y flujo de datos

- Las páginas no llaman `axios` ni `fetch` directamente; usan `services/`.
- El estado del servidor vive en TanStack Query; no lo dupliques en Zustand.
- Zustand se reserva para auth, UI y modales.
- Un hook por recurso/acción; las mutaciones invalidan las query keys afectadas.
- Mantén el desempaquetado del envelope: `response.data.data` o `response.data` según el hook.
- No introduzcas `_id`; los DTO usan `id`.

### Query keys vigentes

| Recurso | Query key |
|---|---|
| Usuarios (lista) | `['users', 'list', { page, ...filters }]` |
| Usuario (detalle) | `['users', 'detail', id]` |
| Auditoría (logs) | `['auditoria', 'logs', { page, ...filters }]` |
| Auditoría (módulos) | `['auditoria', 'modules']` |
| Dashboard | `['dashboard', 'stats', userId]` |
| Perfil | `['profile']` |

Si añades una query key, documéntala aquí y en `conocimiento_front.md`.

## 4. Autenticación y sesión

- No guardes el refresh token en el cliente; viaja por cookie `httpOnly`.
- No desactives el interceptor de refresh ni el `BroadcastChannel`.
- No dupliques llamadas a `/auth/refresh` en componentes; usa el interceptor.
- `ProtectedRoute` solo valida autenticación; las páginas administrativas validan rol.
- No confíes en ocultar un botón: la autorización real está en el backend.
- Mantén `sessionExpiry` sincronizado con la respuesta del servidor; no lo inventes.
- Si tocas `App.jsx`, confirma que cada comprobación lea el `sessionExpiry` vigente desde Zustand (R-16 resuelto).

## 5. Formularios y errores

- Usa React Hook Form + Zod; no valides solo con atributos HTML.
- La validación del cliente es UX; el backend vuelve a validar.
- Muestra errores de servidor con toast y, si aplica, asígnalos al campo.
- No envíes campos que el backend ignora (por ejemplo, `cedula` en edición) sin revisar el contrato.
- Mantén el autoformato de teléfono y las reglas de contraseña existentes.
- No borres el flujo de logout con countdown tras cambiar contraseña.

## 6. UI y design system

- Reutiliza `Button`, `Input`, `Icon`, `Avatar`, `DetailRow`, `ModalShell` y los tokens Tailwind.
- No introduzcas colores hardcodeados; usa tokens semánticos y temas.
- Mantén el layout responsive: sidebar colapsable, topbar y main con scroll.
- Los modales se registran en `ModalOutlet`/`MODAL_REGISTRY`; no crees portales sueltos.
- Si cambias identidad, tema o tipografía, actualiza `site.config.js` **y** `index.html` (R-20).
- No uses emojis en UI ni documentación técnica; usa iconos.

## 7. Roles y navegación

- `Sidebar` filtra enlaces por rol; las páginas administrativas vuelven a validar.
- No añadas una ruta administrativa sin guarda de rol en la página.
- Mantén la ruta `/` como dashboard y `/login` como entrada pública.
- No enlaces a rutas inexistentes; hoy `/configuracion` está muerta (R-17).

## 8. Rendimiento

- No reduzcas `staleTime` sin motivo; la configuración global es 5 min.
- No hagas refetch agresivo al enfocar; está desactivado a propósito.
- Pagina en servidor cuando la API lo permita; no traigas colecciones completas.
- No añadas librerías de estado o caché nuevas sin aprobación.
- Si añades una tabla grande, revisa renderizado y memoización antes de optimizar.

## 9. Seguridad frontend

- No guardes tokens, contraseñas ni PII en `localStorage` más allá de lo existente.
- No imprimas tokens ni respuestas sensibles en consola.
- No construyas HTML con entrada del usuario (`dangerouslySetInnerHTML`).
- No desactives `withCredentials` ni el manejo de cookies.
- Cloudinary usa preset unsigned; no introduzcas secretos en variables `VITE_*`.
- El modo maqueta guarda Data URLs; no lo presentes como almacenamiento de producción (R-11).

## 10. Convenciones de código

- Componentes PascalCase; hooks `useX`; servicios camelCase.
- Conserva el estilo del archivo (comillas, punto y coma, indentación).
- No reformatees archivos completos ni renombres props existentes.
- Textos de UI y mensajes en español; identificadores de dominio en español.
- Enlaces relativos en documentación; fechas ISO.

## 11. Post-vuelo obligatorio

- [ ] Ejecutar `pnpm build` en `frontend/`.
- [ ] Revisar la consola del navegador si el cambio afecta auth, queries o modales.
- [ ] Verificar estados de carga, vacío, error y permisos.
- [ ] Actualizar [`PROJECT_CONTEXT.md`](../../PROJECT_CONTEXT.md) si cambió una ruta o flujo.
- [ ] Registrar la entrada en [`documentacion/implementado_frontend.md`](../../documentacion/implementado_frontend.md).
- [ ] Actualizar [`MEMORY.md`](../../MEMORY.md) si cambió el estado.
- [ ] Actualizar [`conocimiento_front.md`](../../conocimiento_front.md) si la decisión es durable.
- [ ] Añadir o actualizar el riesgo en [`documentacion/riesgos_pendientes.md`](../../documentacion/riesgos_pendientes.md).
- [ ] Presentar la propuesta de commit en español, sin ejecutarla.

## 12. Prohibiciones explícitas

- **PROHIBIDO** guardar refresh tokens en el cliente o desactivar el interceptor.
- **PROHIBIDO** confiar en la UI para autorizar; el backend decide.
- **PROHIBIDO** introducir dependencias, TypeScript o un rediseño global sin aprobación.
- **PROHIBIDO** exponer tokens, contraseñas o PII en consola, documentos o ejemplos.
- **PROHIBIDO** cerrar con "debería funcionar" sin `pnpm build` y evidencia.
- **PROHIBIDO** ejecutar el commit; solo se propone.
