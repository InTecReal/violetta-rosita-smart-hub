import {
  GROQ_API_URL,
  GROQ_CHAT_MODEL,
  GROQ_VISION_MODEL,
  SYSTEM_PROMPT_IT
} from './config.js';

const GROQ_MODELS_URL = 'https://api.groq.com/openai/v1/models';
const conversationHistory = [];
const MAX_HISTORY = 4;
let discoveredVisionModel = null;

export async function askGroqChat(userText, apiKey) {
  if (!apiKey) {
    return {
      type: 'text',
      reply: 'Inserisci la tua Groq API Key nelle impostazioni per parlare con me.'
    };
  }

  conversationHistory.push({ role: 'user', content: userText });
  while (conversationHistory.length > MAX_HISTORY) {
    conversationHistory.shift();
  }

  const res = await fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: GROQ_CHAT_MODEL,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT_IT },
        ...conversationHistory
      ],
      temperature: 0.55,
      max_tokens: 140
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Groq HTTP ${res.status}: ${errText}`);
  }

  const data = await res.json();
  const rawContent = data.choices?.[0]?.message?.content?.trim() || 'Non ho capito bene, puoi ripetere?';

  conversationHistory.push({ role: 'assistant', content: rawContent });

  const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    try {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed && parsed.action) {
        return {
          type: 'action',
          action: parsed.action,
          param: parsed.param ?? '',
          reply: parsed.reply || ''
        };
      }
    } catch {
      // Fallback to plain text
    }
  }

  return { type: 'text', reply: rawContent };
}

async function callVisionWithModel(modelId, promptText, base64DataUrl, apiKey) {
  return fetch(GROQ_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: modelId,
      messages: [
        {
          role: 'user',
          content: [
            {
              type: 'text',
              text: `${promptText || 'Descrivi brevemente cosa vedi davanti alla fotocamera.'} Rispondi subito in italiano parlato naturale (1-2 frasi brevi), senza markdown, asterischi o emoji. Se vedi dita alzate o oggetti contabili, rispondi con precisione al numero.`
            },
            {
              type: 'image_url',
              image_url: { url: base64DataUrl }
            }
          ]
        }
      ],
      temperature: 0.45,
      max_tokens: 600
    })
  });
}

async function discoverAvailableVisionModels(apiKey) {
  const res = await fetch(GROQ_MODELS_URL, {
    headers: { Authorization: `Bearer ${apiKey}` }
  });
  if (!res.ok) return { vision: [], all: [] };
  const data = await res.json();
  const ids = (data.data || []).map((m) => m.id).filter(Boolean);
  const vision = ids.filter((id) => {
    const l = id.toLowerCase();
    if (l.includes('guard') || l.includes('whisper') || l.includes('tts') || l.includes('orpheus')) {
      return false;
    }
    return (
      l.includes('qwen3.8') ||
      l.includes('vision') ||
      l.includes('scout') ||
      l.includes('maverick') ||
      l.includes('llama-4') ||
      l.includes('pixtral') ||
      l.includes('vl') ||
      l.includes('multimodal') ||
      l.includes('gemma-3') ||
      l.includes('kimi')
    );
  });
  return { vision, all: ids };
}

export async function askGroqVision(promptText, base64DataUrl, apiKey) {
  if (!apiKey) {
    return 'Inserisci la Groq API Key nelle impostazioni per usare la visione artificiale.';
  }
  if (!base64DataUrl || !base64DataUrl.startsWith('data:image/')) {
    return 'La fotocamera frontale non è ancora pronta.';
  }

  const candidates = discoveredVisionModel
    ? [discoveredVisionModel]
    : [
        GROQ_VISION_MODEL,
        'meta-llama/llama-4-scout-17b-16e-instruct',
        'meta-llama/llama-4-maverick-17b-128e-instruct'
      ];

  let lastError = null;

  for (const modelId of candidates) {
    const res = await callVisionWithModel(modelId, promptText, base64DataUrl, apiKey);
    if (res.ok) {
      discoveredVisionModel = modelId;
      const data = await res.json();
      const raw = data.choices?.[0]?.message?.content || '';
      const clean = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      return clean || 'Non riesco a distinguere nulla in questo momento.';
    }
    const errText = await res.text().catch(() => '');
    lastError = new Error(`Groq Vision HTTP ${res.status}: ${errText}`);
    if (res.status !== 404 && res.status !== 400 && res.status !== 503) {
      throw lastError;
    }
  }

  // Dynamic discovery via /openai/v1/models
  const { vision: liveVisionModels, all: allModels } = await discoverAvailableVisionModels(apiKey);
  for (const modelId of liveVisionModels) {
    if (candidates.includes(modelId)) continue;
    const res = await callVisionWithModel(modelId, promptText, base64DataUrl, apiKey);
    if (res.ok) {
      discoveredVisionModel = modelId;
      const data = await res.json();
      const raw = data.choices?.[0]?.message?.content || '';
      const clean = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
      return clean || 'Non riesco a distinguere nulla in questo momento.';
    }
  }

  if (liveVisionModels.length === 0) {
    const errMsg = lastError ? lastError.message : 'Nessun modello compatibile';
    const listPreview = allModels.length
      ? `Modelli attivi (${allModels.length}): ${allModels.join(', ')}`
      : 'Nessun modello restituito da /models';
    const replyEl = document.getElementById('caption-reply');
    if (replyEl) {
      setTimeout(() => {
        replyEl.textContent = `${errMsg} | ${listPreview}`;
      }, 600);
    }
    return `Errore Vision: ${errMsg.slice(0, 80)}. Controlla i modelli su console groq.`;
  }

  throw lastError || new Error('Nessun modello Vision compatibile disponibile su Groq.');
}
