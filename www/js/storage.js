const STORAGE_KEY = 'vr_smart_hub_config_v1';

const DEFAULT_SETTINGS = {
  groqApiKey: '',
  theme: 'violetta',
  voiceURI: '',
  volume: 100,
  brightness: 100,
  weatherCity: '',
  camPreview: false,
  motionEnabled: false,
  motionSensitivity: 60,
  roomCode: '',
  webrtcEnabled: true,
  alexaWebhookUrl: '',
  alexaOnMotion: false,
  voiceMonkeyToken: '',
  voiceMonkeySpeaker: '',
  alexaDevicesText: '',
  pin: ''
};

export function loadSettings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, roomCode: generateRoomCode() };
    const parsed = JSON.parse(raw);
    const merged = { ...DEFAULT_SETTINGS, ...parsed };
    if (!merged.roomCode) {
      merged.roomCode = generateRoomCode();
    }
    return merged;
  } catch {
    return { ...DEFAULT_SETTINGS, roomCode: generateRoomCode() };
  }
}

export function saveSettings(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.warn('Errore salvataggio localStorage:', err);
  }
}

function generateRoomCode() {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let code = 'vr-';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}
