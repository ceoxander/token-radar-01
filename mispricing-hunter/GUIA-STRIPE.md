# Guía rápida para cobrar con Stripe (sin programar)

Solo hay que hacer esto una vez. Después la web cobra y activa los planes sola.

## 1. Crear la cuenta

1. Entra en https://dashboard.stripe.com/register
2. Regístrate con tu email y confirma el correo.
3. Cuando pregunte por el negocio, elige "Sitio web / software" y escribe el nombre Misprice Hunter.
4. Para cobrar de verdad, Stripe pedirá tus datos bancarios y de identidad. Puedes empezar en modo de prueba sin terminar ese paso.

## 2. Crear los dos productos y sus enlaces de pago

1. En el menú de Stripe ve a **Productos** → **Añadir producto**.
2. Crea **Pro**:
   - Precio: 9 USD, **recurrente** (cada mes).
   - Guarda el producto.
   - Pulsa **Crear enlace de pago** y copia la URL que empieza por `https://buy.stripe.com/...`.
3. Repite lo mismo para **Negocio**:
   - Precio: 15 USD, **recurrente** (cada mes).
   - Copia también su enlace de pago.

## 3. Crear el aviso automático (webhook)

1. Ve a **Desarrolladores → Webhooks** → **Añadir endpoint**.
2. URL del endpoint: `https://mispricing-hunter.vercel.app/api/webhooks/stripe`
3. Eventos que debe escuchar:
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
4. Guarda y copia el **signing secret** (empieza por `whsec_...`).

## 4. Pasarme los tres datos

Pásame por el chat, o cárgalos tú en Vercel si prefieres:

- Enlace de pago de **Pro** → variable `STRIPE_PAYMENT_LINK_PRO`
- Enlace de pago de **Negocio** → variable `STRIPE_PAYMENT_LINK_BUSINESS`
- Signing secret → variable `STRIPE_WEBHOOK_SECRET`

Yo los cargo en Vercel, publico la web y pruebo una compra de prueba.

## Nota

Los enlaces de pago (`buy.stripe.com`) y el secreto (`whsec_...`) no son como una contraseña de banco, pero el secreto no se comparte en público ni se guarda en el repositorio. Si prefieres no pasarlo por el chat, lo cargas tú directamente en Vercel y yo solo verifico que la web funciona.
