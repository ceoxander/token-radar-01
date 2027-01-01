# HANDOFF.md — estado exacto del trabajo

Actualizado: 2027-01-01 (fases 0-3 completadas).

## Estado
- Fases 0-3 completadas y commiteadas.
- Fase 3: landing pública `/` (5 gangas demo, contador de aciertos, planes), panel en `/panel`, auth Supabase Auth (`@supabase/ssr`) con fallback demo local (cookie HMAC), tabla `subscriptions` (migración 0003), límites por plan (2/25/100 alertas al día), webhook Lemon Squeezy HMAC (200/401) y checkout por env.
- Gates verificados en local con `npm run build` y servidor `npm run start`; 27/27 tests. Sin credenciales reales (B-001): pago y Supabase Auth real sin validar.

## Siguiente acción
- Fase 4: digest diario con 3 mejores gangas, post automático a canal de Telegram (`TELEGRAM_CHANNEL_ID`), `/api/telegram/webhook` con `/start` que responde con enlace de suscripción, contador público de aciertos, cron diario; gate: post real a canal de prueba (bloqueado por B-001 → documentar).

## Archivos tocados (fase 3)
- `lib/{plans,session,lemonsqueezy,auth,public,config,types,pipeline,telegram}.ts`
- `lib/store/{memory,supabase}.ts`, `supabase/migrations/0003_subscriptions.sql`
- `app/page.tsx` (landing), `app/panel/page.tsx`, `app/login/page.tsx`, `components/AuthForm.tsx`, `components/Dashboard.tsx`
- `app/api/auth/{signup,login,logout,me}/route.ts`, `app/api/webhooks/lemonsqueezy/route.ts`
- Guards en `app/api/{dashboard,history,purchases,purchases/[id],scan}/route.ts`; eliminado `middleware.ts`
- `tests/product.test.ts`, `.env.example`, `README.md`
