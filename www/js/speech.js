import { WAKE_WORDS } from './config.js';

const GROQ_WHISPER_URL = 'https://api.groq.com/openai/v1/audio/transcriptions';
const GROQ_WHISPER_MODEL = 'whisper-large-v3-turbo';

export class WakeWordListener {
  constructor({ onWake, onCommand, onStatusChange, onInterim, getApiKey }) {
    this.onWake = onWake;
    this.onCommand = onCommand;
    this.onStatusChange = onStatusChange;
    this.onInterim = onInterim;
    this.getApiKey = getApiKey;

    this.recognition = null;
    this.enabled = false;
    this.pausedForTTS = false;
    this.forceActive = false;
    this.followUpUntil = 0;
    this.restartTimer = null;

    // Whisper VAD fallback state (for iOS 15.8.8 PWA & Capacitor WKWebView)
    this.useWhisperFallback = false;
    this.micStream = null;
    this.audioCtx = null;
    this.analyser = null;
    this.vadTimer = null;
    this.recorder = null;
    this.chunks = [];
    this.isRecording = false;
    this.speechStartAt = 0;
    this.lastVoiceAt = 0;
    this.voicedFrames = 0;
    this.isTranscribing = false;
  }

  isSupported() {
    return Boolean(
      window.SpeechRecognition ||
      window.webkitSpeechRecognition ||
      navigator.mediaDevices?.getUserMedia
    );
  }

  start() {
    if (!this.isSupported()) {
      this.onStatusChange?.('Non supportato', false);
      return false;
    }
    this.enabled = true;
    this.pausedForTTS = false;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec || this.useWhisperFallback) {
      this._startWhisperVAD();
    } else {
      this._launchWebSpeech();
    }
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
    this._stopWhisperVAD();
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
    if (this.isRecording && this.recorder?.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore
      }
    }
    this.onStatusChange?.('Parlando...', false);
  }

  resumeAfterTTS() {
    this.pausedForTTS = false;
    if (!this.enabled) return;
    if (this.useWhisperFallback) {
      this.onStatusChange?.('In ascolto (AI)', true);
    } else {
      this._scheduleRestart(350);
    }
  }

  triggerManualListen() {
    this.forceActive = false;
    this.followUpUntil = Date.now() + 10000;
    this.onWake?.();

    if (this.useWhisperFallback) {
      if (!this.micStream) {
        this._startWhisperVAD();
      } else if (!this.isRecording && !this.pausedForTTS) {
        this._beginClipRecording();
      }
      return;
    }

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

  _launchWebSpeech() {
    if (!this.enabled || this.pausedForTTS) return;
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      this._startWhisperVAD();
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'it-IT';
    rec.interimResults = true;
    rec.continuous = false;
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
        this._processTranscript(finalTranscript.trim());
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        console.warn('webkitSpeechRecognition bloccato, attivo Whisper VAD fallback...');
        this.useWhisperFallback = true;
        this._startWhisperVAD();
        return;
      }
      if (this.enabled && !this.pausedForTTS && !this.useWhisperFallback) {
        this._scheduleRestart(600);
      }
    };

    rec.onend = () => {
      if (this.enabled && !this.pausedForTTS && !this.useWhisperFallback) {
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

  _processTranscript(cleanFinal) {
    const wakeRegex = new RegExp(`\\b(${WAKE_WORDS.join('|')})\\b[,:.!?\\s]*`, 'gi');
    const hasWake = WAKE_WORDS.some((w) => cleanFinal.toLowerCase().includes(w));
    const inFollowUp = this.forceActive || Date.now() < this.followUpUntil;

    if (hasWake || inFollowUp) {
      this.forceActive = false;
      this.followUpUntil = 0;
      const command = cleanFinal.replace(wakeRegex, '').trim();
      this.onCommand?.(command, cleanFinal);
    }
  }

  async _startWhisperVAD() {
    this.useWhisperFallback = true;
    if (this.micStream) {
      this.onStatusChange?.('In ascolto (AI)', true);
      return;
    }

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioCtx();
      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      const source = this.audioCtx.createMediaStreamSource(this.micStream);
      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 512;
      source.connect(this.analyser);

      const data = new Uint8Array(this.analyser.fftSize);
      this.onStatusChange?.('In ascolto (AI)', true);

      clearInterval(this.vadTimer);
      this.vadTimer = setInterval(() => {
        if (!this.enabled || this.pausedForTTS || this.isTranscribing) return;
        this.analyser.getByteTimeDomainData(data);

        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sumSq += v * v;
        }
        const rms = Math.sqrt(sumSq / data.length);
        const now = Date.now();

        // Lower threshold (0.016) catches the first syllable of "Violetta"
        if (rms > 0.016) {
          this.lastVoiceAt = now;
          this.voicedFrames++;
          if (!this.isRecording) {
            this._beginClipRecording();
          }
        } else if (this.isRecording) {
          const silenceMs = now - this.lastVoiceAt;
          const durationMs = now - this.speechStartAt;
          if (silenceMs > 1050 || durationMs > 9500) {
            this._finishClipRecording();
          }
        }
      }, 80);
    } catch (err) {
      console.warn('getUserMedia audio negato:', err);
      this.enabled = false;
      this.onStatusChange?.('Microfono negato', false);
    }
  }

  _beginClipRecording() {
    if (!this.micStream || typeof MediaRecorder === 'undefined') return;
    const mimeType = MediaRecorder.isTypeSupported('audio/mp4')
      ? 'audio/mp4'
      : MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : '';

    this.chunks = [];
    this.isRecording = true;
    this.speechStartAt = Date.now();
    this.lastVoiceAt = Date.now();
    this.voicedFrames = 1;

    try {
      this.recorder = mimeType
        ? new MediaRecorder(this.micStream, { mimeType })
        : new MediaRecorder(this.micStream);
    } catch {
      this.isRecording = false;
      return;
    }

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };

    this.recorder.onstop = async () => {
      this.isRecording = false;
      const elapsed = Date.now() - this.speechStartAt;
      const frames = this.voicedFrames;
      this.voicedFrames = 0;

      // Ignore short percussive noises like table taps (< 500ms or < 4 voiced frames)
      if (elapsed < 500 || frames < 4 || this.chunks.length === 0 || this.pausedForTTS) {
        return;
      }

      const finalType = this.recorder?.mimeType || 'audio/mp4';
      const blob = new Blob(this.chunks, { type: finalType });
      if (blob.size < 3500) return;

      await this._transcribeWithGroqWhisper(blob, finalType);
    };

    this.recorder.start();
  }

  _finishClipRecording() {
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        this.isRecording = false;
      }
    }
  }

  async _transcribeWithGroqWhisper(blob, mimeType) {
    const apiKey = this.getApiKey?.();
    if (!apiKey) return;

    this.isTranscribing = true;
    try {
      const ext = mimeType.includes('mp4') ? 'm4a' : 'webm';
      const formData = new FormData();
      formData.append('file', blob, `audio.${ext}`);
      formData.append('model', GROQ_WHISPER_MODEL);
      formData.append('language', 'it');
      formData.append('response_format', 'verbose_json');
      formData.append('prompt', 'Violetta, Rosita, ciao Violetta, ciao Rosita, che tempo fa, che ore sono, cosa vedi, apri Netflix.');

      const res = await fetch(GROQ_WHISPER_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: formData
      });
      if (!res.ok) return;

      const data = await res.json();
      const segs = data.segments || [];
      // Filter out Whisper hallucinations on non-speech / table taps
      if (segs.length > 0) {
        const avgNoSpeech = segs.reduce((acc, s) => acc + (s.no_speech_prob ?? 0), 0) / segs.length;
        const avgLogProb = segs.reduce((acc, s) => acc + (s.avg_logprob ?? 0), 0) / segs.length;
        if (avgNoSpeech > 0.6 || avgLogProb < -1.1) {
          return;
        }
      }

      const text = (data.text || '').trim();
      if (text) {
        this._processTranscript(text);
      }
    } catch (err) {
      console.warn('Whisper transcription error:', err);
    } finally {
      this.isTranscribing = false;
    }
  }

  _stopWhisperVAD() {
    clearInterval(this.vadTimer);
    if (this.recorder && this.recorder.state === 'recording') {
      try {
        this.recorder.stop();
      } catch {
        // Ignore
      }
    }
    this.micStream?.getTracks().forEach((t) => t.stop());
    this.micStream = null;
    try {
      this.audioCtx?.close();
    } catch {
      // Ignore
    }
    this.audioCtx = null;
  }

  _scheduleRestart(delayMs) {
    clearTimeout(this.restartTimer);
    this.restartTimer = setTimeout(() => {
      if (this.enabled && !this.pausedForTTS && !this.useWhisperFallback) {
        this._launchWebSpeech();
      }
    }, delayMs);
  }
}
