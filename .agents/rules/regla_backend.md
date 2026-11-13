# Regla Backend — Plantilla Login & Control de Usuarios

> Obligatoria para cualquier cambio en `backend/`. Última revisión: 2026-11-05.
> Conflicto: instrucción del usuario > esta regla > [`AGENTS.md`](../../AGENTS.md) > código existente.
> Detalle durable: [`conocimiento_back.md`](../../conocimiento_back.md). Contrato: [`backend_api_guide.md`](../../backend_api_guide.md).

---

## 1. Ámbito y enfoque

- Un cambio toca un módulo y una capa a la vez. Si el impacto cruza módulos, detente y consulta.
- No cambies contratos, dependencias, migraciones, roles ni configuración funcional sin autorización.
- No modifiques frontend en el mismo cambio salvo que el usuario lo pida explícitamente.

## 2. Pre-vuelo obligatorio

- [ ] Leer [`AGENTS.md`](../../AGENTS.md), [`MEMORY.md`](../../MEMORY.md) y esta regla.
- [ ] Revisar `git status` y no pisar cambios ajenos.
- [ ] Identificar el módulo, la ruta, el rol y el DTO afectados.
- [ ] Revisar el contrato actual en [`backend_api_guide.md`](../../backend_api_guide.md).
- [ ] Revisar riesgos abiertos relacionados en [`documentacion/riesgos_pendientes.md`](../../documentacion/riesgos_pendientes.md).
- [ ] Confirmar el flujo: `Route -> authenticate/authorize -> validate -> Controller -> Service -> Repository -> Model -> DTO`.
- [ ] Definir el comando de verificación concreto.

## 3. Arquitectura y convenciones

- Mantén la inyección manual en `src/container.js`; no introduzcas contenedores, capas ni patrones nuevos sin aprobación.
- Un módulo nuevo replica `controller`, `service`, `repository`, `model`, `validation` y `routes`; regístralo en el contenedor y móntalo en `src/routes/v1/index.js`.
- Los controllers orquestan y llaman `next(error)`; la lógica vive en services y el acceso a datos en repositories.
- Devuelve siempre DTOs, nunca documentos Mongoose crudos ni `password`.
- Usa ES Modules y conserva el estilo (comillas, indentación, JSDoc) del archivo que tocas.
- No reformatees archivos completos ni renombres campos existentes por preferencia.

## 4. Autorización y scoping

- Toda ruta administrativa debe llevar `authenticate` y `authorize('admin')`; no confíes en la UI.
- No hay multi-tenancy: no inventes filtros por comunidad, empresa o propietario.
- El rol se lee del JWT (`req.user.role`); nunca del body.
- Un acceso denegado debe ser `403`; un recurso inexistente, `404` con su código.
- Si añades una ruta nueva, actualiza la matriz de [`AGENTS.md`](../../AGENTS.md) y la guía de API.
- No expongas datos de otro usuario por `GET /profile` ni por parámetros de query.

## 5. Modelos y datos

- No cambies la semántica de borrado: `User` usa soft delete (`estado = 'inactivo'`).
- `cedula` y `email` son únicos; `cedula` es inmutable desde la API de actualización.
- Mantén `password` con `select: false` y el hash bcrypt de 12 rondas.
- No añadas campos a `toUserDTO` sin revisar PII y contrato del frontend.
- Cualquier índice nuevo debe justificarse por una query real; no dupliques índices.
- No ejecutes migraciones ni scripts destructivos sin autorización y backup.

## 6. Validación y errores

- Todo body nuevo o modificado pasa por Zod en la ruta con `validate(schema)`.
- Valida también query params con Zod; el listado de usuarios ya usa `listUsersQuerySchema` (R-05 resuelto).
- Los errores esperados se lanzan como `AppError(message, statusCode, code)`.
- No devuelvas stack, consultas Mongo ni detalles internos en producción.
- Mantén el envelope `{ success, message?, data, pagination? }` en respuestas exitosas.
- No agregues un formato de error alternativo; canaliza los errores por `AppError` y `errorHandler` (R-07 resuelto).

## 7. Autenticación y seguridad

- No desactives `helmet`, CORS con credenciales, `express-mongo-sanitize`, rate limits, `authenticate` ni `authorize`.
- No hardcodees secretos, tokens, contraseñas ni cadenas de conexión.
- Lee configuración solo de `process.env`; documenta nombres, nunca valores.
- No leas ni imprimas `.env` ni `request.http`.
- Mantén el access token corto y el refresh en cookie `httpOnly`.
- Si tocas refresh/logout, revisa blacklist Redis + MongoDB y la rotación.
- No empeores R-01, R-02, R-03, R-04, R-08 ni R-15; si tu cambio los afecta, dilo.

## 8. Auditoría

- El middleware global audita `POST`, `PUT`, `PATCH` y `DELETE`; no lo desactives.
- Toda acción nueva debe caer en un módulo y una acción existentes o justificar una ampliación.
- No guardes contraseñas, tokens ni secretos en `detalles`; el saneamiento recursivo es obligatorio.
- Revisa que el `modulo` sea correcto también en rutas versionadas (R-06).
- La auditoría es fire-and-forget; no conviertas un fallo de log en un fallo de la operación.

## 9. Post-vuelo obligatorio

- [ ] Ejecutar `node --check` sobre cada archivo tocado.
- [ ] Si el cambio afecta auth, permisos, validación o datos, ejecutar una prueba manual o proponer una automatizada.
- [ ] Buscar referencias rotas con `grep` (campos, rutas, imports, DTOs).
- [ ] Actualizar [`backend_api_guide.md`](../../backend_api_guide.md) si cambió el contrato.
- [ ] Actualizar [`PROJECT_CONTEXT.md`](../../PROJECT_CONTEXT.md) si cambió un flujo o módulo.
- [ ] Registrar la entrada en [`documentacion/implementado_backend.md`](../../documentacion/implementado_backend.md).
- [ ] Actualizar [`MEMORY.md`](../../MEMORY.md) si cambió el estado o una decisión.
- [ ] Añadir o actualizar el riesgo en [`documentacion/riesgos_pendientes.md`](../../documentacion/riesgos_pendientes.md).
- [ ] Presentar la propuesta de commit en español, sin ejecutarla.

## 10. Prohibiciones explícitas

- **PROHIBIDO** exponer `.env`, `request.http`, tokens, contraseñas o PII en el chat o en documentos.
- **PROHIBIDO** desactivar validación, autorización o rate limiting "para probar".
- **PROHIBIDO** cambiar rutas, campos, roles o códigos de error sin autorización.
- **PROHIBIDO** introducir dependencias o servicios externos sin justificación y aprobación.
- **PROHIBIDO** cerrar con "debería funcionar" sin `node --check` y evidencia.
- **PROHIBIDO** ejecutar el commit; solo se propone.
