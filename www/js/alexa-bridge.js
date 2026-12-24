export async function triggerAlexaWebhook(webhookUrl, eventName = 'command', detail = '') {
  if (!webhookUrl) {
    return { ok: false, reason: 'URL Webhook Alexa non configurato nelle impostazioni.' };
  }

  try {
    const url = new URL(webhookUrl);
    if (eventName && !url.searchParams.has('vr_event')) {
      url.searchParams.set('vr_event', eventName);
    }
    if (detail && !url.searchParams.has('vr_detail')) {
      url.searchParams.set('vr_detail', detail);
    }

    try {
      const res = await fetch(url.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: eventName, detail, timestamp: Date.now() })
      });
      return { ok: res.ok || res.type === 'opaque' };
    } catch {
      await fetch(url.toString(), { method: 'GET', mode: 'no-cors' });
      return { ok: true, opaque: true };
    }
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

export async function announceOnVoiceMonkey(speechText, settings) {
  const token = settings?.voiceMonkeyToken?.trim();
  const device = settings?.voiceMonkeySpeaker?.trim();
  if (!token || !device) {
    return { ok: false, reason: 'Configura Token e Speaker ID di Voice Monkey nelle impostazioni.' };
  }

  const url = `https://api-v3.voicemonkey.io/announce?token=${encodeURIComponent(token)}&device=${encodeURIComponent(device)}&speech=${encodeURIComponent(speechText)}`;
  try {
    await fetch(url, { method: 'GET', mode: 'no-cors' });
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err.message };
  }
}

export function parseAlexaDevices(devicesText) {
  if (!devicesText) return [];
  return devicesText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && line.includes('|'))
    .map((line) => {
      const [namePart, ...urlParts] = line.split('|');
      return {
        name: namePart.trim().toLowerCase(),
        url: urlParts.join('|').trim()
      };
    })
    .filter((d) => d.name && d.url);
}

export async function triggerAlexaSmartCommand(commandText, settings) {
  const lower = String(commandText || '').toLowerCase();
  const devices = parseAlexaDevices(settings?.alexaDevicesText);

  // Match custom named Alexa Routine/Device (e.g. "accendi luce" -> "accendi-luce-6ybzp" or full URL)
  const matched = devices.find((d) => lower.includes(d.name) || d.name.split(/\s+/).every((w) => w.length > 2 && lower.includes(w)));
  if (matched) {
    let targetUrl = matched.url;
    if (!targetUrl.startsWith('http') && settings?.voiceMonkeyToken?.trim()) {
      targetUrl = `https://api-v3.voicemonkey.io/trigger?token=${encodeURIComponent(settings.voiceMonkeyToken.trim())}&device=${encodeURIComponent(targetUrl)}`;
    }
    return triggerAlexaWebhook(targetUrl, 'device_command', commandText);
  }

  // If user configured a Voice Monkey Token + Device ID, build trigger or announce automatically
  if (settings?.alexaWebhookUrl) {
    return triggerAlexaWebhook(settings.alexaWebhookUrl, 'voice_command', commandText);
  }

  return {
    ok: false,
    reason: 'Nessun dispositivo o webhook Alexa configurato per questo comando.'
  };
}
