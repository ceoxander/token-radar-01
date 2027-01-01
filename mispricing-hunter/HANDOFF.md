# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fases 0-4 completadas).

## Estado
- Fases 0-4 completadas y commiteadas.
- Fase 4: digest diario de 3 gangas (`GET /api/cron/digest`, cron `0 12 * * *`), webhook `/api/telegram/webhook` con `/start` (enlace de suscripción + contador), contador público de aciertos en landing/digest//start; `vercel.json` con crons `*/10` (scan) y `0 12` (digest).
- Gates F1-F4 verificados en local; 33/33 tests y build OK. Sin credenciales reales (B-001): post real a Telegram bloqueado (B-005).

## Siguiente acción
- Fase 5: categorías por YAML (`config/categories.yaml` + `lib/categories.ts` con paquete `yaml`), migración de datos actuales a la categoría `tech` (migración 0004 o script), `outputFileTracingIncludes`, test de añadir categoría sin tocar código.

## Archivos tocados (fase 4)
- `lib/{distribution,digest,public,config,telegram}.ts`
- `app/api/cron/digest/route.ts`, `app/api/telegram/webhook/route.ts`
- `vercel.json`, `tests/distribution.test.ts`, `.env.example`, `README.md`
