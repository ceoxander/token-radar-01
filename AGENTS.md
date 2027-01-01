# XANDER-MONEY-AGENT

Landing de aterrizaje para vender un servicio de automatización y captar clientes/pagos. Stack: HTML + CSS + JS estático (sin build), servido con `python3 -m http.server` o x_build.

## Status
Updated 2026-12-31, open. La landing tiene formulario mock (localStorage) y botón de plan. Procesos de dinero en `tools/`. $0 cobrado hasta ahora.

## Run
Abrir index.html en el navegador, o `python3 -m http.server 8000` y entrar a http://localhost:8000

## Map
- index.html — landing, sección hero, beneficios, precios, contacto y pago
- style.css — estilos
- script.js — formulario de contacto y botón de pago (mock, listo para Stripe)
- tools/wallet.mjs — billetera Solana local: `new`, `address`, `register`, `list`, `balance`
- tools/radar.mjs — escanea concursos abiertos de make.fun, ordena por premio/esfuerzo y arma la escalera de bola de nieve; escribe `reports/radar-AAAA-MM-DD.md`
- tools/snowball.mjs — proceso diario: radar + premios por cobrar + estado del desk; escribe `reports/plan-AAAA-MM-DD.md`
- tools/desk-join-wait.sh — espera a las 12:00Z y hace `desk join` de la ronda sharpe-climb 20261231; log en `reports/desk-join-20261231.log`
- reports/desk-20261231-research.md — pruebas y resultados sobre la estrategia del desk
- data/snowball.json — historial de escaneos del radar
- .wallets/entry-wallet.json — billetera privada (NO commitear; está en .gitignore)
- mispricing-hunter/ — MVP "misprice hunter": Next.js 15 + TS + Tailwind + Supabase + Telegram. Scraper de anuncios (Cheerio) con mediana 30 días, panel privado, botón comprado y P&L. Arranca en modo demo sin credenciales: `cd mispricing-hunter && cp .env.example .env.local && npm install && npm run dev`. Docs: `mispricing-hunter/README.md` y `mispricing-hunter/GRAY.md`

## Decisions
- 2026-12-31: se creó y registró la billetera `CPBM9cXfDPcPkAqMBXv9edkaE9a1BHEJfWgb2ymAZJ7M` en la cuenta make.fun `mellow-comet-55-1647` (tipo registered, `paid: any`). Las entradas nuevas firmadas con ella pagan a esa billetera.
- La billetera vieja `Am1Yz...` sigue vinculada y es primaria; el premio de la entrada antigua `desk-sharpe-climb-20261224` (si gana) va a esa billetera, cuya llave se perdió.
- Canal principal: ronda desk `sharpe-climb` (repo `makedotfun/sharpe-climb`). Es gratis, no exige transcripciones y paga $250 entre el top 10.
- Los concursos "First to pass" de $2 ya tienen ganador; no entrar a esos.
- No prometer $1,000 en un día. Ingresos posibles: premios de make.fun en USDC.
- 2026-12-31: ronda sharpe-climb 20261231: entrada programada a las 12:00Z. Puntos solo por cambios acreditados; la cabeza (Sharpe 6.70) exige +0.5 Sharpe. Probé sleeves de reversión, tendencia y momentum, y ajustes de parámetros: nada supera el margen todavía. No enviar candidatas débiles (un rechazo gasta reputación).
- 2026-12-31: VoidMac (repo que pidió el usuario) no compila en esta Mac: falta Xcode completo para el plugin SwiftUIMacros.
