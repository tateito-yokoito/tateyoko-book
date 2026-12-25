let running = 0;
const queue = [];

function startNext() {
  while (running < 2 && queue.length) {
    const { capture, resolve } = queue.shift();
    running++;
    capture().then(resolve, () => resolve(null)).finally(() => {
      running--;
      startNext();
    });
  }
}

export function familyVideoPoster(openStream, file, source) {
  return new Promise(resolve => {
    queue.push({ resolve, capture:() => capturePoster(openStream, file, source) });
    startNext();
  });
}

async function previewStream(openStream) {
  const stream = openStream?.();
  if (stream || !openStream || !navigator.serviceWorker) return stream;
  const worker = navigator.serviceWorker;
  let onController;
  let delay;
  try {
    await Promise.race([
      new Promise(resolve => {
        onController = resolve;
        worker.addEventListener('controllerchange', onController);
        if (worker.controller) resolve();
      }),
      new Promise(resolve => { delay = setTimeout(resolve, 1800); }),
    ]);
    return openStream();
  } finally {
    clearTimeout(delay);
    if (onController) worker.removeEventListener('controllerchange', onController);
  }
}

async function capturePoster(openStream, file, source) {
  const stream = !file && !source ? await previewStream(openStream) : null;
  const localUrl = file ? URL.createObjectURL(file) : null;
  const url = localUrl || source || stream?.url;
  if (!url) {
    stream?.release();
    if (localUrl) URL.revokeObjectURL(localUrl);
    return null;
  }
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  // Reading a frame from a signed storage URL requires a CORS-enabled video.
  const mediaUrl = new URL(url, document.baseURI);
  if ((mediaUrl.protocol === 'https:' || mediaUrl.protocol === 'http:') && mediaUrl.origin !== location.origin) {
    video.crossOrigin = 'anonymous';
  }
  return new Promise(resolve => {
    let finished = false;
    let frameRequested = false;
    let encoding = false;
    function done(result = null) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      video.onloadedmetadata = video.onseeked = video.onloadeddata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
      stream?.release();
      if (localUrl) URL.revokeObjectURL(localUrl);
      resolve(result);
    }
    function frame() {
      if (encoding || video.seeking || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 360 / Math.max(video.videoWidth, video.videoHeight));
        canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
        canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
        canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
        encoding = true;
        canvas.toBlob(done, 'image/jpeg', 0.8);
      } catch { done(); }
    }
    const timeout = setTimeout(() => done(), 8000);
    video.onerror = () => done();
    video.onseeked = frame;
    video.onloadeddata = () => { if (frameRequested) frame(); };
    video.onloadedmetadata = () => {
      if (frameRequested) return;
      frameRequested = true;
      video.currentTime = Math.min(0.3, video.duration / 2 || 0.3);
      if (video.readyState >= 2) frame();
    };
    video.src = url;
  });
}
