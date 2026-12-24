import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  Film,
  Music2,
  Sliders,
  Sparkles,
  Trash2,
  Users,
  Volume2,
} from 'lucide-react';
import { AnimeStage } from './components/AnimeStage';
import { JesseVoiceStudio } from './components/JesseVoiceStudio';
import {
  BACKGROUND_ASSETS,
  CHARACTER_ASSETS,
  DEFAULT_JESSE_SAMPLE_PHRASE,
  POSE_ASSETS,
  STORY_PRESETS,
} from './constants/assets';
import {
  AudioMixSettings,
  BackgroundId,
  CharacterId,
  CharacterSelection,
  JesseVoiceProfile,
  LineEmotion,
  PoseVariant,
  ScriptLine,
  TimelineSegment,
} from './types';
import {
  buildMasterMix,
  decodeBase64AudioToBuffer,
  decodeUrlToAudioBuffer,
  getAudioContext,
} from './utils/audioEngine';
import { loadChromaKeyedCharacter } from './utils/chromaKey';
import {
  buildCaptionChunks,
  buildLineShots,
  deriveStoryTitle,
  parseStoryScript,
} from './utils/scriptParser';
import {
  classifySmartExpression,
  getPoseForSpeakerAndEmotion,
} from './utils/smartExpression';

const CHARACTER_LIST: CharacterId[] = ['Jesse', 'Mum', 'Purity'];
const BACKGROUND_LIST: BackgroundId[] = [
  'Market',
  'Kitchen',
  'Street at Night',
  'Living Room',
];
const ALL_POSES = Object.keys(POSE_ASSETS) as PoseVariant[];

export default function App() {
  const [storyText, setStoryText] = useState<string>(STORY_PRESETS[0].script);
  const [characterSelection, setCharacterSelection] =
    useState<CharacterSelection>('All');
  const [backgroundId, setBackgroundId] = useState<BackgroundId>('Kitchen');

  const [recordedClips, setRecordedClips] = useState<
    Record<string, { url: string; duration: number; text: string }>
  >({});

  const [jesseProfile, setJesseProfile] = useState<JesseVoiceProfile>({
    samplePhrase: DEFAULT_JESSE_SAMPLE_PHRASE,
    sampleAudioUrl: null,
    pitchHz: null,
    styleHint:
      'Young Kenyan teenage boy speaking authentic Nairobi Sheng, expressive and natural',
    calibratedAt: null,
  });

  const [mixSettings, setMixSettings] = useState<AudioMixSettings>({
    musicVolume: 0.35,
    ambienceVolume: 0.48,
    voiceVolume: 1.0,
    musicStyle: 'Afrobeats',
  });

  // Visual assets (15 chroma-keyed Demon Slayer poses + background photos)
  const [poseCanvases, setPoseCanvases] = useState<
    Partial<Record<PoseVariant, HTMLCanvasElement>>
  >({});
  const [characterThumbUrls, setCharacterThumbUrls] = useState<
    Partial<Record<CharacterId, string>>
  >({});
  const [backgroundImages, setBackgroundImages] = useState<
    Partial<Record<BackgroundId, HTMLImageElement>>
  >({});

  // Generated timeline & audio state (keyed strictly by storyVersion = Date.now())
  const [storyVersion, setStoryVersion] = useState<number>(0);
  const [generatedStoryTitle, setGeneratedStoryTitle] = useState<string>('');
  const [segments, setSegments] = useState<TimelineSegment[]>([]);
  const [masterBuffer, setMasterBuffer] = useState<AudioBuffer | null>(null);
  const [voiceEnvelope, setVoiceEnvelope] = useState<Float32Array | null>(null);
  const [totalDuration, setTotalDuration] = useState<number>(0);
  const [hasGeneratedVideo, setHasGeneratedVideo] = useState<boolean>(false);

  // Playback & export state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [isExportingVideo, setIsExportingVideo] = useState<boolean>(false);
  const [audioNeedsTap, setAudioNeedsTap] = useState<boolean>(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const storyTextRef = useRef<string>(storyText);
  storyTextRef.current = storyText;
  const lastStoryVersionRef = useRef<number>(0);

  const currentTimeRef = useRef<number>(0);
  const exportProgressRef = useRef<number>(0);

  const isGeneratingLockRef = useRef<boolean>(false);
  const isExportingLockRef = useRef<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageSectionRef = useRef<HTMLElement | null>(null);
  const storySectionRef = useRef<HTMLElement | null>(null);
  const castSectionRef = useRef<HTMLElement | null>(null);
  const soundSectionRef = useRef<HTMLDivElement | null>(null);

  const playbackCtxRef = useRef<AudioContext | null>(null);
  const playbackSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const playbackStartCtxTimeRef = useRef<number>(0);
  const playbackRafRef = useRef<number | null>(null);

  const scriptLines: ScriptLine[] = useMemo(() => {
    const parsed = parseStoryScript(storyText, characterSelection);
    return parsed.map((line) => {
      const rec = recordedClips[line.id];
      return rec && rec.text === line.text
        ? {
            ...line,
            recordedBlobUrl: rec.url,
            recordedDuration: rec.duration,
          }
        : line;
    });
  }, [storyText, characterSelection, recordedClips]);

  // Live smart-expression read per line so users see each face & voice mood immediately
  const smartLinePreviews = useMemo(() => {
    return scriptLines.map((line) => {
      const smart = classifySmartExpression(line.text, line.speaker);
      const pose = getPoseForSpeakerAndEmotion(line.speaker, smart.emotion);
      return {
        id: line.id,
        speaker: line.speaker,
        emotion: smart.emotion,
        label: smart.label,
        poseLabel: POSE_ASSETS[pose].label,
      };
    });
  }, [scriptLines]);

  // Load & chroma-key all 15 character poses sequentially with yields so mobile UI stays fast
  useEffect(() => {
    let active = true;

    const loadAllAssets = async () => {
      BACKGROUND_LIST.forEach((bgId) => {
        const url = BACKGROUND_ASSETS[bgId].imageUrl;
        if (!url) return;
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (active) {
            setBackgroundImages((prev) => ({ ...prev, [bgId]: img }));
          }
        };
        img.src = url;
      });

      const priorityFirst: PoseVariant[] = [
        'Mum_happy',
        'Jesse_happy',
        'Purity_playful',
        'Mum_laughing',
        'Jesse_laughing',
        'Mum_sad',
        'Jesse_angry',
        'Mum_shouting',
        'Jesse_begging',
        'Purity_crying',
        ...ALL_POSES.filter(
          (p) =>
            ![
              'Mum_happy',
              'Jesse_happy',
              'Purity_playful',
              'Mum_laughing',
              'Jesse_laughing',
              'Mum_sad',
              'Jesse_angry',
              'Mum_shouting',
              'Jesse_begging',
              'Purity_crying',
            ].includes(p)
        ),
      ];

      for (const poseKey of priorityFirst) {
        if (!active) break;
        const meta = POSE_ASSETS[poseKey];
        try {
          const { canvas, thumbUrl } = await loadChromaKeyedCharacter(
            meta.imageUrl
          );
          if (active) {
            setPoseCanvases((prev) => ({ ...prev, [poseKey]: canvas }));
            if (CHARACTER_ASSETS[meta.character].defaultPose === poseKey) {
              setCharacterThumbUrls((prev) => ({
                ...prev,
                [meta.character]: thumbUrl,
              }));
            }
          }
        } catch {
          // Graceful fallback
        }
        await new Promise((r) => setTimeout(r, 15));
      }
    };

    loadAllAssets();
    return () => {
      active = false;
    };
  }, []);

  const ensurePlaybackAudioCtx = useCallback((): AudioContext => {
    if (
      !playbackCtxRef.current ||
      playbackCtxRef.current.state === 'closed'
    ) {
      playbackCtxRef.current = getAudioContext();
    }
    const ctx = playbackCtxRef.current;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Synchronously unlock WebAudio inside user gesture so mobile Safari/Chrome stays unlocked across async fetch
    try {
      const silentBuf = ctx.createBuffer(1, 1, 22050);
      const silentSrc = ctx.createBufferSource();
      silentSrc.buffer = silentBuf;
      silentSrc.connect(ctx.destination);
      silentSrc.start(0);
    } catch {
      // Ignore unlock failures
    }
    return ctx;
  }, []);

  const stopPlayback = useCallback(() => {
    if (playbackRafRef.current !== null) {
      cancelAnimationFrame(playbackRafRef.current);
      playbackRafRef.current = null;
    }
    if (playbackSourceRef.current) {
      try {
        playbackSourceRef.current.stop();
      } catch {
        // Ignore
      }
      playbackSourceRef.current.disconnect();
      playbackSourceRef.current = null;
    }
    setIsPlaying(false);
  }, []);

  useEffect(() => {
    return () => {
      stopPlayback();
      if (
        playbackCtxRef.current &&
        playbackCtxRef.current.state !== 'closed'
      ) {
        playbackCtxRef.current.close().catch(() => {});
      }
    };
  }, [stopPlayback]);

  const clearCanvasToBlack = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, []);

  const startPlaybackFrom = useCallback(
    async (
      offsetSec: number,
      bufferOverride?: AudioBuffer,
      durationOverride?: number,
      expectedVersion?: number
    ) => {
      const buf = bufferOverride || masterBuffer;
      const dur = durationOverride ?? totalDuration;
      if (!buf || dur <= 0) return;

      stopPlayback();

      const ctx = ensurePlaybackAudioCtx();
      if (ctx.state === 'suspended') {
        await Promise.race([
          ctx.resume().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
      }

      // Abort if cleared or superseded by a newer storyVersion
      if (
        expectedVersion !== undefined &&
        lastStoryVersionRef.current !== expectedVersion
      ) {
        return;
      }

      const audioRunning = ctx.state === 'running';
      setAudioNeedsTap(!audioRunning);

      const clampedOffset = Math.max(
        0,
        Math.min(offsetSec, Math.max(0, dur - 0.05))
      );
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);

      playbackSourceRef.current = src;
      playbackStartCtxTimeRef.current = ctx.currentTime - clampedOffset;
      currentTimeRef.current = clampedOffset;

      const wallStartMs = performance.now();
      const initialCtxTime = ctx.currentTime;

      src.start(0, clampedOffset);
      setIsPlaying(true);

      const tick = () => {
        const activeCtx = playbackCtxRef.current;
        const wallElapsed = clampedOffset + (performance.now() - wallStartMs) / 1000;
        const useAudioClock =
          activeCtx &&
          activeCtx.state === 'running' &&
          activeCtx.currentTime > initialCtxTime + 0.02;
        const elapsed = useAudioClock
          ? activeCtx.currentTime - playbackStartCtxTimeRef.current
          : wallElapsed;

        if (elapsed >= dur) {
          currentTimeRef.current = dur;
          stopPlayback();
          return;
        }
        currentTimeRef.current = elapsed;
        playbackRafRef.current = requestAnimationFrame(tick);
      };
      playbackRafRef.current = requestAnimationFrame(tick);
    },
    [masterBuffer, totalDuration, stopPlayback, ensurePlaybackAudioCtx]
  );

  const handleUnlockAudio = useCallback(() => {
    if (!hasGeneratedVideo || !masterBuffer || totalDuration <= 0) return;
    setAudioNeedsTap(false);
    startPlaybackFrom(currentTimeRef.current, masterBuffer, totalDuration);
  }, [hasGeneratedVideo, masterBuffer, totalDuration, startPlaybackFrom]);

  const handleTogglePlay = useCallback(() => {
    if (
      !hasGeneratedVideo ||
      isGeneratingLockRef.current ||
      isExportingLockRef.current
    ) {
      return;
    }
    if (isPlaying) {
      stopPlayback();
    } else {
      const resumeAt =
        currentTimeRef.current >= totalDuration - 0.1
          ? 0
          : currentTimeRef.current;
      startPlaybackFrom(resumeAt);
    }
  }, [
    hasGeneratedVideo,
    isPlaying,
    stopPlayback,
    totalDuration,
    startPlaybackFrom,
  ]);

  const handleSeek = useCallback(
    (time: number) => {
      currentTimeRef.current = time;
      if (isPlaying) {
        startPlaybackFrom(time);
      }
    },
    [isPlaying, startPlaybackFrom]
  );

  const handleReplay = useCallback(() => {
    if (
      !hasGeneratedVideo ||
      isGeneratingLockRef.current ||
      isExportingLockRef.current
    ) {
      return;
    }
    currentTimeRef.current = 0;
    startPlaybackFrom(0);
  }, [hasGeneratedVideo, startPlaybackFrom]);

  const handleAttachRecordedLine = (
    targetLineId: string | 'NEW_JESSE_LINE',
    blobUrl: string,
    duration: number,
    transcriptText?: string
  ) => {
    if (targetLineId === 'NEW_JESSE_LINE') {
      const cleanLine =
        transcriptText && transcriptText.trim().length > 0
          ? transcriptText.trim()
          : 'Mum please, eggs are 450 bob!';
      const nextText = storyText.trim()
        ? `${storyText.trim()}\nJesse: ${cleanLine}`
        : `Jesse: ${cleanLine}`;
      const nextParsed = parseStoryScript(nextText, characterSelection);
      const addedLine = nextParsed[nextParsed.length - 1];
      setStoryText(nextText);
      if (addedLine) {
        setRecordedClips((prev) => ({
          ...prev,
          [addedLine.id]: { url: blobUrl, duration, text: addedLine.text },
        }));
      }
      return;
    }

    const matchingLine = scriptLines.find((l) => l.id === targetLineId);
    setRecordedClips((prev) => ({
      ...prev,
      [targetLineId]: {
        url: blobUrl,
        duration,
        text: matchingLine?.text || '',
      },
    }));
  };

  const handleClearRecordedLine = (lineId: string) => {
    setRecordedClips((prev) => {
      const copy = { ...prev };
      delete copy[lineId];
      return copy;
    });
  };

  const wipeOldVideoCompletely = useCallback(() => {
    stopPlayback();
    setHasGeneratedVideo(false);
    setSegments([]);
    setMasterBuffer(null);
    setVoiceEnvelope(null);
    setTotalDuration(0);
    setGeneratedStoryTitle('');
    setAudioNeedsTap(false);
    currentTimeRef.current = 0;
    clearCanvasToBlack();
  }, [stopPlayback, clearCanvasToBlack]);

  const handleClearNewStory = () => {
    if (isExportingLockRef.current) return;
    const cancelVersion = Date.now();
    lastStoryVersionRef.current =
      cancelVersion > lastStoryVersionRef.current
        ? cancelVersion
        : lastStoryVersionRef.current + 1;
    isGeneratingLockRef.current = false;
    setIsGenerating(false);

    storyTextRef.current = '';
    setStoryText('');
    setRecordedClips({});
    setStoryVersion(0);
    wipeOldVideoCompletely();
    setErrorBanner(null);
  };

  const handleStoryTextChange = (nextValue: string) => {
    storyTextRef.current = nextValue;
    setStoryText(nextValue);
    if (isPlaying || hasGeneratedVideo || segments.length > 0 || generatedStoryTitle) {
      wipeOldVideoCompletely();
    }
    if (nextValue.trim().length === 0) {
      setStoryVersion(0);
    }
    setErrorBanner(null);
  };

  const handleInsertSpeakerTag = (speaker: CharacterId) => {
    const trimmed = storyTextRef.current.trimEnd();
    const prefix = trimmed.length === 0 ? `${speaker}: ` : `\n${speaker}: `;
    handleStoryTextChange(`${trimmed}${prefix}`);
  };

  const handleApplyPreset = (presetIndex: number) => {
    if (isGeneratingLockRef.current || isExportingLockRef.current) return;
    const preset = STORY_PRESETS[presetIndex];
    if (!preset) return;
    wipeOldVideoCompletely();
    setRecordedClips({});
    storyTextRef.current = preset.script;
    setStoryText(preset.script);
    setCharacterSelection(preset.characters);
    setBackgroundId(preset.background);
    setStoryVersion(0);
    setErrorBanner(null);
  };

  const remixTimerRef = useRef<number | null>(null);
  const remixExistingSegments = useCallback(
    (nextMix: AudioMixSettings, nextBg: BackgroundId) => {
      if (!hasGeneratedVideo || segments.length === 0 || totalDuration <= 0) {
        return;
      }
      if (remixTimerRef.current !== null) {
        window.clearTimeout(remixTimerRef.current);
      }
      remixTimerRef.current = window.setTimeout(async () => {
        try {
          const { masterBuffer: nextMaster, voiceEnvelope: nextEnv } =
            await buildMasterMix(segments, totalDuration, nextBg, nextMix);
          setMasterBuffer(nextMaster);
          setVoiceEnvelope(nextEnv);
        } catch {
          // Non-blocking
        }
      }, 140);
    },
    [hasGeneratedVideo, segments, totalDuration]
  );

  const handleGenerateAnime = async () => {
    if (isGeneratingLockRef.current || isExportingLockRef.current) return;

    setErrorBanner(null);

    // Story Box is the ONLY truth — read synchronously from latest ref
    const activeBoxScript = storyTextRef.current;
    const freshParsed = parseStoryScript(activeBoxScript, characterSelection).map(
      (line) => {
        const rec = recordedClips[line.id];
        return rec && rec.text === line.text
          ? {
              ...line,
              recordedBlobUrl: rec.url,
              recordedDuration: rec.duration,
            }
          : line;
      }
    );

    if (freshParsed.length === 0) {
      setErrorBanner('Please type your story in the Story Box first.');
      return;
    }

    const decodeCtx = ensurePlaybackAudioCtx();

    // Mint strictly new storyVersion = Date.now()
    const rawNow = Date.now();
    const newStoryVersion =
      rawNow > lastStoryVersionRef.current
        ? rawNow
        : lastStoryVersionRef.current + 1;
    lastStoryVersionRef.current = newStoryVersion;

    // FIRST DELETE the old video completely and paint black screen before loading!
    isGeneratingLockRef.current = true;
    wipeOldVideoCompletely();
    setStoryVersion(newStoryVersion);
    setIsGenerating(true);

    stageSectionRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
    requestAnimationFrame(() => {
      stageSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    });

    try {
      const res = await fetch('/api/tts', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storyVersion: newStoryVersion,
          lines: freshParsed.map((l) => ({
            id: l.id,
            speaker: l.speaker,
            text: l.text,
            needsAudio: !l.recordedBlobUrl,
          })),
          jesseVoiceHint: jesseProfile.styleHint,
        }),
      });

      if (lastStoryVersionRef.current !== newStoryVersion) return;

      const payload = (await res.json()) as {
        clips?: Array<{
          id: string;
          emotion: LineEmotion;
          pose: PoseVariant;
          audioBase64: string | null;
          mimeType: string;
        }>;
        error?: string;
      };

      if (!res.ok) {
        throw new Error(
          payload.error || 'Failed to generate anime scene voices.'
        );
      }

      const clipById: Record<
        string,
        {
          emotion: LineEmotion;
          pose: PoseVariant;
          audioBase64: string | null;
        }
      > = {};
      for (const clip of payload.clips || []) {
        clipById[clip.id] = {
          emotion: clip.emotion,
          pose: clip.pose,
          audioBase64: clip.audioBase64,
        };
      }

      // Build 100% NEW timeline from current Story Box lines only
      let cursor = 0.25;
      const builtSegments: TimelineSegment[] = [];

      for (let i = 0; i < freshParsed.length; i++) {
        if (lastStoryVersionRef.current !== newStoryVersion) return;

        const line = freshParsed[i];
        const directed = clipById[line.id];
        let buf: AudioBuffer | null = null;
        let sourceType: TimelineSegment['sourceType'] = 'ai';

        if (line.recordedBlobUrl) {
          buf = await decodeUrlToAudioBuffer(decodeCtx, line.recordedBlobUrl);
          sourceType = 'recorded';
        } else if (directed?.audioBase64) {
          buf = await decodeBase64AudioToBuffer(
            decodeCtx,
            directed.audioBase64
          );
          sourceType = 'ai';
        }

        const dur = buf ? Math.max(0.8, buf.duration) : 2.5;
        const segStart = cursor;
        const segEnd = cursor + dur;

        const localSmart = classifySmartExpression(line.text, line.speaker);
        const emotion: LineEmotion = directed?.emotion || localSmart.emotion;
        const pose: PoseVariant =
          directed?.pose || getPoseForSpeakerAndEmotion(line.speaker, emotion);

        const captionChunks = buildCaptionChunks(line.text, segStart, segEnd);
        const shots = buildLineShots({
          lineId: `${newStoryVersion}-${line.id}`,
          speaker: line.speaker,
          pose,
          emotion,
          startTime: segStart,
          endTime: segEnd,
          characterSelection,
          lineIndex: i,
        });

        builtSegments.push({
          lineId: `${newStoryVersion}-${line.id}`,
          speaker: line.speaker,
          text: line.text,
          emotion,
          pose,
          startTime: segStart,
          endTime: segEnd,
          duration: dur,
          audioBuffer: buf,
          sourceType,
          captionChunks,
          shots,
        });

        cursor = segEnd + 0.18;
      }

      if (lastStoryVersionRef.current !== newStoryVersion) return;

      const finalDuration = Math.max(3.0, cursor + 0.5);
      const { masterBuffer: master, voiceEnvelope: env } =
        await buildMasterMix(
          builtSegments,
          finalDuration,
          backgroundId,
          mixSettings
        );

      if (lastStoryVersionRef.current !== newStoryVersion) return;

      const newTitle = deriveStoryTitle(activeBoxScript) || 'New Story';
      setGeneratedStoryTitle(newTitle);
      setSegments(builtSegments);
      setMasterBuffer(master);
      setVoiceEnvelope(env);
      setTotalDuration(finalDuration);
      setHasGeneratedVideo(true);
      currentTimeRef.current = 0;

      await startPlaybackFrom(0, master, finalDuration, newStoryVersion);
    } catch (err) {
      if (lastStoryVersionRef.current !== newStoryVersion) return;
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not generate anime scene right now.';
      setErrorBanner(msg);
    } finally {
      if (lastStoryVersionRef.current === newStoryVersion) {
        isGeneratingLockRef.current = false;
        setIsGenerating(false);
      }
    }
  };

  const handleDownloadImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = url;
    link.download = `biasharasync-9x16-${backgroundId.toLowerCase().replace(/\s+/g, '-')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadVideo = async () => {
    if (
      isExportingLockRef.current ||
      isGeneratingLockRef.current ||
      !hasGeneratedVideo ||
      !masterBuffer ||
      !canvasRef.current
    ) {
      return;
    }

    isExportingLockRef.current = true;
    stopPlayback();
    setErrorBanner(null);
    exportProgressRef.current = 0;
    setIsExportingVideo(true);

    let exportCtx: AudioContext | null = null;
    try {
      const canvas = canvasRef.current;
      const canvasStream = canvas.captureStream(30);

      exportCtx = getAudioContext();
      if (exportCtx.state === 'suspended') {
        await exportCtx.resume();
      }
      const dest = exportCtx.createMediaStreamDestination();
      const audioSrc = exportCtx.createBufferSource();
      audioSrc.buffer = masterBuffer;
      audioSrc.connect(dest);

      const combinedStream = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...dest.stream.getAudioTracks(),
      ]);

      const mimeCandidates = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ];
      const mimeType =
        mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';

      const recorder = mimeType
        ? new MediaRecorder(combinedStream, {
            mimeType,
            videoBitsPerSecond: 3_200_000,
          })
        : new MediaRecorder(combinedStream);

      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      const recordingDone = new Promise<Blob>((resolve) => {
        recorder.onstop = () => {
          const extType = mimeType.includes('mp4') ? 'video/mp4' : 'video/webm';
          resolve(new Blob(chunks, { type: extType }));
        };
      });

      recorder.start(250);
      audioSrc.start(0);

      const startWall = performance.now();
      const targetMs = totalDuration * 1000;

      await new Promise<void>((resolve) => {
        const stepFrame = () => {
          const elapsedSec = (performance.now() - startWall) / 1000;
          currentTimeRef.current = Math.min(elapsedSec, totalDuration);
          exportProgressRef.current = Math.min(
            1,
            (elapsedSec * 1000) / targetMs
          );

          if (elapsedSec >= totalDuration) {
            resolve();
            return;
          }
          requestAnimationFrame(stepFrame);
        };
        requestAnimationFrame(stepFrame);
      });

      try {
        audioSrc.stop();
      } catch {
        // Ignore
      }
      recorder.stop();
      const videoBlob = await recordingDone;

      const ext = videoBlob.type.includes('mp4') ? 'mp4' : 'webm';
      const downloadUrl = URL.createObjectURL(videoBlob);
      const a = document.createElement('a');
      a.href = downloadUrl;
      a.download = `biasharasync-9x16-${backgroundId.toLowerCase().replace(/\s+/g, '-')}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(downloadUrl), 4000);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Video export failed on this device.';
      setErrorBanner(msg);
    } finally {
      if (exportCtx && exportCtx.state !== 'closed') {
        exportCtx.close().catch(() => {});
      }
      isExportingLockRef.current = false;
      setIsExportingVideo(false);
      exportProgressRef.current = 0;
    }
  };

  const scrollToSection = (ref: React.RefObject<HTMLElement | null>) => {
    ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="min-h-screen bg-[#080614] text-slate-100 flex flex-col">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#0B081B]/95 backdrop-blur-md border-b border-violet-500/20 px-4 lg:px-8 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-violet-600 to-blue-600 flex items-center justify-center shrink-0">
            <Clapperboard className="w-4 h-4 text-white" />
          </div>
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
            BiasharaSync Video Maker
          </span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm text-slate-300">
          <button
            type="button"
            onClick={() => scrollToSection(stageSectionRef)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            9:16 Player
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(storySectionRef)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Story
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(castSectionRef)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Characters
          </button>
          <button
            type="button"
            onClick={() => scrollToSection(soundSectionRef)}
            className="hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Voice &amp; Sound
          </button>
        </nav>

        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            handleGenerateAnime();
          }}
          disabled={isGenerating || isExportingVideo}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs sm:text-sm font-semibold hover:brightness-110 active:scale-[0.98] disabled:opacity-50 transition-transform whitespace-nowrap shrink-0 cursor-pointer select-none"
        >
          {isGenerating ? 'Generating...' : 'Generate Anime'}
        </button>
      </header>

      {/* Main Responsive Studio */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 lg:px-8 py-5 pb-12 space-y-6">
        {errorBanner && (
          <div className="rounded-xl bg-rose-950/50 border border-rose-500/40 px-4 py-3 text-sm text-rose-200 flex items-center justify-between gap-3">
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-semibold text-rose-100 underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Layout: Big Centered 9:16 Vertical Video Player + Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Center/Left Focal Video Screen (9:16 Vertical) */}
          <div className="lg:col-span-5 flex flex-col items-center space-y-4">
            <AnimeStage
              key={storyVersion}
              storyVersion={storyVersion}
              storyTitle={
                hasGeneratedVideo
                  ? generatedStoryTitle
                  : deriveStoryTitle(storyText)
              }
              backgroundId={backgroundId}
              backgroundImages={backgroundImages}
              characterSelection={characterSelection}
              poseCanvases={poseCanvases}
              scriptLines={scriptLines}
              segments={segments}
              voiceEnvelope={voiceEnvelope}
              totalDuration={totalDuration}
              currentTimeRef={currentTimeRef}
              isPlaying={isPlaying}
              isGenerating={isGenerating}
              isExportingVideo={isExportingVideo}
              exportProgressRef={exportProgressRef}
              hasGeneratedVideo={hasGeneratedVideo}
              audioNeedsTap={audioNeedsTap}
              canvasRef={canvasRef}
              stageSectionRef={stageSectionRef}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onReplay={handleReplay}
              onUnlockAudio={handleUnlockAudio}
              onDownloadImage={handleDownloadImage}
              onDownloadVideo={handleDownloadVideo}
            />
          </div>

          {/* Right/Bottom Studio Controls */}
          <div className="lg:col-span-7 space-y-5">
            {/* 1. Story Script Text Box */}
            <section
              ref={storySectionRef}
              className="rounded-2xl bg-[#110D24] border border-violet-500/20 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="text-base font-semibold text-white">
                    1. Type Your Story (Plays Word for Word)
                  </h2>
                  <span className="text-xs text-slate-400 font-mono-tabular">
                    {scriptLines.length}{' '}
                    {scriptLines.length === 1 ? 'line' : 'lines'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    handleClearNewStory();
                  }}
                  disabled={isExportingVideo}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-[0.98] text-white text-xs font-bold tracking-wide flex items-center gap-1.5 shadow-md shadow-rose-950/50 transition-transform cursor-pointer whitespace-nowrap select-none disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 shrink-0" />
                  <span>CLEAR + NEW STORY</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                {STORY_PRESETS.map((preset, idx) => (
                  <button
                    key={preset.title}
                    type="button"
                    onClick={() => handleApplyPreset(idx)}
                    className="min-h-[40px] px-3 py-1.5 rounded-lg bg-[#181333] border border-violet-500/20 text-xs text-slate-200 hover:border-blue-400/50 hover:text-white active:scale-[0.98] transition-transform whitespace-nowrap shrink-0 cursor-pointer select-none"
                  >
                    {preset.title}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs text-slate-400 shrink-0">Add line:</span>
                {CHARACTER_LIST.map((char) => (
                  <button
                    key={char}
                    type="button"
                    onClick={() => handleInsertSpeakerTag(char)}
                    className="min-h-[40px] px-3 py-1 rounded-lg bg-[#1A1438] border border-blue-500/25 text-xs font-medium text-blue-200 hover:border-blue-400/60 active:scale-[0.98] cursor-pointer whitespace-nowrap select-none"
                  >
                    + {char}:
                  </button>
                ))}
              </div>

              <textarea
                value={storyText}
                onChange={(e) => handleStoryTextChange(e.target.value)}
                rows={4}
                placeholder={'Mum: Hallo, how are you this morning?\nJesse: Haha thank you Mum!\nMum: Wait... where is my money?!'}
                className="w-full rounded-xl bg-[#090717] border border-violet-500/30 p-3.5 text-sm sm:text-base text-white placeholder:text-slate-500 leading-relaxed focus:outline-none focus:border-blue-400 resize-y"
              />

              {smartLinePreviews.length > 0 && (
                <div className="rounded-xl bg-[#090717]/90 border border-violet-500/20 divide-y divide-violet-500/15">
                  {smartLinePreviews.map((item, idx) => (
                    <div
                      key={item.id}
                      className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="text-slate-200 font-medium truncate">
                        {idx + 1}. {item.speaker}
                      </span>
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          item.emotion === 'happy' || item.emotion === 'laughing'
                            ? 'text-amber-300'
                            : item.emotion === 'angry'
                              ? 'text-rose-400'
                              : item.emotion === 'shocked'
                                ? 'text-violet-300'
                                : 'text-blue-300'
                        }`}
                      >
                        {item.label} · {item.poseLabel}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Primary Generate Anime CTA */}
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                handleGenerateAnime();
              }}
              disabled={isGenerating || isExportingVideo}
              className="w-full min-h-[54px] px-6 py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 via-indigo-600 to-blue-600 text-white text-base font-semibold flex items-center justify-center gap-2.5 shadow-xl shadow-violet-900/40 hover:brightness-110 active:scale-[0.98] disabled:opacity-50 transition-transform cursor-pointer select-none"
            >
              {isGenerating ? (
                <>
                  <Sparkles className="w-5 h-5 animate-spin" />
                  <span>Generating Anime Scene...</span>
                </>
              ) : (
                <>
                  <Film className="w-5 h-5" />
                  <span>Generate Anime</span>
                </>
              )}
            </button>

            {/* 2. Character Selector */}
            <section
              ref={castSectionRef}
              className="rounded-2xl bg-[#110D24] border border-violet-500/20 p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-white">
                  2. Pick Characters
                </h2>
                <button
                  type="button"
                  onClick={() => setCharacterSelection('All')}
                  className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer whitespace-nowrap select-none ${
                    characterSelection === 'All'
                      ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                      : 'bg-[#181333] border border-violet-500/25 text-slate-200 hover:border-blue-400/50'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>All 3 Characters</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {CHARACTER_LIST.map((charId) => {
                  const char = CHARACTER_ASSETS[charId];
                  const isSelected =
                    characterSelection === charId ||
                    characterSelection === 'All';

                  return (
                    <button
                      key={charId}
                      type="button"
                      onClick={() => setCharacterSelection(charId)}
                      className={`text-left rounded-xl overflow-hidden border active:scale-[0.98] transition-transform cursor-pointer flex flex-col select-none ${
                        characterSelection === charId
                          ? 'border-blue-400 bg-[#1B153B] ring-1 ring-blue-400/60'
                          : isSelected
                            ? 'border-violet-500/45 bg-[#16112E]'
                            : 'border-violet-500/15 bg-[#0D0A1D] opacity-65 hover:opacity-100'
                      }`}
                    >
                      <div className="aspect-[3/4] w-full bg-gradient-to-b from-[#1e1647] via-[#130e30] to-[#090717] overflow-hidden relative">
                        {characterThumbUrls[charId] ? (
                          <img
                            src={characterThumbUrls[charId]}
                            alt={`${char.name} - ${char.role}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-top"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-xs text-violet-300/70">
                            {char.name}
                          </div>
                        )}
                        <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#0B081B] to-transparent" />
                      </div>
                      <div className="p-2.5 space-y-0.5">
                        <p className="text-sm font-semibold text-white truncate">
                          {char.name}
                        </p>
                        <p className="text-[11px] text-slate-300 leading-tight line-clamp-2">
                          {char.role}
                        </p>
                        <p className="text-[10px] text-blue-300 pt-0.5 truncate">
                          {char.voiceLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 3. Background Selector */}
            <section className="rounded-2xl bg-[#110D24] border border-violet-500/20 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-white">
                  3. Pick Background
                </h2>
                <span className="text-xs text-blue-300">
                  Nairobi Night · Neon · Rain
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {BACKGROUND_LIST.map((bgId) => {
                  const bg = BACKGROUND_ASSETS[bgId];
                  const active = backgroundId === bgId;

                  return (
                    <button
                      key={bgId}
                      type="button"
                      onClick={() => {
                        setBackgroundId(bgId);
                        remixExistingSegments(mixSettings, bgId);
                      }}
                      className={`text-left rounded-xl overflow-hidden border active:scale-[0.98] transition-transform cursor-pointer select-none ${
                        active
                          ? 'border-blue-400 bg-[#1B153B] ring-1 ring-blue-400/60'
                          : 'border-violet-500/20 bg-[#0D0A1D] hover:border-violet-400/45'
                      }`}
                    >
                      <div className="aspect-video w-full bg-[#090717] overflow-hidden relative">
                        {bg.imageUrl ? (
                          <img
                            src={bg.imageUrl}
                            alt={`${bg.label} Nairobi night anime background`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-br from-[#161038] via-[#1f1652] to-[#0a081d] flex items-center justify-center p-3 relative overflow-hidden">
                            <div className="w-3/4 h-3/5 border-2 border-violet-400/40 bg-gradient-to-b from-blue-950/70 to-violet-950/70 rounded flex items-end justify-around p-1">
                              <div className="w-2 h-5 bg-violet-400/40" />
                              <div className="w-2.5 h-8 bg-blue-400/50" />
                              <div className="w-2 h-6 bg-violet-300/40" />
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="p-2.5">
                        <p className="text-sm font-semibold text-white truncate">
                          {bg.label}
                        </p>
                        <p className="text-[11px] text-slate-300 truncate">
                          {bg.ambienceLabel}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* 4. Soundtrack & Jesse Voice Studio */}
            <div ref={soundSectionRef} className="space-y-5">
              <section className="rounded-2xl bg-[#110D24] border border-violet-500/20 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Music2 className="w-4 h-4 text-violet-400" />
                    <h2 className="text-base font-semibold text-white">
                      Soundtrack &amp; Scene Audio
                    </h2>
                  </div>

                  <div className="flex items-center gap-1 p-1 rounded-xl bg-[#0A0817] border border-violet-500/20">
                    {(['Afrobeats', 'Gengetone'] as const).map((style) => (
                      <button
                        key={style}
                        type="button"
                        onClick={() => {
                          const next = { ...mixSettings, musicStyle: style };
                          setMixSettings(next);
                          remixExistingSegments(next, backgroundId);
                        }}
                        className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer select-none ${
                          mixSettings.musicStyle === style
                            ? 'bg-gradient-to-r from-violet-600 to-blue-600 text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        {style}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Sliders className="w-3.5 h-3.5 text-blue-400" />
                        Low {mixSettings.musicStyle} Beat
                      </span>
                      <span className="font-mono-tabular text-slate-400">
                        {Math.round(mixSettings.musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={mixSettings.musicVolume}
                      onChange={(e) => {
                        const next = {
                          ...mixSettings,
                          musicVolume: Number(e.target.value),
                        };
                        setMixSettings(next);
                        remixExistingSegments(next, backgroundId);
                      }}
                      className="w-full accent-violet-500 cursor-pointer"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <Volume2 className="w-3.5 h-3.5 text-violet-400" />
                        {backgroundId}:{' '}
                        {BACKGROUND_ASSETS[backgroundId].ambienceLabel}
                      </span>
                      <span className="font-mono-tabular text-slate-400">
                        {Math.round(mixSettings.ambienceVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={mixSettings.ambienceVolume}
                      onChange={(e) => {
                        const next = {
                          ...mixSettings,
                          ambienceVolume: Number(e.target.value),
                        };
                        setMixSettings(next);
                        remixExistingSegments(next, backgroundId);
                      }}
                      className="w-full accent-blue-500 cursor-pointer"
                    />
                  </label>
                </div>
              </section>

              <JesseVoiceStudio
                jesseProfile={jesseProfile}
                scriptLines={scriptLines}
                onUpdateJesseProfile={setJesseProfile}
                onAttachRecordedLine={handleAttachRecordedLine}
                onClearRecordedLine={handleClearRecordedLine}
              />
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
