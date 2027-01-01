# DECISIONS.md — decisiones autónomas

Cada línea justifica una elección tomada sin preguntar. Formato: fecha · decisión · motivo.

- 2027-01-01 · El proyecto activo es `mispricing-hunter/` (ahí viven `README.md`, `GRAY.md` y la app Next.js); los documentos de gestión viven en esa carpeta y los commits se hacen desde el repo git padre. · Es la única carpeta con el MVP y evita tocar la landing existente.
- 2027-01-01 · Sin credenciales de Supabase/Telegram/Lemon Squeezy/Vercel se usa el modo demo y se marca la fase afectada como degradada en `BLOCKERS.md`. · La regla del MVP permite modo demo cuando falta una credencial; el entorno no tiene secretos.
- 2027-01-01 · Corredor de tests: `tsx` + `node:test` (devDependency gratuita) en lugar de Jest/Vitest. · Menos peso, cero configuración y soporte nativo de TypeScript.
- 2027-01-01 · El cron de Vercel pasa a cada 10 minutos en `vercel.json` aunque el plan Hobby no lo permita; se documenta el límite y la alternativa gratuita externa. · Lo exige la fase 6; el archivo es reversible.
