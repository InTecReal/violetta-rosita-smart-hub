let cachedVoices = [];
let safetyTimer = null;
let keepAliveTimer = null;
let activeSpeakToken = 0;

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

function splitIntoChunks(text) {
  // Split into short natural phrases so iOS 15 WebKit TTS never stalls mid-sentence
  const rawParts = text.match(/[^.!?;:]+[.!?;:]*/g) || [text];
  const chunks = [];
  for (const part of rawParts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed.length <= 130) {
      chunks.push(trimmed);
    } else {
      // Split long clauses on commas
      const subParts = trimmed.split(/,\s*/);
      let buf = '';
      for (const sp of subParts) {
        if ((buf + ', ' + sp).length > 130 && buf) {
          chunks.push(buf.trim());
          buf = sp;
        } else {
          buf = buf ? `${buf}, ${sp}` : sp;
        }
      }
      if (buf.trim()) chunks.push(buf.trim());
    }
  }
  return chunks.length ? chunks : [text];
}

export function speak(text, settings, callbacks = {}) {
  const { onStart, onEnd } = callbacks;
  const cleanText = sanitizeForSpeech(text);

  if (!cleanText || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }

  activeSpeakToken++;
  const myToken = activeSpeakToken;

  clearTimeout(safetyTimer);
  clearInterval(keepAliveTimer);
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }

  const voices = getItalianVoices();
  let chosenVoice = null;
  if (settings?.voiceURI) {
    chosenVoice = voices.find((v) => v.voiceURI === settings.voiceURI) || null;
  }
  if (!chosenVoice && voices.length > 0) {
    chosenVoice = voices[0];
  }

  const chunks = splitIntoChunks(cleanText);
  let idx = 0;
  let finished = false;

  const finishAll = () => {
    if (finished || myToken !== activeSpeakToken) return;
    finished = true;
    clearTimeout(safetyTimer);
    clearInterval(keepAliveTimer);
    onEnd?.();
  };

  onStart?.();

  // iOS WebKit keep-alive prevents speechSynthesis from silently pausing
  keepAliveTimer = setInterval(() => {
    if (myToken !== activeSpeakToken || finished) {
      clearInterval(keepAliveTimer);
      return;
    }
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
    } catch {
      // Ignore
    }
  }, 2500);

  // Global safety timeout
  const totalFallbackMs = Math.max(5000, cleanText.length * 105);
  safetyTimer = setTimeout(finishAll, totalFallbackMs);

  const speakNext = () => {
    if (myToken !== activeSpeakToken || finished) return;
    if (idx >= chunks.length) {
      finishAll();
      return;
    }

    const utt = new SpeechSynthesisUtterance(chunks[idx]);
    utt.lang = 'it-IT';
    utt.volume = Math.max(0, Math.min(1, (settings?.volume ?? 100) / 100));
    utt.rate = 1.03;
    utt.pitch = 1.02;
    if (chosenVoice) utt.voice = chosenVoice;

    let chunkDone = false;
    const onChunkFinish = () => {
      if (chunkDone || myToken !== activeSpeakToken) return;
      chunkDone = true;
      idx++;
      speakNext();
    };

    utt.onend = onChunkFinish;
    utt.onerror = onChunkFinish;

    window.speechSynthesis.speak(utt);
  };

  // Small 40ms delay after cancel() avoids iOS 15 dropping the first utterance
  setTimeout(speakNext, 40);
}
