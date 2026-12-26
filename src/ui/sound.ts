// Board sounds, synthesised so nothing has to be downloaded: a short knock with a woody body.
import { useSettings } from '../state/settings.ts';

let context: AudioContext | null = null;

function begin(): AudioContext {
  // A knock now and then must not stop somebody's music.
  const { audioSession } = navigator as { audioSession?: { type: string } };
  if (audioSession) audioSession.type = 'ambient';
  return new AudioContext();
}

function knock(at: number, pitch: number, volume: number, length = 0.09) {
  const audio = context!;
  const noise = audio.createBufferSource();
  const buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 6;
  noise.buffer = buffer;
  const body = audio.createBiquadFilter();
  body.type = 'bandpass';
  body.frequency.value = pitch;
  body.Q.value = 3.5;
  const gain = audio.createGain();
  gain.gain.value = volume * 3;
  noise.connect(body).connect(gain).connect(audio.destination);
  noise.start(at);

  const thud = audio.createOscillator();
  const thudGain = audio.createGain();
  thud.frequency.setValueAtTime(pitch * 0.28, at);
  thud.frequency.exponentialRampToValueAtTime(pitch * 0.16, at + length);
  thudGain.gain.setValueAtTime(volume * 0.9, at);
  thudGain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  thud.connect(thudGain).connect(audio.destination);
  thud.start(at);
  thud.stop(at + length);
}

function tone(at: number, frequency: number, volume: number, length: number) {
  const audio = context!;
  const oscillator = audio.createOscillator();
  const gain = audio.createGain();
  oscillator.type = 'triangle';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  oscillator.connect(gain).connect(audio.destination);
  oscillator.start(at);
  oscillator.stop(at + length);
}

export type Sound = 'move' | 'capture' | 'check' | 'castle' | 'win' | 'lose' | 'draw' | 'right' | 'wrong' | 'start';

export function play(sound: Sound) {
  if (!useSettings.getState().settings.sound) return;
  try {
    context ??= begin();
    // On an iPhone it is also stopped by a call, and while another app is used.
    if (context.state !== 'running') void context.resume().catch(() => undefined);
    const now = context.currentTime + 0.005;
    switch (sound) {
      case 'move':
        return knock(now, 900, 0.32);
      case 'capture':
        knock(now, 1300, 0.38, 0.06);
        return knock(now + 0.045, 760, 0.42, 0.11);
      case 'castle':
        knock(now, 900, 0.3);
        return knock(now + 0.12, 980, 0.3);
      case 'check':
        knock(now, 900, 0.32);
        return tone(now + 0.02, 740, 0.07, 0.22);
      case 'start':
        knock(now, 700, 0.3);
        return knock(now + 0.09, 940, 0.3);
      case 'right':
        tone(now, 587, 0.07, 0.16);
        return tone(now + 0.09, 880, 0.08, 0.26);
      case 'wrong':
        tone(now, 233, 0.09, 0.2);
        return tone(now + 0.1, 196, 0.09, 0.28);
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => tone(now + i * 0.1, f, 0.08, 0.42));
        return;
      case 'lose':
        [392, 330, 262].forEach((f, i) => tone(now + i * 0.15, f, 0.08, 0.45));
        return;
      case 'draw':
        tone(now, 440, 0.07, 0.3);
        return tone(now + 0.16, 440, 0.07, 0.4);
    }
  } catch {
    // Sound is a nicety; a browser that refuses it should not interrupt the game.
  }
}

export const soundFor = (san: string): Sound =>
  san.endsWith('#') || san.endsWith('+')
    ? 'check'
    : san.startsWith('O-O')
      ? 'castle'
      : san.includes('x')
        ? 'capture'
        : 'move';
