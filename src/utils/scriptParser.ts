import {
  CaptionChunk,
  CharacterId,
  CharacterSelection,
  LineEmotion,
  PoseVariant,
  ScriptLine,
  SpeakerRole,
  VisualShot,
} from '../types';
import { getPoseForSpeakerAndEmotion } from './smartExpression';

export function deriveStoryTitle(rawText: string): string {
  const firstLine = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return '';

  const withoutSpeaker = firstLine.replace(
    /^(Jesse|Mum|Mom|Purity|Narrator)\s*[:\-]\s*/i,
    ''
  ).trim();
  const clean = (withoutSpeaker || firstLine).replace(/[?!.,;:]+$/g, '').trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length <= 5 && clean.length <= 38) {
    return clean;
  }
  const truncated = words.slice(0, 5).join(' ');
  return truncated.length > 38 ? `${truncated.slice(0, 35)}...` : truncated;
}

export function parseStoryScript(
  rawText: string,
  characterSelection: CharacterSelection,
  previousLines: ScriptLine[] = []
): ScriptLine[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const defaultSpeaker: SpeakerRole =
    characterSelection === 'All' ? 'Jesse' : characterSelection;

  return rawLines.map((line, index) => {
    const match = line.match(/^(Jesse|Mum|Mom|Purity|Narrator)\s*[:\-]\s*(.+)$/i);
    let speaker: SpeakerRole = defaultSpeaker;
    let text = line;

    if (match) {
      const prefix = match[1].toLowerCase();
      if (prefix === 'jesse') speaker = 'Jesse';
      else if (prefix === 'mum' || prefix === 'mom') speaker = 'Mum';
      else if (prefix === 'purity') speaker = 'Purity';
      else speaker = 'Narrator';
      text = match[2].trim();
    }

    const prev = previousLines[index];
    const keepRecording =
      prev && prev.speaker === speaker && prev.recordedBlobUrl;

    return {
      id: `line-${index}-${speaker}`,
      speaker,
      text,
      recordedBlobUrl: keepRecording ? prev.recordedBlobUrl : undefined,
      recordedDuration: keepRecording ? prev.recordedDuration : undefined,
    };
  });
}

/**
 * Splits a dialogue line into 3-4 word Toria-style center caption chunks
 * timed proportionally to word character lengths for word-for-word sync.
 */
export function buildCaptionChunks(
  text: string,
  startTime: number,
  endTime: number
): CaptionChunk[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const chunksWords: string[][] = [];
  let i = 0;
  while (i < words.length) {
    const remaining = words.length - i;
    const size = remaining <= 4 ? remaining : remaining === 5 ? 3 : 3;
    chunksWords.push(words.slice(i, i + size));
    i += size;
  }

  const totalChars = chunksWords.reduce(
    (sum, chunk) => sum + chunk.join(' ').length + 2,
    0
  );
  const totalDur = Math.max(0.4, endTime - startTime);
  let cursor = startTime;

  return chunksWords.map((chunkWords, idx) => {
    const chunkText = chunkWords.join(' ');
    const weight = (chunkText.length + 2) / Math.max(1, totalChars);
    const dur =
      idx === chunksWords.length - 1
        ? Math.max(0.25, endTime - cursor)
        : totalDur * weight;
    const chunk: CaptionChunk = {
      text: chunkText,
      startTime: cursor,
      endTime: cursor + dur,
    };
    cursor += dur;
    return chunk;
  });
}

/**
 * Keeps the line's exact smart-expression pose across fast 3-4s camera cuts
 * (varying zoom, focus, reaction shot, and angle — never switching a happy face to an angry face).
 */
export function buildLineShots(params: {
  lineId: string;
  speaker: SpeakerRole;
  pose: PoseVariant;
  emotion: LineEmotion;
  startTime: number;
  endTime: number;
  characterSelection: CharacterSelection;
  lineIndex: number;
}): VisualShot[] {
  const {
    lineId,
    speaker,
    pose,
    emotion,
    startTime,
    endTime,
    characterSelection,
    lineIndex,
  } = params;

  const duration = Math.max(0.5, endTime - startTime);
  const maxShotDuration = 3.2; // Fast Toria cuts every ~3s
  const numShots = Math.max(1, Math.ceil(duration / maxShotDuration));
  const shotDur = duration / numShots;

  const reactionMap: Record<CharacterId, CharacterId> = {
    Mum: 'Jesse',
    Jesse: 'Mum',
    Purity: 'Jesse',
  };

  // Reaction character matches the mood of the scene naturally (happy -> happy, angry -> scared, etc.)
  const getReactionPose = (reactor: CharacterId, mood: LineEmotion): PoseVariant => {
    if (mood === 'happy' || mood === 'laughing') {
      return getPoseForSpeakerAndEmotion(reactor, mood);
    }
    if (mood === 'angry') {
      return getPoseForSpeakerAndEmotion(reactor, 'scared');
    }
    if (mood === 'sad' || mood === 'scared') {
      return getPoseForSpeakerAndEmotion(reactor, 'sad');
    }
    return getPoseForSpeakerAndEmotion(reactor, 'shocked');
  };

  const shots: VisualShot[] = [];
  for (let s = 0; s < numShots; s++) {
    const sStart = startTime + s * shotDur;
    const sEnd = s === numShots - 1 ? endTime : sStart + shotDur;

    const charKey: CharacterId = speaker === 'Narrator' ? 'Jesse' : speaker;

    const isAngryOrShocked = emotion === 'angry' || emotion === 'shocked';
    const zoomBase = s % 2 === 0 ? 1.08 : 1.26;
    const zoomTarget = s % 2 === 0 ? 1.32 : 1.52;

    const reactor: CharacterId | null =
      characterSelection === 'All' && s % 2 === 1
        ? reactionMap[charKey]
        : null;

    const reactionPose: PoseVariant | null = reactor
      ? getReactionPose(reactor, emotion)
      : null;

    shots.push({
      id: `${lineId}-shot-${s}`,
      speaker,
      pose, // Locked strictly to the line's emotion pose!
      emotion,
      startTime: sStart,
      endTime: sEnd,
      zoomStart: zoomBase + (lineIndex % 2) * 0.04,
      zoomEnd: zoomTarget + (lineIndex % 2) * 0.04,
      focusY: s % 2 === 0 ? 0.34 : 0.27,
      shakeIntensity:
        emotion === 'angry'
          ? s === 0
            ? 1.0
            : 0.7
          : emotion === 'scared'
            ? 0.45
            : isAngryOrShocked
              ? 0.55
              : 0,
      mirrorX: s % 2 === 1 && emotion !== 'happy', // Preserve waving direction on happy cut
      showReactionCharacter: reactor,
      reactionPose,
    });
  }

  return shots;
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
