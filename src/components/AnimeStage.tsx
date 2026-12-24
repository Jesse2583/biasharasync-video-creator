import React, { useEffect, useRef } from 'react';
import {
  Download,
  Image as ImageIcon,
  Pause,
  Play,
  RotateCcw,
  Video,
} from 'lucide-react';
import { BACKGROUND_ASSETS } from '../constants/assets';
import {
  BackgroundId,
  CharacterSelection,
  PoseVariant,
  ScriptLine,
  SpeakerRole,
  TimelineSegment,
  VisualShot,
} from '../types';
import { sampleVoiceEnvelope } from '../utils/audioEngine';
import { renderAnimeSceneFrame } from '../utils/sceneRenderer';
import { buildCaptionChunks, formatTimecode } from '../utils/scriptParser';
import {
  classifySmartExpression,
  getPoseForSpeakerAndEmotion,
} from '../utils/smartExpression';

interface AnimeStageProps {
  storyVersion: number;
  storyTitle: string;
  backgroundId: BackgroundId;
  backgroundImages: Partial<Record<BackgroundId, HTMLImageElement>>;
  characterSelection: CharacterSelection;
  poseCanvases: Partial<Record<PoseVariant, HTMLCanvasElement>>;
  scriptLines: ScriptLine[];
  segments: TimelineSegment[];
  voiceEnvelope: Float32Array | null;
  totalDuration: number;
  currentTimeRef: React.MutableRefObject<number>;
  isPlaying: boolean;
  isGenerating: boolean;
  isExportingVideo: boolean;
  exportProgressRef: React.MutableRefObject<number>;
  hasGeneratedVideo: boolean;
  audioNeedsTap?: boolean;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  stageSectionRef: React.RefObject<HTMLElement | null>;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  onReplay: () => void;
  onUnlockAudio?: () => void;
  onDownloadImage: () => void;
  onDownloadVideo: () => void;
}

export const AnimeStage: React.FC<AnimeStageProps> = ({
  storyVersion,
  storyTitle,
  backgroundId,
  backgroundImages,
  characterSelection,
  poseCanvases,
  scriptLines,
  segments,
  voiceEnvelope,
  totalDuration,
  currentTimeRef,
  isPlaying,
  isGenerating,
  isExportingVideo,
  exportProgressRef,
  hasGeneratedVideo,
  audioNeedsTap,
  canvasRef,
  stageSectionRef,
  onTogglePlay,
  onSeek,
  onReplay,
  onUnlockAudio,
  onDownloadImage,
  onDownloadVideo,
}) => {
  const idleStartRef = useRef<number>(performance.now());
  const timeTextRef = useRef<HTMLSpanElement | null>(null);
  const scrubberRef = useRef<HTMLInputElement | null>(null);
  const exportLabelRef = useRef<HTMLParagraphElement | null>(null);
  const exportBarRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    storyVersion,
    backgroundId,
    backgroundImages,
    characterSelection,
    poseCanvases,
    scriptLines,
    segments,
    voiceEnvelope,
    totalDuration,
    isPlaying,
    isGenerating,
    isExportingVideo,
    hasGeneratedVideo,
  });

  stateRef.current = {
    storyVersion,
    backgroundId,
    backgroundImages,
    characterSelection,
    poseCanvases,
    scriptLines,
    segments,
    voiceEnvelope,
    totalDuration,
    isPlaying,
    isGenerating,
    isExportingVideo,
    hasGeneratedVideo,
  };

  useEffect(() => {
    let mounted = true;
    let rafId = 0;
    let lastDrawMs = 0;
    let lastUiSyncMs = 0;
    const frameInterval = 1000 / 30;

    const loop = (now: number) => {
      if (!mounted) return;
      rafId = requestAnimationFrame(loop);

      if (now - lastDrawMs < frameInterval) {
        return;
      }
      lastDrawMs = now;

      const s = stateRef.current;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Empty black canvas whenever generating a new story OR when story box has been cleared
      const isClearedEmpty =
        !s.hasGeneratedVideo &&
        s.segments.length === 0 &&
        s.scriptLines.length === 0;

      if (s.isGenerating || isClearedEmpty) {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (timeTextRef.current) {
          timeTextRef.current.textContent = '00:00.0';
        }
        if (scrubberRef.current) {
          scrubberRef.current.value = '0';
        }
        return;
      }

      const timeDriven = s.isPlaying || s.isExportingVideo;
      const playbackTime = currentTimeRef.current;
      const animTime = timeDriven
        ? playbackTime
        : (now - idleStartRef.current) / 1000;

      const activeSegment = s.segments.find(
        (seg) => playbackTime >= seg.startTime && playbackTime <= seg.endTime
      );

      let activeShot: VisualShot | null = null;
      let displayCaption = '';
      let displaySpeaker: SpeakerRole | null = null;

      if (s.hasGeneratedVideo && s.segments.length > 0) {
        if (activeSegment) {
          displaySpeaker = activeSegment.speaker;
          activeShot =
            activeSegment.shots.find(
              (sh) => playbackTime >= sh.startTime && playbackTime <= sh.endTime
            ) || activeSegment.shots[0] || null;

          const chunk = activeSegment.captionChunks.find(
            (c) => playbackTime >= c.startTime && playbackTime <= c.endTime
          );
          displayCaption =
            chunk?.text ||
            activeSegment.captionChunks[activeSegment.captionChunks.length - 1]
              ?.text ||
            activeSegment.text;
        } else {
          const refSeg =
            playbackTime > 0
              ? s.segments[s.segments.length - 1]
              : s.segments[0];
          displaySpeaker = refSeg.speaker;
          activeShot =
            playbackTime > 0
              ? refSeg.shots[refSeg.shots.length - 1] || null
              : refSeg.shots[0] || null;
          displayCaption =
            playbackTime > 0
              ? refSeg.captionChunks[refSeg.captionChunks.length - 1]?.text ||
                refSeg.text
              : refSeg.captionChunks[0]?.text || refSeg.text;
        }
      } else {
        // Live story-box truth preview before Generate is pressed
        const previewLine =
          s.characterSelection !== 'All'
            ? s.scriptLines.find((l) => l.speaker === s.characterSelection) ||
              s.scriptLines[0]
            : s.scriptLines[0];

        displaySpeaker =
          previewLine?.speaker ||
          (s.characterSelection === 'All' ? 'Jesse' : s.characterSelection);

        const previewText = previewLine?.text || '';
        const smart = classifySmartExpression(previewText, displaySpeaker);
        const previewPose = getPoseForSpeakerAndEmotion(
          displaySpeaker,
          smart.emotion
        );

        activeShot = {
          id: `live-preview-${s.storyVersion}`,
          speaker: displaySpeaker,
          pose: previewPose,
          emotion: smart.emotion,
          startTime: 0,
          endTime: 3,
          zoomStart: 1.05,
          zoomEnd: 1.12,
          focusY: 0.34,
          shakeIntensity: smart.emotion === 'angry' ? 0.5 : 0,
          showReactionCharacter: null,
          reactionPose: null,
        };

        const previewChunks = previewLine
          ? buildCaptionChunks(previewLine.text, 0, 3)
          : [];
        displayCaption = previewChunks[0]?.text || '';
      }

      const voiceEnergy = timeDriven
        ? sampleVoiceEnvelope(s.voiceEnvelope, playbackTime, 30)
        : 0;

      renderAnimeSceneFrame({
        ctx,
        width: canvas.width,
        height: canvas.height,
        timeSec: animTime,
        backgroundId: s.backgroundId,
        backgroundImage: s.backgroundImages[s.backgroundId] || null,
        characterSelection: s.characterSelection,
        poseCanvases: s.poseCanvases,
        activeShot,
        activeSpeaker: displaySpeaker,
        captionText: displayCaption,
        voiceEnergy,
        rainIntensity: BACKGROUND_ASSETS[s.backgroundId].rainIntensity,
        isPlaying: timeDriven,
      });

      if (now - lastUiSyncMs >= 80) {
        lastUiSyncMs = now;
        if (timeTextRef.current) {
          timeTextRef.current.textContent = formatTimecode(playbackTime);
        }
        if (scrubberRef.current && s.totalDuration > 0) {
          scrubberRef.current.value = String(
            Math.min(playbackTime, s.totalDuration)
          );
        }
        if (s.isExportingVideo) {
          const pct = Math.round(exportProgressRef.current * 100);
          if (exportLabelRef.current) {
            exportLabelRef.current.textContent = `Exporting 9:16 Video · ${pct}%`;
          }
          if (exportBarRef.current) {
            exportBarRef.current.style.width = `${pct}%`;
          }
        }
      }
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      mounted = false;
      cancelAnimationFrame(rafId);
    };
  }, [canvasRef, currentTimeRef, exportProgressRef]);

  const effectiveDuration = Math.max(totalDuration, 1);
  const isClearedEmpty =
    !isGenerating &&
    !hasGeneratedVideo &&
    segments.length === 0 &&
    scriptLines.length === 0;

  return (
    <section
      ref={stageSectionRef}
      className="w-full max-w-[400px] mx-auto rounded-2xl bg-[#110D24] border border-violet-500/30 overflow-hidden shadow-2xl shadow-violet-950/60"
    >
      {/* Dynamic Story Title Bar on Top of Video */}
      <div className="px-3.5 py-2.5 bg-[#0D0A1D] border-b border-violet-500/20 flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-white truncate">
          {isGenerating
            ? 'Making New Story...'
            : hasGeneratedVideo && storyTitle
              ? storyTitle
              : scriptLines.length > 0 && storyTitle
                ? `Draft: ${storyTitle}`
                : 'New Story (Empty)'}
        </span>
        {storyVersion > 0 && hasGeneratedVideo && (
          <span className="text-[11px] font-mono-tabular text-blue-300 shrink-0">
            v.{String(storyVersion).slice(-5)}
          </span>
        )}
      </div>

      {/* Big Vertical 9:16 Anime Video Screen */}
      <div className="relative aspect-[9/16] w-full bg-black">
        <canvas
          ref={canvasRef}
          width={540}
          height={960}
          className="w-full h-full object-contain block"
        />

        {audioNeedsTap && isPlaying && !isGenerating && onUnlockAudio && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onUnlockAudio();
            }}
            className="absolute top-3 left-3 z-10 min-h-[40px] px-3 py-1.5 rounded-xl bg-violet-600/90 border border-blue-300/60 text-white text-xs font-semibold shadow-lg cursor-pointer select-none"
          >
            Tap for Sound
          </button>
        )}

        {isClearedEmpty && (
          <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-2 p-6 text-center z-10">
            <p className="text-base font-semibold text-slate-200">
              Empty Story Screen
            </p>
            <p className="text-xs text-slate-400 max-w-[230px]">
              Type your new story in the box, then press Generate Anime.
            </p>
          </div>
        )}

        {isGenerating && (
          <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-3 p-5 text-center z-20">
            <div className="w-12 h-12 rounded-full border-3 border-blue-400 border-t-violet-500 animate-spin" />
            <p className="text-base font-semibold text-white">
              Making your new story...
            </p>
            <p className="text-xs text-violet-200/80 max-w-[240px]">
              Creating brand new expressions, voices &amp; 9:16 scenes
            </p>
          </div>
        )}

        {isExportingVideo && (
          <div className="absolute inset-0 bg-black/92 flex flex-col items-center justify-center gap-3 p-6 text-center z-20">
            <Video className="w-8 h-8 text-blue-400 animate-pulse" />
            <p
              ref={exportLabelRef}
              className="text-sm font-semibold text-white"
            >
              Exporting 9:16 Video · 0%
            </p>
            <div className="w-48 h-2 rounded-full bg-violet-950 overflow-hidden">
              <div
                ref={exportBarRef}
                className="h-full bg-gradient-to-r from-violet-500 to-blue-500 transition-all duration-100"
                style={{ width: '0%' }}
              />
            </div>
            <p className="text-xs text-slate-300">
              Recording vertical video, voices, rain &amp; music
            </p>
          </div>
        )}
      </div>

      {/* Play, Pause, Replay & Download Controls Under the Video */}
      <div className="p-3 space-y-3 border-t border-violet-500/15 bg-[#0D0A1D]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onTogglePlay();
            }}
            disabled={!hasGeneratedVideo || isGenerating || isExportingVideo}
            aria-label={isPlaying ? 'Pause video' : 'Play video'}
            className="min-h-[44px] px-3.5 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-blue-600 text-white text-xs font-semibold disabled:opacity-40 hover:brightness-110 active:scale-[0.97] transition-transform shrink-0 cursor-pointer select-none"
          >
            {isPlaying ? (
              <>
                <Pause className="w-4 h-4" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onReplay();
            }}
            disabled={!hasGeneratedVideo || isGenerating || isExportingVideo}
            aria-label="Replay video"
            className="min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-xl bg-[#181333] border border-violet-500/25 text-slate-200 text-xs font-medium disabled:opacity-40 hover:border-blue-400/50 active:scale-[0.97] transition-transform shrink-0 cursor-pointer select-none"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Replay</span>
          </button>

          <div className="flex-1 flex flex-col gap-1 min-w-0">
            <input
              ref={scrubberRef}
              type="range"
              min={0}
              max={effectiveDuration}
              step={0.05}
              defaultValue={0}
              disabled={!hasGeneratedVideo || isExportingVideo}
              onChange={(e) => onSeek(Number(e.target.value))}
              aria-label="Video timeline"
              className="w-full accent-violet-500 cursor-pointer h-2 bg-violet-950 rounded-lg"
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono-tabular">
              <span ref={timeTextRef}>00:00.0</span>
              <span>{formatTimecode(totalDuration)}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onDownloadVideo();
            }}
            disabled={!hasGeneratedVideo || isGenerating || isExportingVideo}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-blue-600/25 border border-blue-400/50 text-blue-100 text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-600/35 active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer disabled:opacity-40 select-none"
          >
            <Download className="w-4 h-4 text-blue-300 shrink-0" />
            <span>Download Video</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              onDownloadImage();
            }}
            disabled={!hasGeneratedVideo || isGenerating || isExportingVideo}
            className="min-h-[44px] px-3 py-2 rounded-xl bg-[#181333] border border-violet-500/30 text-slate-100 text-xs sm:text-sm font-medium flex items-center justify-center gap-1.5 hover:border-blue-400/60 hover:bg-[#1E1840] active:scale-[0.98] transition-transform whitespace-nowrap cursor-pointer disabled:opacity-45 select-none"
          >
            <ImageIcon className="w-4 h-4 text-violet-300 shrink-0" />
            <span>Download Image</span>
          </button>
        </div>
      </div>
    </section>
  );
};
