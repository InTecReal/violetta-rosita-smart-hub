import { APP_URL_SCHEMES } from './config.js';
import { loadSettings, saveSettings } from './storage.js';
import { applyTheme, applyBrightness, setOrbState } from './themes.js';
import { startClock, getSpokenTime, fetchLocalWeather, getSpokenWeather } from './clock-weather.js';
import { initTTS, getItalianVoices, speak } from './tts.js';
import { WakeWordListener } from './speech.js';
import { askGroqChat, askGroqVision } from './groq.js';
import {
  startStealthCamera,
  getCameraStream,
  setCameraPreviewVisible,
  captureFrameBase64,
  startMotionDetection,
  stopMotionDetection
} from './camera.js';
import {
  startWebRTCBroadcaster,
  stopWebRTCBroadcaster,
  connectToMonitorRoom,
  disconnectMonitorRoom
} from './webrtc-monitor.js';
import {
  triggerAlexaWebhook,
  triggerAlexaSmartCommand,
  announceOnVoiceMonkey
} from './alexa-bridge.js';
import { AlexaRTCSessionAdapter } from './alexa-rtc-bridge.js';
import { startVoiceTimer, stopVoiceTimer, unlockAudioContext } from './timers.js';
import { promptPin } from './pin-lock.js';

let settings = loadSettings();
let listener = null;
let captionTimer = null;

// Expose Alexa.RTCSessionController adapter for custom Skill integrations
window.alexaRTCAdapter = new AlexaRTCSessionAdapter(getCameraStream);

const isNativeIPA = Boolean(window.Capacitor?.isNativePlatform?.());

document.addEventListener('DOMContentLoaded', () => {
  registerServiceWorker();
  applyTheme(settings.theme);
  applyBrightness(settings.brightness);
  startClock();
  fetchLocalWeather(settings.weatherCity);
  updateCamBadge();

  initTTS((voices) => populateVoiceSelect(voices));
  bindUIEvents();

  // If opened from Capacitor IPA: keep only Smart Hub mode and auto-start if PIN already exists
  if (isNativeIPA) {
    const monDirect = document.getElementById('btn-start-monitor-direct');
    if (monDirect) monDirect.hidden = true;
    document.body.addEventListener('touchstart', unlockAudioContext, { once: true, passive: true });
    if (settings.pin) {
      startHubFlow();
    }
  }
});

function updateCamBadge() {
  const codeEl = document.getElementById('cam-code-label');
  if (codeEl && settings.roomCode) {
    codeEl.textContent = settings.roomCode;
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

function bindUIEvents() {
  // Theme quick switcher
  document.querySelectorAll('.theme-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyTheme(btn.dataset.themeTarget, settings);
    });
  });

  // Boot overlay
  document.getElementById('btn-start-hub')?.addEventListener('click', startHubFlow);
  document.getElementById('btn-start-monitor-direct')?.addEventListener('click', () => {
    document.getElementById('boot-overlay').hidden = true;
    openMonitorView();
  });

  // Orb manual push-to-talk
  document.getElementById('orb-trigger')?.addEventListener('click', () => {
    unlockAudioContext();
    listener?.triggerManualListen();
  });

  // Monitor View
  document.getElementById('btn-open-monitor')?.addEventListener('click', openMonitorView);
  document.getElementById('btn-exit-monitor')?.addEventListener('click', closeMonitorView);
  document.getElementById('btn-connect-monitor')?.addEventListener('click', () => {
    const code = document.getElementById('monitor-room-input')?.value.trim();
    const videoEl = document.getElementById('monitor-remote-video');
    const statusEl = document.getElementById('monitor-conn-status');
    document.getElementById('monitor-placeholder').hidden = true;
    connectToMonitorRoom(code, videoEl, (msg) => {
      if (statusEl) statusEl.textContent = msg;
      if (msg.includes('offline') || msg.includes('Errore') || msg.includes('terminato')) {
        document.getElementById('monitor-placeholder').hidden = false;
      }
    });
  });

  // Settings modal (PIN protected)
  document.getElementById('btn-open-settings')?.addEventListener('click', openSettingsWithPin);
  document.getElementById('btn-close-settings')?.addEventListener('click', () => {
    document.getElementById('settings-modal').hidden = true;
  });
  document.getElementById('btn-save-settings')?.addEventListener('click', saveSettingsFromUI);

  document.getElementById('btn-toggle-key')?.addEventListener('click', (e) => {
    const inp = document.getElementById('cfg-groq-key');
    if (!inp) return;
    const isPass = inp.type === 'password';
    inp.type = isPass ? 'text' : 'password';
    e.currentTarget.textContent = isPass ? 'Nascondi' : 'Mostra';
  });

  document.getElementById('btn-preview-voice')?.addEventListener('click', () => {
    const tempSettings = {
      ...settings,
      voiceURI: document.getElementById('cfg-voice')?.value || '',
      volume: Number(document.getElementById('cfg-volume')?.value ?? 100)
    };
    speak('Ciao! Sono Violetta, il tuo Smart Hub personale.', tempSettings, {
      onStart: () => listener?.pauseForTTS(),
      onEnd: () => listener?.resumeAfterTTS()
    });
  });

  document.getElementById('cfg-volume')?.addEventListener('input', (e) => {
    document.getElementById('val-volume').textContent = `${e.target.value}%`;
  });
  document.getElementById('cfg-brightness')?.addEventListener('input', (e) => {
    document.getElementById('val-brightness').textContent = `${e.target.value}%`;
    applyBrightness(e.target.value);
  });
  document.getElementById('cfg-motion-sens')?.addEventListener('input', (e) => {
    document.getElementById('val-motion-sens').textContent = `${e.target.value}%`;
  });

  document.getElementById('btn-copy-room')?.addEventListener('click', async () => {
    const val = document.getElementById('cfg-room-code')?.value.trim();
    if (val && navigator.clipboard) {
      await navigator.clipboard.writeText(val).catch(() => {});
      alert(`Codice Stanza copiato: ${val}`);
    }
  });

  document.getElementById('btn-test-alexa')?.addEventListener('click', async () => {
    const url = document.getElementById('cfg-alexa-webhook')?.value.trim();
    const vmToken = document.getElementById('cfg-vm-token')?.value.trim();
    const vmSpeaker = document.getElementById('cfg-vm-speaker')?.value.trim();
    if (vmToken && vmSpeaker) {
      const res = await announceOnVoiceMonkey('Connessione con Violetta e Rosita riuscita!', {
        voiceMonkeyToken: vmToken,
        voiceMonkeySpeaker: vmSpeaker
      });
      alert(res.ok ? 'Annuncio inviato ad Alexa Voice Monkey!' : `Errore: ${res.reason}`);
      return;
    }
    const res = await triggerAlexaWebhook(url, 'test', 'Test connessione da Violetta & Rosita');
    alert(res.ok ? 'Richiesta inviata al Webhook Alexa!' : `Errore: ${res.reason}`);
  });

  document.getElementById('btn-change-pin')?.addEventListener('click', async () => {
    const newPin = await promptPin({ mode: 'setup' });
    if (newPin) {
      settings.pin = newPin;
      saveSettings(settings);
  updateCamBadge();
      alert('PIN aggiornato con successo.');
    }
  });
}

async function startHubFlow() {
  unlockAudioContext();

  // First-time 4-digit PIN setup
  if (!settings.pin) {
    const createdPin = await promptPin({ mode: 'setup' });
    if (!createdPin) return;
    settings.pin = createdPin;
    saveSettings(settings);
  updateCamBadge();
  }

  document.getElementById('boot-overlay').hidden = true;

  // Initialize and start WakeWordListener SYNCHRONOUSLY before any await
  // so iOS 15.8.8 WebKit preserves the user-gesture token for webkitSpeechRecognition
  listener = new WakeWordListener({
    onWake: () => {
      setOrbState('listening');
      setHintText('Ti ascolto...');
    },
    onProcessing: () => {
      setOrbState('thinking');
      setHintText('Sto elaborando...');
    },
    onInterim: (txt) => showCaption(txt, ''),
    getApiKey: () => settings.groqApiKey,
    onStatusChange: (label, active) => {
      const textEl = document.getElementById('mic-status-text');
      const badge = document.getElementById('mic-badge');
      if (textEl) textEl.textContent = label;
      if (badge) badge.classList.toggle('active-mic', Boolean(active));
    },
    onCommand: handleVoiceCommand
  });

  listener.start();

  // Start Stealth Cam (front camera hidden by default)
  const camStream = await startStealthCamera();
  setCameraPreviewVisible(settings.camPreview);
  if (!camStream) {
    showCaption('Fotocamera non attiva', 'Controlla i permessi Fotocamera in Impostazioni > Safari > Fotocamera su iPhone.');
  }

  if (settings.motionEnabled) {
    startMotionDetection(settings.motionSensitivity, handleMotionDetected);
  }
  if (settings.webrtcEnabled) {
    startWebRTCBroadcaster(settings.roomCode, getCameraStream, startStealthCamera);
  }

  speakResponse('Smart Hub attivo. Dimmi pure quando hai bisogno!');
}

async function handleVoiceCommand(command, fullTranscript) {
  if (!command) {
    listener?.enableFollowUpWindow(9000);
    speakResponse('Dimmi pure, ti ascolto!');
    return;
  }

  showCaption(fullTranscript, '');
  setOrbState('thinking');

  const lower = command.toLowerCase();

  try {
    // 1. Vision AI ("cosa vedi", "quante sono", "che cos'è", "guarda", etc.)
    if (/(cosa vedi|che vedi|controlla la stanza|guarda|chi c'è|chi è davanti|quante sono|quanti sono|quanto sono|che cos'[èe]|cosa ho|cosa tengo|che colore|leggi quest|riconosci|dita|in mano|quest[oaie]\b)/i.test(lower)) {
      const frame = captureFrameBase64();
      const visionReply = await askGroqVision(command, frame, settings.groqApiKey);
      speakResponse(visionReply, fullTranscript);
      return;
    }

    // 2. Direct App Launchers
    for (const [appKey, info] of Object.entries(APP_URL_SCHEMES)) {
      if (lower.includes(`apri ${appKey}`) || lower.includes(`lancia ${appKey}`)) {
        speakResponse(`Apro ${info.label}.`, fullTranscript);
        setTimeout(() => { window.location.href = info.url; }, 900);
        return;
      }
    }

    // 3. Brightness & Volume UI commands
    if (/(abbassa|riduci).*(luminos|schermo)|modalit[àa] notte/i.test(lower)) {
      const nextB = applyBrightness(Math.max(20, settings.brightness - 35), settings);
      speakResponse(`Luminosità impostata al ${nextB} percento.`, fullTranscript);
      return;
    }
    if (/(alza|aumenta).*(luminos|schermo)|modalit[àa] giorno/i.test(lower)) {
      const nextB = applyBrightness(100, settings);
      speakResponse(`Luminosità al ${nextB} percento.`, fullTranscript);
      return;
    }
    if (/(abbassa|riduci).*volume/i.test(lower)) {
      settings.volume = Math.max(10, settings.volume - 25);
      saveSettings(settings);
  updateCamBadge();
      speakResponse(`Volume al ${settings.volume} percento.`, fullTranscript);
      return;
    }
    if (/(alza|aumenta).*volume/i.test(lower)) {
      settings.volume = Math.min(100, settings.volume + 25);
      saveSettings(settings);
  updateCamBadge();
      speakResponse(`Volume al ${settings.volume} percento.`, fullTranscript);
      return;
    }

    // 4. Time & Weather & Timers
    if (/che ore sono|che ora [èe]/i.test(lower)) {
      speakResponse(getSpokenTime(), fullTranscript);
      return;
    }
    if (/che tempo fa|meteo|previsioni/i.test(lower)) {
      const weatherReply = await getSpokenWeather(settings.weatherCity);
      speakResponse(weatherReply, fullTranscript);
      return;
    }
    if (/ferma.*timer|annulla.*timer/i.test(lower)) {
      stopVoiceTimer();
      speakResponse('Ho fermato il timer.', fullTranscript);
      return;
    }
    const timerMatch = lower.match(/timer.*?(\d+)\s*(minut[oi]|second[oi])/i);
    if (timerMatch) {
      const qty = parseInt(timerMatch[1], 10);
      const unit = timerMatch[2].startsWith('minut') ? 60 : 1;
      startVoiceTimer(qty * unit, () => {
        speakResponse('Il timer è scaduto!');
      });
      speakResponse(`Timer impostato per ${qty} ${timerMatch[2]}.`, fullTranscript);
      return;
    }

    // 5. Groq AI General + Structured Action Fallback
    const result = await askGroqChat(command, settings.groqApiKey);
    if (result.type === 'action') {
      await executeStructuredAction(result, fullTranscript);
    } else {
      speakResponse(result.reply, fullTranscript);
    }
  } catch (err) {
    console.error(err);
    const shortErr = String(err?.message || 'errore sconosciuto').slice(0, 90);
    speakResponse(`Errore Groq: ${shortErr}`, fullTranscript);
    showCaption(fullTranscript, `Errore: ${err.message}`);
  }
}

async function executeStructuredAction({ action, param, reply }, userText) {
  switch (action) {
    case 'open_app': {
      const appInfo = APP_URL_SCHEMES[String(param).toLowerCase()];
      if (appInfo) {
        speakResponse(reply || `Apro ${appInfo.label}.`, userText);
        setTimeout(() => { window.location.href = appInfo.url; }, 900);
      } else {
        speakResponse('Non conosco questa applicazione.', userText);
      }
      break;
    }
    case 'set_timer': {
      const sec = parseInt(param, 10) || 60;
      startVoiceTimer(sec, () => speakResponse('Il timer è scaduto!'));
      speakResponse(reply || 'Timer avviato.', userText);
      break;
    }
    case 'stop_timer':
      stopVoiceTimer();
      speakResponse(reply || 'Timer fermato.', userText);
      break;
    case 'get_weather':
      speakResponse(await getSpokenWeather(settings.weatherCity), userText);
      break;
    case 'get_time':
      speakResponse(getSpokenTime(), userText);
      break;
    case 'brightness_down':
      applyBrightness(Math.max(20, settings.brightness - 35), settings);
      speakResponse(reply || 'Luminosità ridotta.', userText);
      break;
    case 'brightness_up':
      applyBrightness(100, settings);
      speakResponse(reply || 'Luminosità al massimo.', userText);
      break;
    case 'volume_down':
      settings.volume = Math.max(10, settings.volume - 25);
      saveSettings(settings);
  updateCamBadge();
      speakResponse(reply || 'Volume abbassato.', userText);
      break;
    case 'volume_up':
      settings.volume = Math.min(100, settings.volume + 25);
      saveSettings(settings);
  updateCamBadge();
      speakResponse(reply || 'Volume alzato.', userText);
      break;
    case 'alexa_webhook': {
      const res = await triggerAlexaSmartCommand(String(param), settings);
      speakResponse(
        res.ok ? (reply || 'Comando inviato ad Alexa.') : res.reason,
        userText
      );
      break;
    }
    case 'alexa_announce': {
      const res = await announceOnVoiceMonkey(String(param), settings);
      speakResponse(
        res.ok ? (reply || 'Annuncio inviato ad Alexa.') : res.reason,
        userText
      );
      break;
    }
    case 'vision': {
      const frame = captureFrameBase64();
      const vReply = await askGroqVision(String(param), frame, settings.groqApiKey);
      speakResponse(vReply, userText);
      break;
    }
    default:
      speakResponse(reply || 'Fatto.', userText);
  }
}

function speakResponse(replyText, userText = '') {
  showCaption(userText, replyText);
  speak(replyText, settings, {
    onStart: () => {
      listener?.pauseForTTS();
      setOrbState('speaking');
      setHintText('Sto rispondendo...');
    },
    onEnd: () => {
      setOrbState('idle');
      setHintText('Di\' "Violetta" o "Rosita" oppure tocca la sfera');
      listener?.resumeAfterTTS();
    }
  });
}

function setHintText(text) {
  const el = document.getElementById('assistant-hint');
  if (el) el.textContent = text;
}

function showCaption(userText, replyText) {
  const box = document.getElementById('caption-box');
  const uEl = document.getElementById('caption-user');
  const rEl = document.getElementById('caption-reply');
  if (!box) return;

  if (uEl) uEl.textContent = userText ? `"${userText}"` : '';
  if (rEl) rEl.textContent = replyText || '';
  box.hidden = !userText && !replyText;

  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => {
    box.hidden = true;
  }, 9000);
}

function handleMotionDetected() {
  if (!settings.alexaOnMotion) return;
  if (settings.alexaWebhookUrl) {
    triggerAlexaWebhook(settings.alexaWebhookUrl, 'motion_detected', 'Movimento rilevato da Violetta & Rosita');
  } else if (settings.voiceMonkeyToken && settings.voiceMonkeySpeaker) {
    announceOnVoiceMonkey('Attenzione, movimento rilevato nella stanza.', settings);
  }
}

async function openSettingsWithPin() {
  if (settings.pin) {
    const ok = await promptPin({ mode: 'verify', expectedPin: settings.pin });
    if (!ok) return;
  } else {
    const created = await promptPin({ mode: 'setup' });
    if (!created) return;
    settings.pin = created;
    saveSettings(settings);
  updateCamBadge();
  }

  populateSettingsForm();
  document.getElementById('settings-modal').hidden = false;
}

function populateVoiceSelect(voices) {
  const sel = document.getElementById('cfg-voice');
  if (!sel) return;
  sel.innerHTML = '';
  if (!voices.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'Voce italiana predefinita';
    sel.appendChild(opt);
    return;
  }
  voices.forEach((v) => {
    const opt = document.createElement('option');
    opt.value = v.voiceURI;
    opt.textContent = `${v.name} (${v.lang})`;
    if (v.voiceURI === settings.voiceURI) opt.selected = true;
    sel.appendChild(opt);
  });
}

function populateSettingsForm() {
  document.getElementById('cfg-groq-key').value = settings.groqApiKey || '';
  populateVoiceSelect(getItalianVoices());
  document.getElementById('cfg-volume').value = settings.volume;
  document.getElementById('val-volume').textContent = `${settings.volume}%`;
  document.getElementById('cfg-brightness').value = settings.brightness;
  document.getElementById('val-brightness').textContent = `${settings.brightness}%`;
  document.getElementById('cfg-city').value = settings.weatherCity || '';
  document.getElementById('cfg-cam-preview').checked = Boolean(settings.camPreview);
  document.getElementById('cfg-motion-enabled').checked = Boolean(settings.motionEnabled);
  document.getElementById('cfg-motion-sens').value = settings.motionSensitivity;
  document.getElementById('val-motion-sens').textContent = `${settings.motionSensitivity}%`;
  document.getElementById('cfg-room-code').value = settings.roomCode || '';
  document.getElementById('cfg-webrtc-enabled').checked = Boolean(settings.webrtcEnabled);
  document.getElementById('cfg-vm-token').value = settings.voiceMonkeyToken || '';
  document.getElementById('cfg-vm-speaker').value = settings.voiceMonkeySpeaker || '';
  document.getElementById('cfg-alexa-devices').value = settings.alexaDevicesText || '';
  document.getElementById('cfg-alexa-webhook').value = settings.alexaWebhookUrl || '';
  document.getElementById('cfg-alexa-motion').checked = Boolean(settings.alexaOnMotion);
}

function saveSettingsFromUI() {
  settings.groqApiKey = document.getElementById('cfg-groq-key').value.trim();
  settings.voiceURI = document.getElementById('cfg-voice').value;
  settings.volume = Number(document.getElementById('cfg-volume').value);
  settings.brightness = Number(document.getElementById('cfg-brightness').value);
  settings.weatherCity = document.getElementById('cfg-city').value.trim();
  settings.camPreview = document.getElementById('cfg-cam-preview').checked;
  settings.motionEnabled = document.getElementById('cfg-motion-enabled').checked;
  settings.motionSensitivity = Number(document.getElementById('cfg-motion-sens').value);
  settings.roomCode = document.getElementById('cfg-room-code').value.trim() || settings.roomCode;
  settings.webrtcEnabled = document.getElementById('cfg-webrtc-enabled').checked;
  settings.voiceMonkeyToken = document.getElementById('cfg-vm-token').value.trim();
  settings.voiceMonkeySpeaker = document.getElementById('cfg-vm-speaker').value.trim();
  settings.alexaDevicesText = document.getElementById('cfg-alexa-devices').value.trim();
  settings.alexaWebhookUrl = document.getElementById('cfg-alexa-webhook').value.trim();
  settings.alexaOnMotion = document.getElementById('cfg-alexa-motion').checked;

  saveSettings(settings);
  updateCamBadge();

  applyBrightness(settings.brightness);
  setCameraPreviewVisible(settings.camPreview);
  fetchLocalWeather(settings.weatherCity);

  if (settings.motionEnabled) {
    startMotionDetection(settings.motionSensitivity, handleMotionDetected);
  } else {
    stopMotionDetection();
  }

  if (settings.webrtcEnabled) {
    startWebRTCBroadcaster(settings.roomCode, getCameraStream, startStealthCamera);
  } else {
    stopWebRTCBroadcaster();
  }

  document.getElementById('settings-modal').hidden = true;
}

function openMonitorView() {
  document.getElementById('monitor-view').hidden = false;
  document.getElementById('monitor-placeholder').hidden = false;
  const input = document.getElementById('monitor-room-input');
  if (input && !input.value && settings.roomCode) {
    input.value = settings.roomCode;
  }
}

function closeMonitorView() {
  disconnectMonitorRoom();
  document.getElementById('monitor-view').hidden = true;
}
