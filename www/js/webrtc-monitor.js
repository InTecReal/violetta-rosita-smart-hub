let hostPeer = null;
let viewerPeer = null;
let activeMediaCall = null;

const PEER_PREFIX = 'vr-hub-';

export function startWebRTCBroadcaster(roomCode, getStreamFn) {
  stopWebRTCBroadcaster();
  if (!roomCode || typeof window.Peer === 'undefined') return null;

  const peerId = `${PEER_PREFIX}${sanitizeRoom(roomCode)}`;
  hostPeer = new window.Peer(peerId, { debug: 0 });

  hostPeer.on('call', (call) => {
    const stream = getStreamFn?.();
    if (stream) {
      call.answer(stream);
    } else {
      call.close();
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

  onStatus?.('Connessione...');
  viewerPeer = new window.Peer(undefined, { debug: 0 });

  viewerPeer.on('open', () => {
    // Create a silent dummy canvas stream because PeerJS call() requires a MediaStream or empty stream
    const dummyStream = createDummyStream();
    const targetId = `${PEER_PREFIX}${sanitizeRoom(roomCode)}`;
    const call = viewerPeer.call(targetId, dummyStream);
    activeMediaCall = call;

    if (!call) {
      onStatus?.('Impossibile chiamare l\'Hub');
      return;
    }

    call.on('stream', (remoteStream) => {
      if (videoElement) {
        videoElement.srcObject = remoteStream;
        videoElement.play().catch(() => {});
      }
      onStatus?.('Live connesso');
    });

    call.on('close', () => {
      onStatus?.('Stream terminato');
    });

    call.on('error', () => {
      onStatus?.('Errore connessione');
    });
  });

  viewerPeer.on('error', (err) => {
    onStatus?.(err?.type === 'peer-unavailable' ? 'Hub offline o codice errato' : 'Errore PeerJS');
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

function createDummyStream() {
  const c = document.createElement('canvas');
  c.width = 2;
  c.height = 2;
  const ctx = c.getContext('2d');
  ctx.fillRect(0, 0, 2, 2);
  return c.captureStream ? c.captureStream(1) : new MediaStream();
}
