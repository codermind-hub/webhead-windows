import { afterEach, describe, expect, it, vi } from 'vitest';
import { openCamera, pickCamera } from './camera';

function setup(width: number) {
  const stop = vi.fn();
  const track = { label: 'Test cam', muted: false, stop };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const gum = vi.fn().mockResolvedValue(stream);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: gum } });
  const video = { videoWidth: width, videoHeight: width, currentTime: 1, srcObject: null, play: async () => {} };
  return { video: video as unknown as HTMLVideoElement, stream, stop, gum };
}
afterEach(() => vi.unstubAllGlobals());

describe('openCamera', () => {
  it('attaches the stream once frames arrive', async () => {
    const s = setup(640);
    await expect(openCamera(s.video, 'abc', new AbortController().signal, 100)).resolves.toBe(s.stream);
    expect(s.video.srcObject).toBe(s.stream);
    expect(s.gum.mock.calls[0][0].video.deviceId).toEqual({ exact: 'abc' });
  });
  it('fails and releases the camera when no frames arrive', async () => {
    const s = setup(0);
    await expect(openCamera(s.video, '', new AbortController().signal, 100)).rejects.toThrow('sent no picture');
    expect(s.stop).toHaveBeenCalled();
    expect(s.video.srcObject).toBeNull();
  });
  it('lets go of the camera at once when cancelled', async () => {
    const s = setup(0), stop = new AbortController();
    const opening = openCamera(s.video, '', stop.signal, 5000);
    setTimeout(() => stop.abort(new DOMException('Stopped', 'AbortError')), 20);
    await expect(opening).rejects.toThrow('Stopped');
    expect(s.stop).toHaveBeenCalled();
  });
  it('never keeps a camera that was cancelled while Windows was still opening it', async () => {
    const s = setup(640), stop = new AbortController();
    stop.abort(new DOMException('Stopped', 'AbortError'));
    await expect(openCamera(s.video, '', stop.signal, 100)).rejects.toThrow('Stopped');
    expect(s.stop).toHaveBeenCalled();
  });
});
describe('pickCamera', () => {
  const cam = (label: string, kind = 'videoinput') => ({ label, kind, deviceId: label });
  const all = [cam('Microphone', 'audioinput'), cam('OBS Virtual Camera'), cam('Integrated IR Camera'), cam('Integrated Camera'), cam('Nothing Phone (4a)')];
  it('prefers a real webcam', () => expect(pickCamera(all, '')).toBe('Integrated Camera'));
  it('uses the chosen one', () => expect(pickCamera(all, 'Nothing Phone (4a)')).toBe('Nothing Phone (4a)'));
  it('forgets one that is gone', () => expect(pickCamera(all, 'Old webcam')).toBe('Integrated Camera'));
  it('takes what there is', () => { expect(pickCamera([all[1]], '')).toBe('OBS Virtual Camera'); expect(pickCamera([], '')).toBe(''); });
});
