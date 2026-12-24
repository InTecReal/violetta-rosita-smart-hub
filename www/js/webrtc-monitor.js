let hostPeer = null;
let viewerPeer = null;
let activeMediaCall = null;
let activeDataConn = null;

const PEER_PREFIX = 'vr-hub-';
const PEER_CONFIG = {
  debug: 0,
  config: {
    iceServers: [
      { urls: 'stun:stun.l.google.com:19302' },
      { urls: 'stun:stun1.l.google.com:19302' }
    ]
  }
};

export function startWebRTCBroadcaster(roomCode, getStreamFn, ensureStreamFn) {
  stopWebRTCBroadcaster();
  if (!roomCode || typeof window.Peer === 'undefined') return null;

  const peerId = `${PEER_PREFIX}${sanitizeRoom(roomCode)}`;
  hostPeer = new window.Peer(peerId, PEER_CONFIG);

  // Preferred flow: Viewer opens a DataConnection, Hub calls Viewer with the real camera stream
  hostPeer.on('connection', (conn) => {
    conn.on('open', async () => {
      let stream = getStreamFn?.();
      if (!stream && typeof ensureStreamFn === 'function') {
        stream = await ensureStreamFn();
      }
      if (!stream) {
        conn.send({ type: 'error', message: 'Fotocamera iPhone non attiva o negata.' });
        return;
      }
      conn.send({ type: 'calling' });
      const call = hostPeer.call(conn.peer, stream);
      tuneVideoCall(call);
    });
  });

  // Fallback if a client calls directly
  hostPeer.on('call', (call) => {
    const stream = getStreamFn?.();
    if (stream) {
      call.answer(stream);
      tuneVideoCall(call);
    } else {
      call.close();
    }
  });

  hostPeer.on('disconnected', () => {
    try {
      hostPeer?.reconnect();
    } catch {
      // Ignore
    }
  });

  hostPeer.on('error', (err) => {
    console.warn('PeerJS Host error:', err?.type || err);
  });

  return hostPeer;
}

export function stopWebRTCBroadcaster() {
  if (hostPeer) {
    try {
      hostPeer.destroy();
    } catch {
      // Ignore
    }
    hostPeer = null;
  }
}

export function connectToMonitorRoom(roomCode, videoElement, onStatus) {
  disconnectMonitorRoom();
  if (!roomCode) {
    onStatus?.('Inserisci un Codice Stanza');
    return;
  }
  if (typeof window.Peer === 'undefined') {
    onStatus?.('PeerJS non caricato');
    return;
  }

  onStatus?.('Connessione al server...');
  viewerPeer = new window.Peer(undefined, PEER_CONFIG);

  const timeoutTimer = setTimeout(() => {
    if (!activeMediaCall) {
      onStatus?.('Timeout: Hub iPhone non raggiungibile');
    }
  }, 15000);

  viewerPeer.on('call', (incomingCall) => {
    activeMediaCall = incomingCall;
    // Receive-only answer (no dummy canvas stream needed!)
    incomingCall.answer();

    // Force ultra-low-latency playout on PC browser (eliminates 3-4s jitter buffer delay)
    try {
      incomingCall.peerConnection?.getReceivers?.().forEach((r) => {
        if ('playoutDelayHint' in r) r.playoutDelayHint = 0;
        if ('jitterBufferTarget' in r) r.jitterBufferTarget = 0;
      });
    } catch {
      // Ignore
    }

    incomingCall.on('stream', (remoteStream) => {
      clearTimeout(timeoutTimer);
      if (videoElement) {
        videoElement.srcObject = remoteStream;
        videoElement.muted = true; // Allow autoplay on desktop browsers
        videoElement.play().catch(() => {});
      }
      onStatus?.('Live connesso');
    });

    incomingCall.on('close', () => {
      onStatus?.('Stream terminato');
    });

    incomingCall.on('error', () => {
      clearTimeout(timeoutTimer);
      onStatus?.('Errore stream WebRTC');
    });
  });

  viewerPeer.on('open', () => {
    onStatus?.('Ricerca Hub iPhone...');
    const targetId = `${PEER_PREFIX}${sanitizeRoom(roomCode)}`;
    const conn = viewerPeer.connect(targetId, { reliable: true });
    activeDataConn = conn;

    conn.on('data', (msg) => {
      if (msg?.type === 'error') {
        clearTimeout(timeoutTimer);
        onStatus?.(msg.message || 'Errore Hub iPhone');
      } else if (msg?.type === 'calling') {
        onStatus?.('Ricezione video...');
      }
    });

    conn.on('error', () => {
      clearTimeout(timeoutTimer);
      onStatus?.('Errore connessione dati');
    });
  });

  viewerPeer.on('error', (err) => {
    clearTimeout(timeoutTimer);
    onStatus?.(err?.type === 'peer-unavailable' ? 'Hub offline o codice errato' : `Errore PeerJS: ${err?.type || ''}`);
  });
}

export function disconnectMonitorRoom() {
  if (activeMediaCall) {
    try {
      activeMediaCall.close();
    } catch {
      // Ignore
    }
    activeMediaCall = null;
  }
  if (activeDataConn) {
    try {
      activeDataConn.close();
    } catch {
      // Ignore
    }
    activeDataConn = null;
  }
  if (viewerPeer) {
    try {
      viewerPeer.destroy();
    } catch {
      // Ignore
    }
    viewerPeer = null;
  }
}

function sanitizeRoom(code) {
  return String(code).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

function tuneVideoCall(call) {
  const pc = call?.peerConnection;
  if (!pc) return;

  // Prefer hardware-accelerated H.264 on iPhone 6s (Apple A9) for smooth 24fps streaming
  try {
    const caps = RTCRtpSender.getCapabilities?.('video');
    if (caps?.codecs) {
      const h264 = caps.codecs.filter((c) => c.mimeType.toLowerCase() === 'video/h264');
      const rest = caps.codecs.filter((c) => c.mimeType.toLowerCase() !== 'video/h264');
      if (h264.length > 0) {
        pc.getTransceivers?.().forEach((t) => {
          if (t.sender?.track?.kind === 'video' && t.setCodecPreferences) {
            t.setCodecPreferences([...h264, ...rest]);
          }
        });
      }
    }
  } catch {
    // Ignore on browsers without setCodecPreferences
  }

  // Cap bitrate to prevent Wi-Fi bufferbloat & frame drops
  try {
    pc.getSenders?.().forEach((sender) => {
      if (sender.track?.kind === 'video' && sender.getParameters && sender.setParameters) {
        const params = sender.getParameters();
        if (!params.encodings || !params.encodings.length) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = 650000;
        params.encodings[0].maxFramerate = 30;
        sender.setParameters(params).catch(() => {});
      }
    });
  } catch {
    // Ignore
  }
}
