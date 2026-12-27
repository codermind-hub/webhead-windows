const HINTS: Record<string, string> = {
  NotAllowedError: 'Windows is blocking the camera.',
  NotFoundError: 'No camera found.',
  NotReadableError: 'Another app is using the camera. Close Camera, Teams or Zoom.',
  OverconstrainedError: 'That camera is not connected.',
};
export const explain = (e: unknown) => {
  const { name, message } = e as Error;
  return HINTS[name] ?? message;
};
export const isBlocked = (e: unknown) => (e as Error).name === 'NotAllowedError';
export const looksVirtual = (label: string) =>
  /virtual|obs|droidcam|iriun|epoccam|camo|phone|snap|broadcast|infrared|\bIR\b/i.test(label);

/** The camera to use when none is chosen: a real one before phones, virtual cameras and face-login sensors. */
export function pickCamera(devices: { kind: string; label: string; deviceId: string }[], chosen: string) {
  const cams = devices.filter(d => d.kind === 'videoinput');
  return (cams.find(c => chosen && c.deviceId === chosen) ?? cams.find(c => !looksVirtual(c.label)) ?? cams[0])?.deviceId ?? '';
}

/** Resolves only once real frames are arriving. Lets go of the camera on failure and when `signal` aborts. */
export async function openCamera(video: HTMLVideoElement, deviceId: string, signal: AbortSignal, timeoutMs = 10000) {
  const size = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } };
  const stream = await navigator.mediaDevices.getUserMedia({
    video: deviceId ? { ...size, deviceId: { exact: deviceId } } : size,
  });
  let timer: ReturnType<typeof setTimeout> | undefined, watching = true;
  try {
    signal.throwIfAborted();
    const track = stream.getVideoTracks()[0];
    video.srcObject = stream;
    const firstFrame = (async () => {
      await video.play();
      while (watching && !(video.videoWidth && video.videoHeight && video.currentTime > 0 && !track.muted))
        await new Promise(r => setTimeout(r, 15));
    })();
    const stopped = new Promise<never>((_, reject) => {
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      timer = setTimeout(() => reject(new Error('The camera turned on but sent no picture.')), timeoutMs);
    });
    await Promise.race([firstFrame, stopped]);
    return stream;
  } catch (e) {
    stream.getTracks().forEach(t => t.stop());
    video.srcObject = null;
    throw e;
  } finally {
    watching = false;
    clearTimeout(timer);
  }
}

let sample: HTMLCanvasElement | null = null;
/** How light the current picture is, from 0 to 255. */
export function brightness(video: HTMLVideoElement) {
  if (!sample) { sample = document.createElement('canvas'); sample.width = 32; sample.height = 24; }
  const g = sample.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(video, 0, 0, 32, 24);
  const { data } = g.getImageData(0, 0, 32, 24);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) sum += (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10;
  return sum / (data.length / 4);
}
