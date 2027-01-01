# Zona gris legal y plan de monetización

> Este documento es un análisis operativo, no asesoría legal. Antes de cobrar por el servicio, revisa las leyes de tu país y los ToS vigentes de cada marketplace. La regla de oro: **los datos públicos no son libres de toda obligación**, y cumplir la ley no te exime de cumplir contratos (ToS).

---

## 1. Qué es scraping de datos públicos

Scraping es pedir páginas o endpoints públicos como lo haría un navegador y extraer información de ellos (precio, título, ubicación, reputación del vendedor). En este proyecto:

- Solo se piden URLs públicas de búsqueda; no se inicia sesión ni se accede a áreas privadas.
- No se resuelven CAPTCHAs ni se evade `429`/`403`/verificación de cuenta: cuando una fuente bloquea, se abandona esa fuente en ese escaneo.
- Se guardan **hechos** (precio, título normalizado, modelo, enlace, mediana), no copias de descripciones ni galerías de fotos.
- Se usa baja tasa (1 petición cada 2 s por dominio), caché de 10 min, user-agent rotado y respaldo en APIs oficiales cuando existen.
- La fuente de Facebook Marketplace viene desactivada por defecto.

Los datos "públicos" son los que cualquiera puede ver sin credenciales. Aun así, su uso masivo o automatizado puede chocar con los Términos de Servicio (contrato privado), con derechos de autor, con derechos de bases de datos y con la protección de datos personales.

---

## 2. Dónde está exactamente la zona gris

### 2.1 Términos de Servicio (ToS): el riesgo más probable

Los ToS de los marketplaces suelen prohibir "acceder mediante robots, spiders, scrapers" o "recolectar información de forma automatizada". Incumplirlos no es delito penal en la mayoría de jurisdicciones, pero ellos pueden:

- cerrar cuentas y bloquear IPs;
- enviar requerimientos de cese (cease & desist);
- demandar por incumplimiento contractual o por daños si el scraping afecta su servicio.

**Lo que está más cerca de zona verde:** usar APIs oficiales. eBay Browse API y MercadoLibre API existen justamente para terceros; el scraping HTML es el plan B, no el plan A, si buscas operar en serio.

**Lo que está en zona roja:** scrapear Facebook Marketplace (Meta prohíbe el scraping en sus ToS y ha litigado contra scrapers), venderse como "scraper de Marketplace" o automatizar cuentas con login.

### 2.2 Leyes de acceso no autorizado (CFAA en EE. UU., art. 153/153 bis en Argentina, etc.)

La jurisprudencia estadounidense se movió hacia el lado de los scrapers de datos públicos: `hiQ Labs v. LinkedIn` (9.º Circuito) y `Meta v. Bright Data` (2024) sostuvieron que acceder a páginas públicas sin credenciales no viola el CFAA, y `Van Buren v. United States` (2021) limitó el CFAA a "barreras técnicas". Pero la ley de acceso informático de otros países es distinta y las demandas por contrato siguen siendo posibles. Si un sitio te bloquea explícitamente (403, CAPTCHA, muro de login) y aun así insistes, pasas de zona gris a zona roja. Este proyecto se detiene en el primer bloqueo.

### 2.3 Derechos de autor y derechos de base de datos

- **Fotos y descripciones**: son obra protegida. No las revendas ni las muestres en un panel público; este proyecto solo guarda la URL de la imagen como referencia y no la usa para monetizar.
- **Datos factuales** (precio, modelo, fecha): en EE. UU. no son copyrightables; en la UE y el Reino Unido pueden existir derechos *sui generis* sobre bases de datos si la extracción es sustancial. Extraer un puñado de anuncios por búsqueda y mostrar estadísticas derivadas (mediana, alertas) es menos riesgoso que copiar la base entera.
- **Reventa de datos crudos**: es la zona más oscura. No revendas listados completos ni feeds; vende la **señal derivada** (alerta, mediana, margen) y mantén el enlace a la fuente.

### 2.4 Protección de datos personales (GDPR, LFPDPPP en México, Ley 25.326 en Argentina)

- Los datos del vendedor (nombre, reseñas, ciudad) pueden ser datos personales. Este proyecto guarda nombre público de vendedor y una nota de reputación, sin perfiles, contacto ni historial de comportamiento de personas.
- Si operas en la UE: identifica una base legal (interés legítimo en información comercial), minimiza datos, permite rectificación y aplica retención limitada. No enriquezcas perfiles personales ni los vendas.
- Si operas en México: la LFPDPPP exige aviso de privacidad cuando tratas datos personales; los datos de personas morales no son datos personales, pero los de vendedores individuales sí.
- Regla práctica: si el dato no es necesario para calcular la mediana o validar la reputación, no lo guardes.

### 2.5 Bloqueos técnicos y anti-bot

- 403/429, redirecciones a verificación de cuenta, HTML vacío o IPs de datacenter bloqueadas son señales de "no automatices más por aquí".
- Este MVP rota user-agent y limita la tasa, pero **no** evade CAPTCHAs, no usa proxies para saltar bloqueos y no inicia sesión. Si una fuente bloquea, se reporta en el resumen del escaneo.
- Cumplir `robots.txt` no es obligatorio legalmente en todos los países, pero es una señal de buena fe. Actívalo con `RESPECT_ROBOTS=true` si quieres una postura más conservadora (a costa de perder algunas fuentes).

### 2.6 Matriz de riesgo por fuente

| Fuente | Vía de acceso | Riesgo legal / ToS | Uso recomendado |
| --- | --- | --- | --- |
| eBay | HTML de búsqueda; **Browse API oficial** | Medio por HTML; bajo por API | Producción con Browse API; HTML solo como respaldo y baja tasa |
| MercadoLibre | HTML de listados; **API oficial** | Medio por HTML; bajo por API | Producción con API; respetar límites y atribución |
| Wallapop | JSON interno del buscador web; HTML embebido | Medio-alto: endpoint interno no documentado | Uso personal/validación; para producto comercial, pedir permiso o usar API pública si existe |
| Facebook Marketplace | HTML público (exige login) | **Alto**: Meta prohíbe scraping y litiga | Desactivado por defecto; no habilitar en producto comercial |
| Demo local | Datos sintéticos | Ninguno | Pruebas, desarrollo, demos a clientes |

---

## 3. Cómo reducir el riesgo (checklist de cumplimiento)

- [ ] Usa APIs oficiales como vía principal en producción (eBay Browse API, MercadoLibre API); deja el HTML como respaldo.
- [ ] Mantén `DOMAIN_RATE_LIMIT_MS >= 2000` y caché de 10 minutos; no bajes la tasa para "sacar más".
- [ ] No evadas login, CAPTCHA, verificación de cuenta ni bloqueos de IP.
- [ ] No revendas datos crudos ni bases de listados; vende alertas, medianas o herramientas.
- [ ] No guardes ni publiques descripciones largas, fotos ni perfiles de vendedores.
- [ ] Incluye enlaces a la fuente y atribución visible ("Datos públicos de MercadoLibre/eBay/Wallapop").
- [ ] Publica un aviso de privacidad y un canal de contacto para bajas/rectificación.
- [ ] Ten a mano un proceso de respuesta a cese: apagar la fuente en `SCRAPER_SOURCES` y borrar sus datos.
- [ ] Consulta a un abogado antes de cobrar si tu mercado principal es la UE o si incluyes Facebook.

---

## 4. Plan de monetización

El activo no es el scraper: es la **señal** (detectar gangas antes que nadie) y la **confianza** (historial de acierto medido con P&L). El MVP ya registra P&L para demostrar acierto real desde el día 1.

### 4.1 Suscripción mensual (5-15 USD/mes) — núcleo del negocio

- **Gratis**: 1-2 alertas de ganga al día con retraso de 24 h, acceso a la tabla de un solo marketplace.
- **Pro (9 USD/mes)**: alertas instantáneas de Telegram, todos los marketplaces, filtros, histórico, P&L y prioridad de búsquedas personalizadas.
- **Negocio (15 USD/mes)**: hasta 5 modelos/búsquedas propias, alertas a canal privado, exportación CSV (cuando se añada) y margen con tu comisión de reventa.

Cobro sin dependencias de pago en el MVP: link de pago externo (Lemon Squeezy, Gumroad, Mercado Pago) o transferencia manual con alta manual; el panel Basic Auth se comparte solo a suscriptores. Con 30 suscriptores a 9 USD son 270 USD/mes; con 100, 900 USD/mes.

### 4.2 Canal premium de Telegram

Canal gratuito con 2-3 gangas destacadas al día como escaparate; canal privado de pago (por invitación) con alertas en tiempo real, categorías específicas (iPhone, GPUs, consolas, laptops) y resumen diario. El pago se gestiona fuera (link en el canal o bot con invitación manual). Es el canal más rápido de lanzar porque no requiere otro producto.

### 4.3 Afiliados

- **eBay Partner Network**: comisión por compras que nazcan de enlaces de afiliado; se puede envolver el enlace directo de la alerta con tu campaign id.
- **MercadoLibre Afiliados**: programa de afiliados en México y otros países.
- **Amazon Afiliados**: para productos nuevos comparados en la alerta.
- No cambies el enlace de la ganga por uno de afiliado sin avisar; declara la relación comercial.

### 4.4 Venta de la herramienta (licencia / white-label)

- Venta única de 99-299 USD como proyecto Next.js + Supabase listo para desplegar, con documentación (`README.md` + `GRAY.md`) y soporte de instalación.
- Versión gestionada para un nicho (por ejemplo, "gangas de GPUs en México"): 49 USD de instalación + 19 USD/mes de hosting y mantenimiento.
- Freelance/agencias: licencia para que un revendedor profesional use el panel internamente.

### 4.5 Otros ingresos derivados

- Informe semanal de precios de segunda mano por modelo (contenido para newsletter o consultoría).
- Afiliación de financiación/seguros de envío si se integra checkout.
- Datos agregados anonimizados (índice de precios por modelo) vendidos como API B2B, sin incluir anuncios ni vendedores individuales.

### 4.6 Unidad económica inicial (referencia)

| Concepto | Coste mensual |
| --- | --- |
| Supabase Free (0-500 MB) | 0 USD |
| Vercel Hobby | 0 USD |
| Telegram Bot API | 0 USD |
| Dominio (opcional) | ~1-2 USD/mes |
| **Total MVP** | **0-2 USD/mes** |

Con 1 suscriptor a 9 USD/mes ya se cubre el coste técnico. El cuello de botella no es la infraestructura: es la calidad de las alertas y la distribución.

---

## 5. Plan de 7 días con acciones diarias de distribución

Objetivo de la semana: **primeros 3-5 usuarios pagando** (27-45 USD) y primeras 10 alertas verificadas con P&L real. Di 1 hora al día de distribución, no más.

| Día | Acción de distribución | Dónde | Qué decir (mensaje corto) |
| --- | --- | --- | --- |
| 1 | Publicar el proyecto y abrir lista de espera del canal gratuito | X/Twitter, LinkedIn, grupo de Freebuff/Telegram | "Estoy montando un radar que avisa cuando un iPhone/MacBook/GPU está 35%+ por debajo de su mediana de 30 días. Busco 20 personas para probarlo gratis. Respondo con el enlace." |
| 2 | Publicar 3 gangas reales verificadas (o demostración clara si aún no hay fuente) | Canal de Telegram, X, grupo de compraventa | "Detectado: iPhone 13 128GB a $X en MercadoLibre, mediana 30 días $Y, margen estimado $Z. Enlace directo. Mañana verifico si se vendió." |
| 3 | Entrar a 5 comunidades de revendedores y ofrecer 10 pruebas gratis a cambio de feedback | Reddit (r/flipping, r/hardwareswap, r/mercadolibre), grupos de Facebook de compraventa, Discord de tecnología | "Hice un panel que compara cada anuncio contra la mediana de 30 días y te dice el margen después de comisión. Regalo 10 accesos a cambio de que me digas si las alertas sirven. ¿A quién le interesa?" |
| 4 | Publicar el primer caso de éxito o aprendizaje | X, LinkedIn, canal | "3 alertas enviadas, 1 comprada a $X, vendida a $Y → P&L $Z en 48 h. Esto es lo que la herramienta mide. El botón de comprado registra el acierto real." |
| 5 | Abrir la suscripción Pro a los usuarios de la lista gratis | Telegram, email/DM a los 20 de la lista | "Los que estáis probando gratis: mañana paso a Pro (9 USD/mes) con alertas instantáneas y todos los marketplaces. Los 10 primeros mantenéis precio de fundador (6 USD/mes). Responded 'QUIERO'." |
| 6 | Buscar alianzas con 3 creadores pequeños de compraventa/tecnología | DM en X/TikTok/Instagram (cuentas de 1k-20k) | "Te doy acceso Pro gratis y un enlace de afiliado por cada suscriptor que traigas. Tú publicas tus gangas, yo pongo la herramienta." |
| 7 | Cerrar la semana: publicar resultados, pedir pago y abrir lista para la siguiente | Telegram, X, LinkedIn, canal | "Primera semana: X alertas, Y usuarios, Z ventas registradas. Quedan N plazas a 9 USD/mes. Si quieres que tu modelo favorito esté en el radar, responde con el modelo." |

Reglas de distribución:

- **Nunca prometas ganancias garantizadas.** Habla de margen estimado y muestra el P&L real aunque sea negativo.
- Publica alertas con enlace a la fuente; si te preguntan por la legalidad, comparte el enfoque de bajo impacto y APIs oficiales.
- Un solo canal primero (Telegram gratuito) y luego replica en X/Reddit.
- Recoge emails/usuarios de la lista en una hoja o en Supabase `app_meta`; no hace falta CRM.

---

## 6. Los 3 pivotes del mismo motor a otros nichos

El motor común es: **recolectar oferta pública → normalizar → comparar contra mediana histórica → alertar → cerrar el ciclo con P&L**. Se puede reutilizar casi todo el código cambiando adaptadores, catálogo de modelos y umbral.

1. **Gangas inmobiliarias / alquileres**: cambiar anuncios de segunda mano por portales inmobiliarios con listados públicos; normalizar m², colonia, recámaras y comparar contra mediana de la zona; alertar a compradores o inquilinos cuando un alquiler esté 25%+ por debajo del mercado. Monetización: suscripción 19-49 USD/mes o comisión de referidos con inmobiliarias.
2. **Radar de licitaciones y concursos públicos**: adaptadores para portales de compras estatales o concursos de software (make.fun, hackathons); normalizar premio, esfuerzo, fecha límite y comparar contra el pago por hora histórico; alertas de "oportunidades infravaloradas". Monetización: suscripción para freelancers/agencias y venta de la base de concursos.
3. **Repuestos y autos usados**: normalizar modelo, año, kilometraje y versión de anuncios de autos o motos; mediana por modelo/ciudad; alertar a revendedores/flotillas sobre autos 20%+ por debajo de mercado. Monetización: suscripción Pro, comisión de compra para talleres/agencias y API B2B de valuación.

Cada pivote comparte `normalize`, `scoring`, `http`, `rateLimit`, `telegram`, `pipeline`, `store`, panel y P&L; solo cambian los adaptadores de fuente y la regla de "modelo" (por ejemplo, `m² + colonia` o `marca + modelo + año`).
