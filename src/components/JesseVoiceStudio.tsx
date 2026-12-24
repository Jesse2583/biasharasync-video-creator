import React, { useEffect, useRef, useState } from 'react';
import { Mic, Play, Square, Trash2, Volume2 } from 'lucide-react';
import { DEFAULT_JESSE_SAMPLE_PHRASE } from '../constants/assets';
import { JesseVoiceProfile, ScriptLine } from '../types';
import {
  analyzeVoiceSample,
  decodeUrlToAudioBuffer,
  getAudioContext,
} from '../utils/audioEngine';

interface JesseVoiceStudioProps {
  jesseProfile: JesseVoiceProfile;
  scriptLines: ScriptLine[];
  onUpdateJesseProfile: (profile: JesseVoiceProfile) => void;
  onAttachRecordedLine: (
    targetLineId: string | 'NEW_JESSE_LINE',
    blobUrl: string,
    duration: number,
    transcriptText?: string
  ) => void;
  onClearRecordedLine: (lineId: string) => void;
}

export const JesseVoiceStudio: React.FC<JesseVoiceStudioProps> = ({
  jesseProfile,
  scriptLines,
  onUpdateJesseProfile,
  onAttachRecordedLine,
  onClearRecordedLine,
}) => {
  const [recordingMode, setRecordingMode] = useState<
    null | 'sample' | string
  >(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [newLineDraft, setNewLineDraft] = useState('');

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordStartRef = useRef<number>(0);
  const levelRafRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micBarRef = useRef<HTMLDivElement | null>(null);
  const isStartingRef = useRef<boolean>(false);

  const jesseLines = scriptLines.filter((l) => l.speaker === 'Jesse');

  useEffect(() => {
    return () => {
      if (levelRafRef.current) cancelAnimationFrame(levelRafRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const stopRecording = () => {
    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== 'inactive'
    ) {
      mediaRecorderRef.current.stop();
    }
    if (levelRafRef.current) {
      cancelAnimationFrame(levelRafRef.current);
      levelRafRef.current = null;
    }
    if (micBarRef.current) {
      micBarRef.current.style.width = '8%';
    }
  };

  const startRecording = async (target: 'sample' | string) => {
    if (isStartingRef.current || recordingMode !== null) return;
    isStartingRef.current = true;
    setMicError(null);

    if (!navigator.mediaDevices?.getUserMedia) {
      setMicError('Microphone recording is not supported on this browser.');
      isStartingRef.current = false;
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      const ctx = getAudioContext();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);
      analyserRef.current = analyser;

      const mimeCandidates = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
      ];
      const supportedMime = mimeCandidates.find((m) =>
        MediaRecorder.isTypeSupported(m)
      );

      const recorder = supportedMime
        ? new MediaRecorder(stream, { mimeType: supportedMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recordStartRef.current = performance.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const elapsedSec = Math.max(
          0.4,
          (performance.now() - recordStartRef.current) / 1000
        );
        const blob = new Blob(chunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const blobUrl = URL.createObjectURL(blob);

        try {
          const decodeCtx = getAudioContext();
          const buf = await decodeUrlToAudioBuffer(decodeCtx, blobUrl);
          const actualDuration = buf.duration || elapsedSec;

          if (target === 'sample') {
            const analysis = analyzeVoiceSample(buf);
            onUpdateJesseProfile({
              ...jesseProfile,
              sampleAudioUrl: blobUrl,
              pitchHz: analysis.pitchHz,
              styleHint: analysis.styleHint,
              calibratedAt: new Date().toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              }),
            });
          } else {
            onAttachRecordedLine(
              target,
              blobUrl,
              actualDuration,
              target === 'NEW_JESSE_LINE' ? newLineDraft : undefined
            );
            if (target === 'NEW_JESSE_LINE') {
              setNewLineDraft('');
            }
          }
          decodeCtx.close().catch(() => {});
        } catch {
          if (target !== 'sample') {
            onAttachRecordedLine(
              target,
              blobUrl,
              elapsedSec,
              target === 'NEW_JESSE_LINE' ? newLineDraft : undefined
            );
          }
        }

        setRecordingMode(null);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(100);
      setRecordingMode(target);

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const tickLevel = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteTimeDomainData(freqData);
        let peak = 0;
        for (let i = 0; i < freqData.length; i++) {
          const v = Math.abs(freqData[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        if (micBarRef.current) {
          micBarRef.current.style.width = `${Math.max(8, Math.min(100, Math.round(peak * 250)))}%`;
        }
        levelRafRef.current = requestAnimationFrame(tickLevel);
      };
      levelRafRef.current = requestAnimationFrame(tickLevel);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Microphone permission denied.';
      setMicError(msg);
      setRecordingMode(null);
    } finally {
      isStartingRef.current = false;
    }
  };

  const playAudioPreview = (url: string) => {
    const audio = new Audio(url);
    audio.play().catch(() => {});
  };

  return (
    <section className="rounded-2xl bg-[#110D24] border border-blue-500/25 p-4 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-white">
            Jesse Voice Studio
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Real voice sample style · Young, cool, Nairobi Sheng, a bit surprised
          </p>
        </div>
        {jesseProfile.pitchHz && (
          <span className="text-xs text-blue-300 font-mono-tabular shrink-0">
            {jesseProfile.pitchHz} Hz
          </span>
        )}
      </div>

      {/* Sample Voice Style Reference & Calibration */}
      <div className="rounded-xl bg-[#171230] border border-violet-500/20 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-blue-300">
            Jesse Reference Sample
          </span>
          <span className="text-xs text-slate-400">
            {jesseProfile.calibratedAt
              ? `Updated ${jesseProfile.calibratedAt}`
              : 'Active style preset'}
          </span>
        </div>

        <p className="text-xs text-slate-200 italic">
          &ldquo;{DEFAULT_JESSE_SAMPLE_PHRASE}&rdquo;
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {recordingMode === 'sample' ? (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Sample</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startRecording('sample')}
              disabled={recordingMode !== null}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-blue-600/25 border border-blue-400/40 text-blue-100 text-xs font-medium flex items-center gap-2 hover:bg-blue-600/35 disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4 text-blue-300" />
              <span>Record Reference Sample</span>
            </button>
          )}

          {jesseProfile.sampleAudioUrl && (
            <button
              type="button"
              onClick={() => playAudioPreview(jesseProfile.sampleAudioUrl!)}
              className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#201942] border border-violet-500/25 text-slate-200 text-xs font-medium flex items-center gap-1.5 hover:border-blue-400/50 cursor-pointer whitespace-nowrap"
            >
              <Volume2 className="w-4 h-4 text-violet-300" />
              <span>Hear Sample</span>
            </button>
          )}
        </div>
      </div>

      {/* Live RECORD button for new Jesse lines */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-200">
            Record New Jesse Line Live
          </span>
          <span className="text-xs text-slate-400">
            Uses your real mic directly
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={newLineDraft}
            onChange={(e) => setNewLineDraft(e.target.value)}
            placeholder="Optional caption for live take (e.g. Mum, 450?!)"
            className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl bg-[#0B081A] border border-violet-500/25 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-400"
          />

          {recordingMode === 'NEW_JESSE_LINE' ? (
            <button
              type="button"
              onClick={stopRecording}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 text-white text-sm font-semibold flex items-center justify-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Square className="w-4 h-4 fill-current" />
              <span>Stop &amp; Add Line</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => startRecording('NEW_JESSE_LINE')}
              disabled={recordingMode !== null}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-violet-600 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] disabled:opacity-45 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Mic className="w-4 h-4" />
              <span>RECORD</span>
            </button>
          )}
        </div>

        {recordingMode !== null && (
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-rose-950/40 border border-rose-500/35">
            <span className="text-xs font-medium text-rose-200 shrink-0">
              Recording mic
            </span>
            <div className="flex-1 h-2 rounded-full bg-rose-950 overflow-hidden">
              <div
                ref={micBarRef}
                className="h-full bg-gradient-to-r from-rose-500 to-blue-400 transition-all duration-75"
                style={{ width: '8%' }}
              />
            </div>
          </div>
        )}

        {micError && (
          <p className="text-xs text-rose-300 bg-rose-950/40 border border-rose-500/30 rounded-xl px-3 py-2">
            {micError}
          </p>
        )}
      </div>

      {/* Per-line Jesse voice slots */}
      {jesseLines.length > 0 && (
        <div className="space-y-2 pt-1 border-t border-violet-500/15">
          <p className="text-xs font-medium text-slate-300">
            Jesse Lines in Your Story ({jesseLines.length})
          </p>
          <div className="space-y-2">
            {jesseLines.map((line) => (
              <div
                key={line.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-[#16112E] border border-violet-500/15 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-white truncate">{line.text}</p>
                  <p className="text-[11px] text-slate-400">
                    {line.recordedBlobUrl
                      ? `Live recording (${(line.recordedDuration || 0).toFixed(1)}s)`
                      : 'Jesse Sheng voice style'}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {line.recordedBlobUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => playAudioPreview(line.recordedBlobUrl!)}
                        aria-label="Play recorded Jesse line"
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-blue-500/20 text-blue-200 hover:bg-blue-500/30 cursor-pointer"
                      >
                        <Play className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onClearRecordedLine(line.id)}
                        aria-label="Remove recorded voice"
                        className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}

                  {recordingMode === line.id ? (
                    <button
                      type="button"
                      onClick={stopRecording}
                      className="min-h-[40px] px-3 rounded-lg bg-rose-600 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => startRecording(line.id)}
                      disabled={recordingMode !== null}
                      className="min-h-[40px] px-3 rounded-lg bg-[#211A45] border border-blue-400/30 text-blue-100 text-xs font-medium flex items-center gap-1.5 hover:border-blue-400/60 disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      <Mic className="w-3.5 h-3.5 text-rose-400" />
                      <span>{line.recordedBlobUrl ? 'Re-record' : 'Record'}</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
