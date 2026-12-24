export async function triggerAlexaWebhook(webhookUrl, eventName = 'command', detail = '') {
  if (!webhookUrl) {
    return { ok: false, reason: 'URL Webhook Alexa non configurato nelle impostazioni.' };
  }

  try {
    const url = new URL(webhookUrl);
    if (eventName) url.searchParams.set('vr_event', eventName);
    if (detail) url.searchParams.set('vr_detail', detail);

    // Try standard CORS fetch first, fall back to no-cors for Voice Monkey / IFTTT on Safari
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
