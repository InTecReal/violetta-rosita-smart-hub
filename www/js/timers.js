let activeTimerInterval = null;
let timerEndTimestamp = 0;
let audioCtx = null;

export function unlockAudioContext() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!audioCtx && AudioCtx) {
      audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  } catch {
    // Ignore if unavailable
  }
}

export function startVoiceTimer(seconds, onAlarm) {
  stopVoiceTimer();
  const totalSec = Math.max(1, Math.round(Number(seconds) || 60));
  timerEndTimestamp = Date.now() + totalSec * 1000;

  const badge = document.getElementById('timer-badge');
  const textEl = document.getElementById('timer-text');
  if (badge) badge.hidden = false;

  const tick = () => {
    const remainingMs = timerEndTimestamp - Date.now();
    if (remainingMs <= 0) {
      stopVoiceTimer();
      playAlarmChime();
      if (typeof onAlarm === 'function') onAlarm();
      return;
    }
    const remSec = Math.ceil(remainingMs / 1000);
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    if (textEl) textEl.textContent = `${mm}:${ss}`;
  };

  tick();
  activeTimerInterval = setInterval(tick, 500);
  return totalSec;
}

export function stopVoiceTimer() {
  if (activeTimerInterval) {
    clearInterval(activeTimerInterval);
    activeTimerInterval = null;
  }
  const badge = document.getElementById('timer-badge');
  if (badge) badge.hidden = true;
}

export function playAlarmChime() {
  unlockAudioContext();
  if (!audioCtx) return;

  const notes = [880, 1174.66, 1318.51, 880, 1174.66, 1318.51];
  notes.forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;

    const start = audioCtx.currentTime + idx * 0.24;
    gain.gain.setValueAtTime(0.001, start);
    gain.gain.exponentialRampToValueAtTime(0.35, start + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.001, start + 0.22);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(start);
    osc.stop(start + 0.23);
  });
}
