export function promptPin({ mode = 'verify', expectedPin = '' }) {
  return new Promise((resolve) => {
    const modal = document.getElementById('pin-modal');
    const titleEl = document.getElementById('pin-title');
    const subEl = document.getElementById('pin-subtitle');
    const dots = Array.from(document.querySelectorAll('#pin-dots span'));
    const errorEl = document.getElementById('pin-error');
    const keys = Array.from(document.querySelectorAll('#pin-modal .pin-key'));

    let buffer = '';

    titleEl.textContent = mode === 'setup' ? 'Imposta Nuovo PIN' : 'Inserisci PIN';
    subEl.textContent =
      mode === 'setup'
        ? 'Scegli un PIN numerico a 4 cifre per proteggere le Impostazioni'
        : 'Inserisci il PIN a 4 cifre per accedere';
    errorEl.hidden = true;
    updateDots();
    modal.hidden = false;

    function updateDots() {
      dots.forEach((d, idx) => d.classList.toggle('filled', idx < buffer.length));
    }

    function cleanup(result) {
      keys.forEach((k) => k.removeEventListener('click', onKey));
      modal.hidden = true;
      resolve(result);
    }

    function onKey(e) {
      const val = e.currentTarget.dataset.key;
      errorEl.hidden = true;

      if (val === 'cancel') {
        cleanup(null);
        return;
      }
      if (val === 'back') {
        buffer = buffer.slice(0, -1);
        updateDots();
        return;
      }

      if (buffer.length < 4 && /^\d$/.test(val)) {
        buffer += val;
        updateDots();

        if (buffer.length === 4) {
          if (mode === 'setup') {
            setTimeout(() => cleanup(buffer), 120);
          } else if (buffer === expectedPin) {
            setTimeout(() => cleanup(true), 120);
          } else {
            errorEl.hidden = false;
            buffer = '';
            setTimeout(updateDots, 150);
          }
        }
      }
    }

    keys.forEach((k) => k.addEventListener('click', onKey));
  });
}
