# Regla de Documentación y Cierre — Plantilla Login & Control de Usuarios

> Obligatoria antes de cerrar cualquier tarea. Última revisión: 2026-11-04.
> Conflicto: instrucción del usuario > esta regla > [`AGENTS.md`](../../AGENTS.md) > código existente.

---

## 1. Principio rector: la verdad está en el código

Si el código y la documentación discrepan, gana el código. La documentación se corrige antes de cerrar la tarea. No se documenta lo que "debería" existir: se documenta lo verificado o se marca `POR VERIFICAR`.

No inventes endpoints, roles, comandos, estados ni fechas. No copies dominio, riesgos o stack de otros proyectos.

## 2. Comunicación en el chat

- Respuestas breves, con rutas relativas y enlaces a los documentos.
- No repitas en el chat lo que ya está en `implementado_*.md` o en `MEMORY.md`.
- Informa riesgos P0/P1 de inmediato, con archivo, impacto y recomendación.
- Si no pudiste verificar algo, dilo explícitamente; no cierres con "debería funcionar".
- No incluyas secretos, tokens, contraseñas ni PII real.

## 3. Documentos y responsabilidades

| Documento | Responsabilidad | Cadencia |
|---|---|---|
| [`AGENTS.md`](../../AGENTS.md) | Reglas transversales, invariantes e índice | Casi inmutable |
| [`MEMORY.md`](../../MEMORY.md) | Estado actual, decisiones vigentes y riesgos | Cierre de cambio/sprint |
| [`PROJECT_CONTEXT.md`](../../PROJECT_CONTEXT.md) | Mapa global del sistema | Cambio estructural |
| [`conocimiento_back.md`](../../conocimiento_back.md) | Decisiones durables y trampas backend | Decisión durable |
| [`conocimiento_front.md`](../../conocimiento_front.md) | Decisiones durables y trampas frontend | Decisión durable |
| [`backend_api_guide.md`](../../backend_api_guide.md) | Contrato HTTP exacto | Cambio de API |
| [`.agents/rules/`](../../.agents/rules/) | Reglas operativas por ámbito | Cambio de convención |
| [`documentacion/riesgos_pendientes.md`](../../documentacion/riesgos_pendientes.md) | Backlog priorizado de riesgos | Detección/resolución |
| [`documentacion/implementado_backend.md`](../../documentacion/implementado_backend.md) | Historial backend | Cada implementación |
| [`documentacion/implementado_frontend.md`](../../documentacion/implementado_frontend.md) | Historial frontend | Cada implementación |
| `documentacion/local/` | Planes y notas locales | Uso libre, no versionado |

Cada hecho tiene una sola fuente canónica. Los demás documentos enlazan, no copian.

## 4. Sincronización de `backend_api_guide.md`

Actualízala cuando cambie cualquiera de estos elementos:

- Ruta, método, rol o middleware.
- Body, query, DTO de salida o envelope.
- Código de error, validación o rate limit.
- Flujo de autenticación, cookies o refresh.
- Versión de API o alias `/api` y `/api/v1`.

Incluye: roles, headers, body/query con tipo y obligatoriedad, respuesta de ejemplo, errores y efecto del rol. No pegues valores reales.

## 5. Sincronización de `PROJECT_CONTEXT.md`

Actualízalo cuando cambie:

- Un módulo, una capa o el flujo de una petición.
- Una ruta/pantalla o un rol.
- El modelo de datos o la semántica de borrado.
- El stack, los comandos o las variables de entorno (solo nombres).
- El estado de una funcionalidad relevante.

No conviertas `PROJECT_CONTEXT.md` en changelog ni en copia de la guía de API.

## 6. Registro de implementaciones

Formato obligatorio en `documentacion/implementado_backend.md` o `implementado_frontend.md`:

```markdown
## YYYY-MM-DD — <Módulo> (<Backend|Frontend>)

- **Objetivo:** ...
- **Archivos:** ...
- **Cambios:** ...
- **Verificación:** comando y resultado.
- **Riesgos / deudas:** IDs o "ninguno".
```

Reglas:

- Una entrada por implementación; no borrar entradas anteriores.
- Fechas ISO.
- Si no hubo cambio de código (auditoría, documentación), decirlo.
- Registrar la verificación real, no la esperada.

## 7. Reglas de `MEMORY.md`

- Máximo aproximado: 100 líneas.
- Contiene estado actual, decisiones vigentes, riesgos con ID y próximos pasos.
- No es un changelog: la historia va a `implementado_*.md`.
- No duplica el detalle de `riesgos_pendientes.md`; lista IDs y enlaza.
- Se actualiza al cerrar un cambio relevante o un sprint, y cuando cambia una decisión.
- Fecha de última actualización en ISO.

## 8. Conocimiento de largo plazo

- `conocimiento_back.md` y `conocimiento_front.md` registran el "por qué", invariantes y trampas.
- No registran tareas ni historial cronológico.
- Si una decisión cambia, actualiza la entrada y deja rastro de la decisión anterior si afecta a terceros.
- Enlaza al riesgo con ID cuando la trampa sea accionable.

## 9. Documentación local (`documentacion/local/`)

- Planes, matrices, auditorías y borradores.
- No se versiona; está en `.gitignore`.
- No contiene secretos, tokens ni PII.
- No es fuente canónica: si una decisión debe durar, se mueve a `MEMORY.md` o `conocimiento_*.md`.

## 10. Propuesta de commit

Al cerrar, presenta una propuesta en español con estándar semántico:

```text
tipo(ámbito): resumen breve

- Cambio 1.
- Cambio 2.

Verificación: <comando> -> <resultado>.
Riesgos: <IDs o "ninguno">.
```

Tipos: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`, `perf`.
**No ejecutes el commit** salvo instrucción explícita.

## 11. Checklist de cierre documental

- [ ] ¿El código y la documentación coinciden?
- [ ] ¿Se actualizó la guía de API si cambió el contrato?
- [ ] ¿Se actualizó `PROJECT_CONTEXT.md` si cambió un flujo?
- [ ] ¿Se registró la implementación en `implementado_*.md`?
- [ ] ¿Se actualizó `MEMORY.md` si cambió el estado o una decisión?
- [ ] ¿Se actualizó `conocimiento_*.md` si la decisión es durable?
- [ ] ¿Se registró o resolvió el riesgo con ID y evidencia?
- [ ] ¿Los enlaces relativos resuelven?
- [ ] ¿No hay secretos, tokens, contraseñas ni PII?
- [ ] ¿`MEMORY.md` sigue dentro del límite?
- [ ] ¿Se ejecutó la verificación real?
- [ ] ¿Se presentó la propuesta de commit sin ejecutarla?

## 12. Estado de la deuda documental

- El 2026-11-04 se reescribieron `PROJECT_CONTEXT.md` y `backend_api_guide.md`, se creó la estructura de gobernanza y se añadió el índice al README.
- La documentación previa contenía nombres de variables incorrectos, endpoints de perfil ausentes y una referencia muerta a `AUDIT_ANALYSIS_REPORT.md`; se corrigió en la línea base.
- Cualquier nueva discrepancia se registra como riesgo con ID en `riesgos_pendientes.md`; no se deja como nota suelta.
- **Recomendación pendiente:** no hay CI ni script que valide enlaces, tamaños o secretos. Añadir un script de verificación (por ejemplo, `scripts/verify-docs.mjs`) ejecutable en local/CI; no existe todavía.
