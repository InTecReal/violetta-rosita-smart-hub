let mediaStream = null;
let motionInterval = null;
let prevFrameData = null;
let lastMotionTrigger = 0;

export async function startStealthCamera() {
  const video = document.getElementById('stealth-video');
  const camBadge = document.getElementById('cam-badge');
  if (!video || !navigator.mediaDevices?.getUserMedia) return null;

  if (mediaStream) return mediaStream;

  try {
    // audio: false avoids iOS 15.8.8 Safari conflict with webkitSpeechRecognition
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user',
        width: { ideal: 480 },
        height: { ideal: 360 },
        frameRate: { ideal: 30, min: 24, max: 30 }
      },
      audio: false
    });
    video.srcObject = mediaStream;
    await video.play().catch(() => {});
    if (camBadge) camBadge.hidden = false;
    return mediaStream;
  } catch (err) {
    console.warn('Accesso fotocamera negato o non disponibile:', err);
    return null;
  }
}

export function getCameraStream() {
  return mediaStream;
}

export function setCameraPreviewVisible(visible) {
  const video = document.getElementById('stealth-video');
  if (!video) return;
  video.classList.toggle('preview-visible', Boolean(visible));
}

export function captureFrameBase64(quality = 0.72) {
  const video = document.getElementById('stealth-video');
  const canvas = document.getElementById('vision-canvas');
  if (!video || !canvas || video.readyState < 2) return null;

  const w = video.videoWidth || 480;
  const h = video.videoHeight || 360;
  const maxW = 512;
  const scale = w > maxW ? maxW / w : 1;

  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);

  const ctx = canvas.getContext('2d');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}

export function startMotionDetection(sensitivityPercent, onMotionDetected) {
  stopMotionDetection();
  const video = document.getElementById('stealth-video');
  const canvas = document.getElementById('motion-canvas');
  if (!video || !canvas) return;

  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  prevFrameData = null;

  // Higher sensitivityPercent -> lower threshold
  const sens = Math.max(10, Math.min(95, Number(sensitivityPercent) || 60));
  const diffRatioThreshold = 0.16 - (sens / 100) * 0.135; // ~0.025 to ~0.146

  motionInterval = setInterval(() => {
    if (!mediaStream || video.readyState < 2) return;
    ctx.drawImage(video, 0, 0, 64, 48);
    const current = ctx.getImageData(0, 0, 64, 48).data;

    if (!prevFrameData) {
      prevFrameData = new Uint8ClampedArray(current.length);
    } else {
      let changedPixels = 0;
      const totalPixels = 64 * 48;
      for (let i = 0; i < current.length; i += 4) {
        const lumCurr = (current[i] + current[i + 1] + current[i + 2]) / 3;
        const lumPrev = (prevFrameData[i] + prevFrameData[i + 1] + prevFrameData[i + 2]) / 3;
        if (Math.abs(lumCurr - lumPrev) > 26) {
          changedPixels++;
        }
      }

      const ratio = changedPixels / totalPixels;
      const now = Date.now();
      if (ratio >= diffRatioThreshold && now - lastMotionTrigger > 12000) {
        lastMotionTrigger = now;
        showMotionBadge();
        onMotionDetected?.(ratio);
      }
    }

    prevFrameData.set(current);
  }, 1000);
}

export function stopMotionDetection() {
  if (motionInterval) {
    clearInterval(motionInterval);
    motionInterval = null;
  }
  prevFrameData = null;
}

function showMotionBadge() {
  const badge = document.getElementById('motion-badge');
  if (!badge) return;
  badge.hidden = false;
  setTimeout(() => {
    badge.hidden = true;
  }, 3500);
}
