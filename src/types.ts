export type CharacterId = 'Jesse' | 'Mum' | 'Purity';
export type CharacterSelection = CharacterId | 'All';
export type BackgroundId = 'Market' | 'Kitchen' | 'Street at Night' | 'Living Room';
export type SpeakerRole = CharacterId | 'Narrator';

export type PoseVariant =
  | 'Jesse_happy'
  | 'Jesse_laughing'
  | 'Jesse_angry'
  | 'Jesse_begging'
  | 'Jesse_shocked'
  | 'Jesse_cool'
  | 'Mum_happy'
  | 'Mum_laughing'
  | 'Mum_sad'
  | 'Mum_shouting'
  | 'Mum_stern'
  | 'Mum_warm'
  | 'Purity_playful'
  | 'Purity_crying'
  | 'Purity_dramatic';

export type LineEmotion =
  | 'happy'
  | 'angry'
  | 'scared'
  | 'sad'
  | 'laughing'
  | 'shocked';

export interface ScriptLine {
  id: string;
  speaker: SpeakerRole;
  text: string;
  recordedBlobUrl?: string;
  recordedDuration?: number;
}

export interface CaptionChunk {
  text: string;
  startTime: number;
  endTime: number;
}

export interface VisualShot {
  id: string;
  speaker: SpeakerRole;
  pose: PoseVariant;
  emotion: LineEmotion;
  startTime: number;
  endTime: number;
  zoomStart: number;
  zoomEnd: number;
  focusY: number;
  shakeIntensity: number;
  mirrorX?: boolean;
  showReactionCharacter: CharacterId | null;
  reactionPose: PoseVariant | null;
}

export interface TimelineSegment {
  lineId: string;
  speaker: SpeakerRole;
  text: string;
  emotion: LineEmotion;
  pose: PoseVariant;
  startTime: number;
  endTime: number;
  duration: number;
  audioBuffer: AudioBuffer | null;
  sourceType: 'recorded' | 'ai';
  captionChunks: CaptionChunk[];
  shots: VisualShot[];
}

export interface JesseVoiceProfile {
  samplePhrase: string;
  sampleAudioUrl: string | null;
  pitchHz: number | null;
  styleHint: string;
  calibratedAt: string | null;
}

export interface AudioMixSettings {
  musicVolume: number;
  ambienceVolume: number;
  voiceVolume: number;
  musicStyle: 'Afrobeats' | 'Gengetone';
}
