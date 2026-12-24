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
      hostPeer.call(conn.peer, stream);
    });
  });

  // Fallback if a client calls directly
  hostPeer.on('call', (call) => {
    const stream = getStreamFn?.();
    if (stream) {
      call.answer(stream);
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
