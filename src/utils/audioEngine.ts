import { AudioMixSettings, BackgroundId, TimelineSegment } from '../types';

export function getAudioContext(): AudioContext {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  return new AudioCtx();
}

function createOfflineContext(
  channels: number,
  durationSec: number,
  preferredRate = 24000
): { offline: OfflineAudioContext; sampleRate: number } {
  const length = Math.max(1, Math.ceil(durationSec * preferredRate));
  try {
    return {
      offline: new OfflineAudioContext(channels, length, preferredRate),
      sampleRate: preferredRate,
    };
  } catch {
    const fallbackRate = 44100;
    const fallbackLen = Math.max(1, Math.ceil(durationSec * fallbackRate));
    return {
      offline: new OfflineAudioContext(channels, fallbackLen, fallbackRate),
      sampleRate: fallbackRate,
    };
  }
}

function wrapPcm16AsWav(pcmBytes: Uint8Array, sampleRate = 24000): ArrayBuffer {
  const wavBuffer = new ArrayBuffer(44 + pcmBytes.length);
  const view = new DataView(wavBuffer);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + pcmBytes.length, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // ByteRate
  view.setUint16(32, 2, true); // BlockAlign
  view.setUint16(34, 16, true); // BitsPerSample
  writeStr(36, 'data');
  view.setUint32(40, pcmBytes.length, true);
  new Uint8Array(wavBuffer, 44).set(pcmBytes);
  return wavBuffer;
}

export async function decodeBase64AudioToBuffer(
  ctx: BaseAudioContext,
  base64: string
): Promise<AudioBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const hasRiffHeader =
    len >= 4 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46;
  const audioData = hasRiffHeader
    ? bytes.buffer.slice(0)
    : wrapPcm16AsWav(bytes, 24000);
  return ctx.decodeAudioData(audioData);
}

export async function decodeUrlToAudioBuffer(
  ctx: BaseAudioContext,
  url: string
): Promise<AudioBuffer> {
  const res = await fetch(url);
  const arr = await res.arrayBuffer();
  return ctx.decodeAudioData(arr);
}

/**
 * Estimates fundamental vocal pitch (Hz) from a recorded Jesse voice sample.
 */
export function analyzeVoiceSample(buffer: AudioBuffer): {
  pitchHz: number;
  styleHint: string;
} {
  const data = buffer.getChannelData(0);
  const sampleRate = buffer.sampleRate;
  const windowSize = Math.min(2048, data.length);

  let bestOffset = 0;
  let bestEnergy = 0;
  const step = Math.max(256, Math.floor(windowSize / 2));
  for (let i = 0; i + windowSize < data.length; i += step) {
    let energy = 0;
    for (let j = 0; j < windowSize; j++) {
      const s = data[i + j];
      energy += s * s;
    }
    if (energy > bestEnergy) {
      bestEnergy = energy;
      bestOffset = i;
    }
  }

  const minLag = Math.floor(sampleRate / 320);
  const maxLag = Math.floor(sampleRate / 75);
  let bestLag = Math.floor(sampleRate / 150);
  let maxCorr = -1;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let normA = 0;
    let normB = 0;
    const len = windowSize - lag;
    for (let j = 0; j < len; j++) {
      const a = data[bestOffset + j];
      const b = data[bestOffset + j + lag];
      corr += a * b;
      normA += a * a;
      normB += b * b;
    }
    const denom = Math.sqrt(normA * normB) || 1;
    const normalized = corr / denom;
    if (normalized > maxCorr) {
      maxCorr = normalized;
      bestLag = lag;
    }
  }

  const pitchHz = Math.round(sampleRate / Math.max(1, bestLag));
  const timbre =
    pitchHz < 130
      ? 'deep relaxed cool baritone'
      : pitchHz < 175
        ? 'youthful smooth Nairobi Sheng cadence'
        : 'bright energetic upbeat teen male voice';

  return {
    pitchHz,
    styleHint: `${timbre} around ${pitchHz}Hz, crisp conversational emphasis`,
  };
}

function createNoiseBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  color: 'white' | 'pink' | 'brown'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.ceil(durationSec * sampleRate));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const out = buffer.getChannelData(ch);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let lastOut = 0;

    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      if (color === 'white') {
        out[i] = white * 0.5;
      } else if (color === 'pink') {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        out[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
      } else {
        lastOut = (lastOut + 0.02 * white) / 1.02;
        out[i] = lastOut * 2.2;
      }
    }
  }
  return buffer;
}

function applyVoiceDucking(
  gainParam: AudioParam,
  baseVolume: number,
  duckRatio: number,
  totalDuration: number,
  voiceWindows: Array<{ start: number; end: number }>
) {
  gainParam.setValueAtTime(baseVolume, 0);
  for (const w of voiceWindows) {
    const fadeIn = Math.max(0, w.start - 0.08);
    const ducked = baseVolume * duckRatio;
    gainParam.linearRampToValueAtTime(baseVolume, fadeIn);
    gainParam.linearRampToValueAtTime(ducked, w.start + 0.04);
    gainParam.setValueAtTime(ducked, Math.max(w.start + 0.04, w.end - 0.04));
    gainParam.linearRampToValueAtTime(
      baseVolume,
      Math.min(totalDuration, w.end + 0.18)
    );
  }
}

/**
 * Renders a compact 4-bar Afrobeats or Gengetone seamless loop buffer at 24kHz.
 * Looping a 4-bar buffer keeps mobile generation under 40ms with zero CPU freeze.
 */
async function renderMusicLoop(
  preferredRate: number,
  style: 'Afrobeats' | 'Gengetone'
): Promise<AudioBuffer> {
  const bpm = style === 'Gengetone' ? 108 : 102;
  const stepSec = 60 / bpm / 4; // 16th note
  const totalSteps = 64; // 4 bars
  const loopDuration = totalSteps * stepSec;

  const { offline } = createOfflineContext(2, loopDuration, preferredRate);
  const warmFilter = offline.createBiquadFilter();
  warmFilter.type = 'lowpass';
  warmFilter.frequency.value = style === 'Gengetone' ? 1400 : 1150;
  warmFilter.Q.value = 0.7;
  warmFilter.connect(offline.destination);

  const noiseBuf = createNoiseBuffer(offline, 0.08, 'white');

  const chords = [
    [174.61, 207.65, 261.63, 311.13],
    [138.59, 174.61, 207.65, 261.63],
    [155.56, 196.0, 233.08, 293.66],
    [130.81, 155.56, 196.0, 233.08],
  ];
  const bassNotes = [87.31, 69.3, 77.78, 65.41];

  const kickPattern =
    style === 'Gengetone'
      ? [1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0]
      : [1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0];
  const rimPattern =
    style === 'Gengetone'
      ? [0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1]
      : [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0];
  const logDrumPattern =
    style === 'Gengetone'
      ? [1, 0, 1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]
      : [1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0];

  for (let step = 0; step < totalSteps; step++) {
    const t = step * stepSec;
    const stepInBar = step % 16;
    const barIndex = Math.floor(step / 16) % 4;

    if (kickPattern[stepInBar]) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(style === 'Gengetone' ? 115 : 100, t);
      osc.frequency.exponentialRampToValueAtTime(46, t + 0.13);
      g.gain.setValueAtTime(0.55, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(g);
      g.connect(warmFilter);
      osc.start(t);
      osc.stop(t + 0.21);
    }

    if (logDrumPattern[stepInBar]) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = style === 'Gengetone' ? 'triangle' : 'sine';
      const root = bassNotes[barIndex];
      const noteFreq = stepInBar >= 10 ? root * 1.5 : root;
      osc.frequency.setValueAtTime(noteFreq * 1.4, t);
      osc.frequency.exponentialRampToValueAtTime(noteFreq, t + 0.05);
      g.gain.setValueAtTime(0.3, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
      osc.connect(g);
      g.connect(warmFilter);
      osc.start(t);
      osc.stop(t + 0.18);
    }

    if (rimPattern[stepInBar]) {
      const osc = offline.createOscillator();
      const g = offline.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(style === 'Gengetone' ? 760 : 620, t);
      osc.frequency.exponentialRampToValueAtTime(340, t + 0.045);
      g.gain.setValueAtTime(0.17, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      osc.connect(g);
      g.connect(warmFilter);
      osc.start(t);
      osc.stop(t + 0.065);
    }

    if (stepInBar % 2 === 1) {
      const src = offline.createBufferSource();
      src.buffer = noiseBuf;
      const bp = offline.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 3600;
      bp.Q.value = 2;
      const g = offline.createGain();
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
      src.connect(bp);
      bp.connect(g);
      g.connect(warmFilter);
      src.start(t);
      src.stop(t + 0.06);
    }

    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 12) {
      const chord = chords[barIndex];
      for (const freq of chord) {
        const osc = offline.createOscillator();
        const g = offline.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.001, t);
        g.gain.linearRampToValueAtTime(0.06, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
        osc.connect(g);
        g.connect(warmFilter);
        osc.start(t);
        osc.stop(t + 0.38);
      }
    }
  }

  return offline.startRendering();
}

async function renderAmbienceLoop(
  preferredRate: number,
  background: BackgroundId
): Promise<AudioBuffer> {
  const loopDuration = 3.2;
  const { offline } = createOfflineContext(2, loopDuration, preferredRate);

  if (background === 'Street at Night') {
    const rainSrc = offline.createBufferSource();
    rainSrc.buffer = createNoiseBuffer(offline, loopDuration, 'pink');
    const hp = offline.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 1850;
    hp.Q.value = 0.55;
    rainSrc.connect(hp);
    hp.connect(offline.destination);
    rainSrc.start(0);

    const rumbleSrc = offline.createBufferSource();
    rumbleSrc.buffer = createNoiseBuffer(offline, loopDuration, 'brown');
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const rg = offline.createGain();
    rg.gain.value = 0.45;
    rumbleSrc.connect(lp);
    lp.connect(rg);
    rg.connect(offline.destination);
    rumbleSrc.start(0);
  } else if (background === 'Market') {
    const crowdSrc = offline.createBufferSource();
    crowdSrc.buffer = createNoiseBuffer(offline, loopDuration, 'pink');
    const bp = offline.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 640;
    bp.Q.value = 1.1;
    const modGain = offline.createGain();
    modGain.gain.value = 0.78;
    const lfo = offline.createOscillator();
    lfo.frequency.value = 0.625;
    const lfoDepth = offline.createGain();
    lfoDepth.gain.value = 0.22;
    lfo.connect(lfoDepth);
    lfoDepth.connect(modGain.gain);
    crowdSrc.connect(bp);
    bp.connect(modGain);
    modGain.connect(offline.destination);
    crowdSrc.start(0);
    lfo.start(0);
  } else if (background === 'Kitchen') {
    const sizzleSrc = offline.createBufferSource();
    sizzleSrc.buffer = createNoiseBuffer(offline, loopDuration, 'white');
    const hp = offline.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = 4200;
    hp.Q.value = 1.4;
    const sizzleGain = offline.createGain();
    sizzleGain.gain.value = 0.42;
    const lfo = offline.createOscillator();
    lfo.frequency.value = 3.125;
    const lfoDepth = offline.createGain();
    lfoDepth.gain.value = 0.16;
    lfo.connect(lfoDepth);
    lfoDepth.connect(sizzleGain.gain);
    sizzleSrc.connect(hp);
    hp.connect(sizzleGain);
    sizzleGain.connect(offline.destination);
    sizzleSrc.start(0);
    lfo.start(0);

    const potSrc = offline.createBufferSource();
    potSrc.buffer = createNoiseBuffer(offline, loopDuration, 'brown');
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 380;
    const potG = offline.createGain();
    potG.gain.value = 0.35;
    potSrc.connect(lp);
    lp.connect(potG);
    potG.connect(offline.destination);
    potSrc.start(0);
  } else {
    const roomSrc = offline.createBufferSource();
    roomSrc.buffer = createNoiseBuffer(offline, loopDuration, 'brown');
    const lp = offline.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 300;
    roomSrc.connect(lp);
    lp.connect(offline.destination);
    roomSrc.start(0);
  }

  return offline.startRendering();
}

/**
 * Computes a fast 30fps voice energy envelope (Float32Array) directly from segments
 * without spinning up an extra OfflineAudioContext.
 */
export function buildVoiceEnvelope(
  segments: TimelineSegment[],
  totalDuration: number,
  fps = 30
): Float32Array {
  const frames = Math.max(1, Math.ceil(totalDuration * fps) + 2);
  const envelope = new Float32Array(frames);

  for (const seg of segments) {
    if (!seg.audioBuffer) continue;
    const data = seg.audioBuffer.getChannelData(0);
    const sr = seg.audioBuffer.sampleRate;
    const startFrame = Math.max(0, Math.floor(seg.startTime * fps));
    const endFrame = Math.min(frames - 1, Math.ceil(seg.endTime * fps));

    for (let f = startFrame; f <= endFrame; f++) {
      const localSec = f / fps - seg.startTime;
      const center = Math.floor(localSec * sr);
      if (center < 0 || center >= data.length) continue;

      const startIdx = Math.max(0, center - 256);
      const endIdx = Math.min(data.length, center + 256);
      let sum = 0;
      for (let i = startIdx; i < endIdx; i++) {
        sum += data[i] * data[i];
      }
      const rms = Math.sqrt(sum / Math.max(1, endIdx - startIdx));
      envelope[f] = Math.min(1, Math.max(envelope[f], rms * 4.8));
    }
  }
  return envelope;
}

export function sampleVoiceEnvelope(
  envelope: Float32Array | null,
  timeSec: number,
  fps = 30
): number {
  if (!envelope || envelope.length === 0) return 0;
  const idx = Math.floor(timeSec * fps);
  if (idx < 0 || idx >= envelope.length) return 0;
  return envelope[idx];
}

/**
 * Combines character voices + looped Afrobeats/Gengetone beat + background ambience
 * at 24kHz so rendering finishes rapidly even on mobile browsers.
 */
export async function buildMasterMix(
  segments: TimelineSegment[],
  totalDuration: number,
  background: BackgroundId,
  mixSettings: AudioMixSettings
): Promise<{ masterBuffer: AudioBuffer; voiceEnvelope: Float32Array }> {
  const { offline: masterOffline, sampleRate } = createOfflineContext(
    2,
    totalDuration,
    24000
  );

  const voiceWindows = segments.map((s) => ({
    start: s.startTime,
    end: s.endTime,
  }));

  const [musicLoop, ambienceLoop] = await Promise.all([
    renderMusicLoop(sampleRate, mixSettings.musicStyle),
    renderAmbienceLoop(sampleRate, background),
  ]);

  if (mixSettings.musicVolume > 0.005) {
    const musicSrc = masterOffline.createBufferSource();
    musicSrc.buffer = musicLoop;
    musicSrc.loop = true;
    const musicGain = masterOffline.createGain();
    applyVoiceDucking(
      musicGain.gain,
      mixSettings.musicVolume * 0.24, // Keep background music low so voices stay clear
      0.35,
      totalDuration,
      voiceWindows
    );
    musicSrc.connect(musicGain);
    musicGain.connect(masterOffline.destination);
    musicSrc.start(0);
    musicSrc.stop(totalDuration);
  }

  if (mixSettings.ambienceVolume > 0.005) {
    const ambSrc = masterOffline.createBufferSource();
    ambSrc.buffer = ambienceLoop;
    ambSrc.loop = true;
    const ambGain = masterOffline.createGain();
    const baseAmb =
      background === 'Living Room'
        ? mixSettings.ambienceVolume * 0.08
        : mixSettings.ambienceVolume * 0.22;
    applyVoiceDucking(
      ambGain.gain,
      baseAmb,
      0.5,
      totalDuration,
      voiceWindows
    );
    ambSrc.connect(ambGain);
    ambGain.connect(masterOffline.destination);
    ambSrc.start(0);
    ambSrc.stop(totalDuration);
  }

  for (const seg of segments) {
    if (!seg.audioBuffer) continue;
    const vSrc = masterOffline.createBufferSource();
    vSrc.buffer = seg.audioBuffer;
    const vGain = masterOffline.createGain();
    vGain.gain.value = mixSettings.voiceVolume * 1.2;
    vSrc.connect(vGain);
    vGain.connect(masterOffline.destination);
    vSrc.start(seg.startTime);
  }

  const masterBuffer = await masterOffline.startRendering();
  const voiceEnvelope = buildVoiceEnvelope(segments, totalDuration, 30);

  return { masterBuffer, voiceEnvelope };
}
