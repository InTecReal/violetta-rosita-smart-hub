import { saveSettings } from './storage.js';

const VALID_THEMES = ['violetta', 'blu', 'notte'];

export function applyTheme(themeName, settings = null) {
  const theme = VALID_THEMES.includes(themeName) ? themeName : 'violetta';
  document.body.setAttribute('data-theme', theme);

  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.themeTarget === theme);
  });

  // Notte Soft automatically dims software brightness if at 100%
  if (settings) {
    settings.theme = theme;
    if (theme === 'notte' && settings.brightness > 65) {
      applyBrightness(45, settings);
    } else if (theme !== 'notte' && settings.brightness < 55) {
      applyBrightness(100, settings);
    }
    saveSettings(settings);
  }
}

export function applyBrightness(percent, settings = null) {
  const clamped = Math.max(20, Math.min(100, Number(percent) || 100));
  const overlay = document.getElementById('brightness-overlay');
  if (overlay) {
    // 100% brightness -> 0 opacity; 20% brightness -> 0.80 dark overlay
    const opacity = (100 - clamped) / 100;
    overlay.style.opacity = opacity.toFixed(2);
  }
  if (settings) {
    settings.brightness = clamped;
    saveSettings(settings);
  }
  return clamped;
}

export function setOrbState(state) {
  const orb = document.getElementById('orb-trigger');
  if (orb) {
    orb.classList.remove('state-idle', 'state-listening', 'state-thinking', 'state-speaking');
    orb.classList.add(`state-${state}`);
  }
  const bar = document.getElementById('alexa-light-bar');
  if (bar) {
    bar.classList.remove('state-idle', 'state-listening', 'state-thinking', 'state-speaking');
    bar.classList.add(`state-${state}`);
  }
}
