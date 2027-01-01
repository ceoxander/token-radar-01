// Cada botón "Elegir plan" abre el formulario con ese plan ya seleccionado.
document.querySelectorAll('[data-plan]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const plan = document.getElementById('contact-form').elements.plan;
    if (plan) plan.value = btn.dataset.plan;
  });
});

document.getElementById('contact-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const msg = document.getElementById('form-msg');
  const btn = form.querySelector('button[type="submit"]');

  const data = Object.fromEntries(new FormData(form));
  btn.textContent = 'Enviando…';
  btn.disabled = true;

  try {
    // TODO: conectar a un endpoint real (Formspree, emailjs o tu API).
    // Por ahora simula el envío y guarda el lead en localStorage para demo.
    const leads = JSON.parse(localStorage.getItem('xma_leads') || '[]');
    leads.push({ ...data, createdAt: new Date().toISOString() });
    localStorage.setItem('xma_leads', JSON.stringify(leads));

    msg.textContent = '¡Solicitud enviada! Te contactamos en menos de 24h para empezar a cobrar.';
    msg.style.color = '#7c5cff';
    form.reset();
  } catch (err) {
    msg.textContent = 'No se pudo enviar. Intenta de nuevo.';
    msg.style.color = '#ef4444';
  } finally {
    btn.textContent = 'Enviar solicitud';
    btn.disabled = false;
  }
});
