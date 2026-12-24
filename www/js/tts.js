let cachedVoices = [];
let safetyTimer = null;

export function initTTS(onVoicesUpdated) {
  if (!('speechSynthesis' in window)) return;

  const refresh = () => {
    cachedVoices = window.speechSynthesis.getVoices() || [];
    if (typeof onVoicesUpdated === 'function') {
      onVoicesUpdated(getItalianVoices());
    }
  };

  refresh();
  if (typeof window.speechSynthesis.onvoiceschanged !== 'undefined') {
    window.speechSynthesis.onvoiceschanged = refresh;
  }
}

export function getItalianVoices() {
  const voices = cachedVoices.length ? cachedVoices : (window.speechSynthesis?.getVoices() || []);
  const italian = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith('it'));
  // Prioritize Enhanced / Siri / Premium voices
  return italian.sort((a, b) => {
    const score = (v) => {
      const n = v.name.toLowerCase();
      if (n.includes('siri') || n.includes('enhanced') || n.includes('migliorata') || n.includes('premium')) return 0;
      if (v.localService) return 1;
      return 2;
    };
    return score(a) - score(b);
  });
}

export function sanitizeForSpeech(text) {
  return String(text || '')
    .replace(/[*_`~#>\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function speak(text, settings, callbacks = {}) {
  const { onStart, onEnd } = callbacks;
  const cleanText = sanitizeForSpeech(text);

  if (!cleanText || !('speechSynthesis' in window)) {
    if (typeof onEnd === 'function') onEnd();
    return;
  }

  clearTimeout(safetyTimer);
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = 'it-IT';
  utterance.volume = Math.max(0, Math.min(1, (settings?.volume ?? 100) / 100));
  utterance.rate = 1.0;
  utterance.pitch = 1.03;

  const voices = getItalianVoices();
  if (settings?.voiceURI) {
    const selected = voices.find((v) => v.voiceURI === settings.voiceURI);
    if (selected) utterance.voice = selected;
  } else if (voices.length > 0) {
    utterance.voice = voices[0];
  }

  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(safetyTimer);
    if (typeof onEnd === 'function') onEnd();
  };

  utterance.onstart = () => {
    if (typeof onStart === 'function') onStart();
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  if (typeof onStart === 'function') onStart();

  // Safety fallback in case iOS WebKit drops onend
  const fallbackMs = Math.max(4500, cleanText.length * 100);
  safetyTimer = setTimeout(finish, fallbackMs);

  window.speechSynthesis.speak(utterance);
}
