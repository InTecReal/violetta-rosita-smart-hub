import { WAKE_WORDS } from './config.js';

export class WakeWordListener {
  constructor({ onWake, onCommand, onStatusChange, onInterim }) {
    this.onWake = onWake;
    this.onCommand = onCommand;
    this.onStatusChange = onStatusChange;
    this.onInterim = onInterim;

    this.recognition = null;
    this.enabled = false;
    this.pausedForTTS = false;
    this.forceActive = false;
    this.followUpUntil = 0;
    this.restartTimer = null;
  }

  isSupported() {
    return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  }

  start() {
    if (!this.isSupported()) {
      this.onStatusChange?.('Non supportato', false);
      return false;
    }
    this.enabled = true;
    this.pausedForTTS = false;
    this._launch();
    return true;
  }

  stop() {
    this.enabled = false;
    clearTimeout(this.restartTimer);
    try {
      this.recognition?.abort();
    } catch {
      // Ignore
    }
    this.onStatusChange?.('In pausa', false);
  }

  pauseForTTS() {
    this.pausedForTTS = true;
    clearTimeout(this.restartTimer);
    try {
      this.recognition?.abort();
    } catch {
      // Ignore
    }
    this.onStatusChange?.('Parlando...', false);
  }

  resumeAfterTTS() {
    this.pausedForTTS = false;
    if (this.enabled) {
      this._scheduleRestart(350);
    }
  }

  triggerManualListen() {
    this.forceActive = true;
    this.followUpUntil = Date.now() + 10000;
    this.onWake?.();
    if (!this.enabled) {
      this.start();
    } else if (!this.pausedForTTS) {
      try {
        this.recognition?.abort();
      } catch {
        // Ignore
      }
      this._scheduleRestart(150);
    }
  }

  enableFollowUpWindow(ms = 9000) {
    this.followUpUntil = Date.now() + ms;
  }

  _launch() {
    if (!this.enabled || this.pausedForTTS) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) return;

    const rec = new SpeechRec();
    rec.lang = 'it-IT';
    rec.interimResults = true;
    rec.continuous = false; // Most reliable mode on iOS 15.8.8 Safari
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      this.onStatusChange?.('In ascolto', true);
    };

    rec.onresult = (event) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const txt = res[0]?.transcript || '';
        if (res.isFinal) {
          finalTranscript += txt + ' ';
        } else {
          interimTranscript += txt + ' ';
        }
      }

      const combined = (finalTranscript || interimTranscript).trim();
      const lower = combined.toLowerCase();
      const matchedWake = WAKE_WORDS.find((w) => lower.includes(w));
      const inFollowUp = this.forceActive || Date.now() < this.followUpUntil;

      if (matchedWake || inFollowUp) {
        this.onWake?.();
        this.onInterim?.(combined);
      }

      if (finalTranscript.trim()) {
        const cleanFinal = finalTranscript.trim();
        const wakeRegex = new RegExp(`\\b(${WAKE_WORDS.join('|')})\\b[,:.!?\\s]*`, 'gi');
        const hasWake = WAKE_WORDS.some((w) => cleanFinal.toLowerCase().includes(w));

        if (hasWake || inFollowUp) {
          this.forceActive = false;
          this.followUpUntil = 0;
          const command = cleanFinal.replace(wakeRegex, '').trim();
          this.onCommand?.(command, cleanFinal);
        }
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        this.enabled = false;
        this.onStatusChange?.('Microfono negato', false);
        return;
      }
      if (this.enabled && !this.pausedForTTS) {
        this._scheduleRestart(600);
      }
    };

    rec.onend = () => {
      if (this.enabled && !this.pausedForTTS) {
        this._scheduleRestart(280);
      }
    };

    this.recognition = rec;
    try {
      rec.start();
    } catch {
      this._scheduleRestart(700);
    }
  }

  _scheduleRestart(delayMs) {
    clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      if (this.enabled && !this.pausedForTTS) {
        this._launch();
      }
    }, delayMs);
  }
}
