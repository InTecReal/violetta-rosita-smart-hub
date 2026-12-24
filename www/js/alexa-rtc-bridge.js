/**
 * Modulo WebRTC standard compatibile con Alexa.RTCSessionController
 * Predisposto per l'integrazione con una Alexa Smart Home Skill personalizzata.
 *
 * Flusso supportato:
 * 1. Alexa Skill invia direttiva `InitiateSessionWithOffer` con `offer.value` (SDP).
 * 2. `handleInitiateSessionWithOffer()` crea una RTCPeerConnection con lo stream
 *    della Stealth Cam, imposta la RemoteDescription, genera la SDP Answer e
 *    attende il completamento ICE (o timeout) restituendo il payload `AnswerGeneratedForSession`.
 */

const DEFAULT_ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' }
];

export class AlexaRTCSessionAdapter {
  constructor(getStreamFn, iceServers = DEFAULT_ICE_SERVERS) {
    this.getStreamFn = getStreamFn;
    this.iceServers = iceServers;
    this.sessions = new Map();
  }

  /**
   * Gestisce la direttiva Alexa.RTCSessionController / InitiateSessionWithOffer
   * @param {Object} directive - { sessionId, offer: { format: 'SDP', value: '...' } }
   * @returns {Promise<Object>} Payload AnswerGeneratedForSession
   */
  async handleInitiateSessionWithOffer(directive) {
    const { sessionId, offer } = directive || {};
    if (!sessionId || !offer?.value) {
      throw new Error('Direttiva Alexa.RTCSessionController non valida');
    }

    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    const stream = this.getStreamFn?.();
    if (stream) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    }

    this.sessions.set(sessionId, pc);

    await pc.setRemoteDescription({ type: 'offer', sdp: offer.value });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);

    await waitForIceGathering(pc, 2500);

    return {
      namespace: 'Alexa.RTCSessionController',
      name: 'AnswerGeneratedForSession',
      payload: {
        sessionId,
        answer: {
          format: 'SDP',
          value: pc.localDescription?.sdp || answer.sdp
        }
      }
    };
  }

  /**
   * Gestisce Alexa.RTCSessionController / DisconnectSession
   */
  handleDisconnectSession(sessionId) {
    const pc = this.sessions.get(sessionId);
    if (pc) {
      try {
        pc.close();
      } catch {
        // Ignore
      }
      this.sessions.delete(sessionId);
    }
    return {
      namespace: 'Alexa.RTCSessionController',
      name: 'SessionDisconnected',
      payload: { sessionId }
    };
  }
}

function waitForIceGathering(pc, timeoutMs = 2500) {
  if (pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    pc.addEventListener('icegatheringstatechange', () => {
      if (pc.iceGatheringState === 'complete') {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}
