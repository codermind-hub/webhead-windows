import { api } from './api';

/** Opens the microphone and passes what it hears to the listening process. Nothing is stored. */
async function listen(port: MessagePort) {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: false, noiseSuppression: false, autoGainControl: true } });
  const ctx = new AudioContext({ sampleRate: 16000 }), track = mic.getAudioTracks()[0];
  await ctx.audioWorklet.addModule(new URL('gate.js', location.href));
  const gate = new AudioWorkletNode(ctx, 'gate', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 1, channelCountMode: 'explicit' });
  gate.port.onmessage = e => port.postMessage(e.data);
  ctx.createMediaStreamSource(mic).connect(gate);
  await ctx.resume();
  track.onended = () => api.ear({ type: 'lost' });
  api.ear({ type: 'listening', text: track.label });
}
addEventListener('message', e => {
  if (e.data === 'sound' && e.ports[0]) listen(e.ports[0]).catch((x: Error) => api.ear({ type: 'failed', text: x.name === 'NotAllowedError' ? 'Windows is blocking the microphone.' : x.name === 'NotFoundError' ? 'No microphone found.' : x.message }));
});
api.ear({ type: 'up' });
