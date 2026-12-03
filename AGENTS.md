# AGENTS.md — Plantilla Login & Control de Usuarios

> Reglas mínimas para agentes. Todo el conocimiento del proyecto (arquitectura, modelo de datos, convenciones, trampas, registro de riesgos R-01..R-22, historial y pendientes sin verificar) vive en la memoria Engram del proyecto: buscala antes de tocar auth, datos, contratos o frontend.
> Si el código y la documentación discrepan, la verdad es el código, y se corrige la documentación antes de cerrar.

---

## 1. Contexto

Plantilla full-stack reutilizable: autenticación JWT, RBAC, gestión de usuarios, auditoría y perfil. Backend Node.js ESM + Express 4 + Mongoose 8 + Zod 3; frontend React 18 + Vite 6 + Tailwind 3 + TanStack Query 5 + Zustand 5. pnpm por aplicación, sin workspace raíz. No hay suite de tests, lint ni CI.

Roles reales: `admin` y `usuario`. No hay multi-tenancy ni scoping por organización.

- Contrato HTTP vigente: [`backend_api_guide.md`](./backend_api_guide.md).
- Onboarding e instalación: [`README.md`](./README.md).
- Plan en curso: `documentacion/local/plan-implementacion-better-auth-definitivo.md` (local, no versionado).

## 2. Reglas que no se negocian

1. **Cero secretos.** Prohibido leer, imprimir, copiar o documentar valores de `.env`, `backend/request.http` o credenciales reales. Solo nombres de variables y placeholders en `.env.example`. Nunca hardcodees tokens, contraseñas ni cadenas de conexión.
2. **Seguridad sobre comodidad.** Prohibido desactivar `helmet`, CORS con credenciales, `express-mongo-sanitize`, rate limiting, validación Zod, `authenticate`, `authorize`, ni el interceptor de refresh del frontend. Una excepción exige autorización explícita y registro en memoria con fecha, motivo y alcance.
3. **Foco por ámbito y capa.** Un cambio toca un módulo y una capa a la vez. Si el impacto cruza módulos, aplicá el mínimo y consultá.
4. **Contratos y arquitectura.** No cambies sin autorización rutas, campos, DTOs, roles, códigos de error, semántica de borrado, versionado ni estructura de módulos. No añadas capas, dependencias ni servicios externos sin justificar y pedir aprobación.
5. **Borrado lógico.** Los usuarios se desactivan (`estado = 'inactivo'`); no existe borrado físico.
6. **Deudas P1 vigentes.** Access token en `localStorage` (R-01), cambio de contraseña sin revocar refresh (R-02) y cookies `sameSite: 'none'` sin CSRF (R-03). No las empeores; su definición completa está en memoria.
7. **Ruteo de base por entorno.** Toda decisión de a qué base se conecta un proceso vive en `backend/src/infrastructure/database/destino-bd.js`; no la dupliques. Invariantes: **app** → `MONGO_URI` y jamás con `NODE_ENV=test`; **tests y limpieza** → `MONGO_URI_TEST`, con base terminada en `_test` y distinta de `MONGO_URI`; **seed** → `MONGO_URI` solo con `--confirmar-base-real`. Una `MONGO_URI` **sin nombre de base se rechaza a propósito** (`verificarConexion`): la base toleraba ese caso —el driver caía en una base por defecto— y aquí no, porque el operador debe decir siempre sobre qué base escribe. Nunca imprimas URIs, hosts ni credenciales: solo nombres de variables y de bases; los errores de conexión se registran redactados con `redactarErrorDeConexion` (nombre y código, sin mensaje del driver).
8. **IP del cliente (R-33).** La IP de la auditoría, de `session.ipAddress` y de los rate limits sale **solo** de `req.ip`, calculado por Express con `trust proxy`. Prohibido leer `X-Forwarded-For`, `X-Real-IP` o cabeceras propias en cualquier otro punto: el único lugar donde se decide es `backend/src/shared/network/ip.js`. El número de saltos confiables es `TRUST_PROXY` (entero; por defecto `1`; `false`/`0` lo desactivan; `true` está rechazado porque confiaría en cualquier cadena) y solo se aplica con `NODE_ENV=production`. En el deploy real —cliente → Vercel → Render— hay **dos** proxies: `TRUST_PROXY=2`. Calibración y qué hacer si la IP auditada no es la del cliente: ver `README.md`.

## 3. Verificación antes de cerrar

- Backend: `node --check` sobre cada archivo tocado.
- Frontend: `pnpm build` en `frontend/`.
- Regresiones: `grep` de campos, imports, rutas y query keys afectados.
- Si tocás auth, permisos, validación o datos, agregá o proponé una prueba y registrá la evidencia. Prohibido cerrar con "debería funcionar".

## 4. Documentación, memoria y commits

- Cambio de contrato HTTP ⇒ actualizar [`backend_api_guide.md`](./backend_api_guide.md).
- Hechos durables (decisiones, trampas, riesgos, estado, pendientes) ⇒ memoria Engram del proyecto. La documentación de gobernanza anterior fue absorbida ahí y ya no existe como archivos.
- UI, mensajes, documentación y commits en español; identificadores de dominio en español.
- Presentá propuestas de commit semánticas en español (`feat`, `fix`, `refactor`, `docs`, `chore`, `test`, `perf`) con `Verificación: <comando> -> <resultado>` y `Riesgos: <IDs|ninguno>`. No ejecutes commits, push, PR ni acciones destructivas sin orden explícita.
