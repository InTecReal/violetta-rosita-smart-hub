# Violetta & Rosita Smart Hub

Assistente vocale AI, Smart Display OLED e Videosorveglianza Wireless progettato per **iPhone 6s (iOS 15.8.8)**.  
Funziona sia come **PWA Fullscreen** su GitHub Pages sia come app nativa **.IPA unsigned** compilata con Capacitor e GitHub Actions per l'installazione permanente tramite **TrollStore**.

---

## Funzionalità Principali

- **Smart Display OLED**: Orologio digitale grande e data in italiano sempre visibili, meteo locale gratuito (Open-Meteo), 3 temi dinamici (*Violetta & Rosa*, *Blu Elettrico*, *Notte Soft*) e sfera animata GPU-accelerated a 4 stati.
- **Assistente Vocale ("Violetta" o "Rosita")**: Ascolto continuo con riavvio automatico ottimizzato per Safari iOS 15.8.8, prevenzione eco durante la sintesi vocale e supporto Groq AI (`openai/gpt-oss-120b`).
- **Visione AI ("Cosa vedi?")**: Cattura un fotogramma dalla fotocamera frontale nascosta (Stealth Cam) e lo invia a `meta-llama/llama-4-scout-17b-16e-instruct`.
- **Apertura App & Controlli**: Apertura vocale di Netflix (`nflx://`), YouTube (`youtube://`), Spotify (`spotify://`), Alexa (`alexa://`), timer vocali, luminosità software e volume interno.
- **Videosorveglianza Wireless & Ponte Alexa**: Streaming WebRTC PeerJS con modalità **Monitor** integrata, rilevamento movimento in background, Webhook Voice Monkey / IFTTT e modulo `Alexa.RTCSessionController` (`www/js/alexa-rtc-bridge.js`).
- **Sicurezza**: Impostazioni protette da PIN a 4 cifre; tutte le chiavi e i dati sensibili restano esclusivamente nel `localStorage` del dispositivo.

---

## 1. Pubblicazione su GitHub Pages (PWA Fullscreen)

1. Crea un repository su GitHub e carica tutti i file di questo progetto sul branch `main`.
2. Nel repository vai su **Settings → Pages**.
3. Alla voce **Build and deployment → Source**, seleziona **GitHub Actions** (il workflow `.github/workflows/deploy-pages.yml` pubblicherà automaticamente la cartella `www/`).
4. Apri l'URL di GitHub Pages da **Safari su iPhone 6s**.
5. Tocca l'icona **Condividi** in basso e scegli **Aggiungi a schermata Home**.
6. Avvia l'app dalla Home: si aprirà in **modalità Fullscreen** senza barra degli indirizzi.

---

## 2. Scaricare le Voci Migliorate (Enhanced / Siri) su iOS 15.8.8

Per una voce italiana naturale e fluida:

1. Apri **Impostazioni** su iPhone 6s.
2. Vai su **Accessibilità → Contenuto letto ad alta voce → Voci → Italiano**.
3. Scarica una voce **Migliorata (Enhanced)** o **Siri** (es. *Federica*, *Alice (Migliorata)*, *Luca (Migliorata)* o *Siri*).
4. Apri **Violetta & Rosita Smart Hub → Impostazioni (ingranaggio) → Voce Italiana (TTS)**, seleziona la voce scaricata e tocca **Ascolta anteprima**.

---

## 3. Compilare e Installare l'.IPA su TrollStore (iOS 15.8.8)

Il repository include la configurazione Capacitor (`capacitor.config.json`, `Info.plist`) e il workflow `.github/workflows/build-ipa.yml` per compilare un `.ipa` unsigned su runner macOS senza bisogno di un Mac.

1. Carica il progetto su GitHub (branch `main`).
2. Vai nella scheda **Actions** del repository e seleziona **Build Unsigned IPA (TrollStore / iOS 15+)** (si avvia automaticamente ad ogni push o manualmente con *Run workflow*).
3. Al termine della compilazione, scarica l'artefatto **ViolettaRositaSmartHub-unsigned-ipa** e decomprimi lo `.zip` per ottenere `ViolettaRositaSmartHub-unsigned.ipa`.
4. Trasferisci il file `.ipa` sull'iPhone 6s (via AirDrop, Safari o File).
5. Apri il file con **TrollStore** e tocca **Install**: l'app verrà installata in modo permanente senza scadenza di certificati e con i permessi per fotocamera, microfono e riconoscimento vocale già configurati.
