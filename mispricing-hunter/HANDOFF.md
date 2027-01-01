# HANDOFF.md — estado final (fases 0-6)

Actualizado: 2027-01-01.

## Estado
- Fases 0-5 completadas y verdes; Fase 6 completada con gate degradado (B-004/B-005).
- 38/38 tests (`npm test`), `npm run build` OK, `npm run evaluate` con precisión 1.000 (0 FP, cobertura 1.000, 15/15, z calibrado 3.0).
- URL temporal anónima de demostración: `https://rushing-kazoo-eb5xfw2.tmp.now` (expira ~58 min desde 06:56Z; sin crons ni variables, modo demo). `/api/health` 200, `/` 200 con 5 gangas demo, `/login` 200, `/panel` 307.
- `vercel.json` con crons `*/10 * * * *` (scan) y `0 12 * * *` (digest). Vercel Hobby limita crons a 1/día; alternativa gratuita documentada (GitHub Actions/cron-job.org).

## Siguiente acción exacta
1. `npx vercel login` o exportar `VERCEL_TOKEN`; cargar variables de producción (ver README `Deploy en Vercel`); ejecutar migraciones 0001-0004 en Supabase; `npx vercel --prod` y dominio.
2. Definir `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `TELEGRAM_WEBHOOK_SECRET`; registrar `setWebhook`; ejecutar `/api/cron/digest` y confirmar post real (cierra B-005).
3. Configurar productos/checkout y webhook de Lemon Squeezy; probar compra real (cierra B-001).
4. Resolver scraping en vivo con tokens oficiales/proxy (B-002) para sustituir las 5 gangas demo por reales (B-003).

## Archivos de gestión
`PROGRESS.md`, `TELEMETRY.md`, `DECISIONS.md`, `BLOCKERS.md`, `HANDOFF.md`, `README.md` y `GRAY.md` actualizados. Repo git padre con commits por fase: F0 `ff6614c`, F1 `011dc6e`, F2 `1274e02`, F3 `ec4d184`, F4 `4cff6af`, F5 `eff382e`, F6 (este commit).
