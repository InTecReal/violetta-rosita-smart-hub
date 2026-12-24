import {
  GROQ_API_URL,
  GROQ_CHAT_MODEL,
  GROQ_VISION_MODEL,
  SYSTEM_PROMPT_IT
} from './config.js';

const conversationHistory = [];
const MAX_HISTORY = 8;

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

  // Check if Groq returned a structured JSON action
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

export async function askGroqVision(promptText, base64DataUrl, apiKey) {
  if (!apiKey) {
    return 'Inserisci la Groq API Key nelle impostazioni per usare la visione artificiale.';
  }
  if (!base64DataUrl || !base64DataUrl.startsWith('data:image/')) {
    return 'La fotocamera frontale non è ancora pronta.';
  }

  const modelsToTry = [GROQ_VISION_MODEL, 'meta-llama/llama-4-maverick-17b-128e-instruct'];
  let lastError = null;

  for (const modelId of modelsToTry) {
    const res = await fetch(GROQ_API_URL, {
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
        max_tokens: 160
      })
    });

    if (res.ok) {
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() || 'Non riesco a distinguere nulla in questo momento.';
    }

    const errText = await res.text().catch(() => '');
    lastError = new Error(`Groq Vision HTTP ${res.status}: ${errText}`);
    if (res.status !== 404 && res.status !== 400 && res.status !== 503) {
      throw lastError;
    }
  }

  throw lastError || new Error('Groq Vision non disponibile');
}
