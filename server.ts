import "dotenv/config";
import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import {
  classifySmartExpression,
  getPoseForSpeakerAndEmotion,
} from "./src/utils/smartExpression.ts";
import type { LineEmotion, PoseVariant, SpeakerRole } from "./src/types.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Dedicated TTS client using v1beta for speechMetadata & speechConfig support
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

interface TtsLineRequest {
  id: string;
  speaker: SpeakerRole;
  text: string;
  needsAudio?: boolean;
}

// Pure vocal identity only (NO fixed emotion — emotion comes from each typed story line!)
const BASE_VOICE_TIMBRE: Record<
  SpeakerRole,
  { voiceName: string; timbre: string }
> = {
  Jesse: {
    voiceName: "Puck",
    timbre:
      "Young Kenyan teenage boy speaking Nairobi Sheng, natural expressive anime dub actor, never robotic",
  },
  Mum: {
    voiceName: "Kore",
    timbre:
      "Older Kenyan mother with warm resonant voice, expressive anime dub actress, never robotic",
  },
  Purity: {
    voiceName: "Zephyr",
    timbre:
      "Kenyan teenage girl with youthful bright voice, expressive anime dub actress, never robotic",
  },
  Narrator: {
    voiceName: "Charon",
    timbre: "Cinematic anime dub storyteller, expressive and clear",
  },
};

async function callTtsModel(
  model: "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts",
  line: TtsLineRequest,
  stylePrompt: string,
  voiceName: string
): Promise<{ id: string; audioBase64: string; mimeType: string }> {
  const response = await ttsAi.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            text: line.text,
            speechMetadata: {
              speaker: line.speaker,
              style: stylePrompt,
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ["AUDIO"],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName },
        },
      },
    },
  });

  const inlineData =
    response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inlineData?.data) {
    throw new Error(`No audio returned for ${line.speaker}`);
  }

  return {
    id: line.id,
    audioBase64: inlineData.data,
    mimeType: inlineData.mimeType || "audio/wav",
  };
}

async function synthesizeLineWithRetry(
  line: TtsLineRequest,
  actingCue: string,
  jesseVoiceHint?: string
): Promise<{ id: string; audioBase64: string; mimeType: string }> {
  const profile = BASE_VOICE_TIMBRE[line.speaker] || BASE_VOICE_TIMBRE.Narrator;
  const stylePrompt =
    line.speaker === "Jesse" && jesseVoiceHint
      ? `${actingCue}. Voice timbre: ${profile.timbre}. Custom sample note: ${jesseVoiceHint}`
      : `${actingCue}. Voice timbre: ${profile.timbre}`;

  try {
    return await callTtsModel(
      "gemini-3.8-flash-lite-tts",
      line,
      stylePrompt,
      profile.voiceName
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    const isQuotaOrRate =
      message.includes("429") ||
      message.includes("RESOURCE_EXHAUSTED") ||
      message.includes("503");
    if (isQuotaOrRate) {
      return await callTtsModel(
        "gemini-3.8-flash-tts",
        line,
        stylePrompt,
        profile.voiceName
      );
    }
    throw err;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/tts", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error:
            "GEMINI_API_KEY is not configured. Please check your Secrets settings.",
        });
      }

      const body = req.body as {
        lines?: TtsLineRequest[];
        jesseVoiceHint?: string;
      };

      const lines = Array.isArray(body?.lines) ? body.lines : [];
      if (lines.length === 0) {
        return res.status(400).json({ error: "No dialogue lines provided." });
      }

      if (lines.length > 16) {
        return res.status(400).json({
          error: "Maximum 16 dialogue lines per scene.",
        });
      }

      const sanitized = lines
        .map((l) => ({
          id: String(l.id || ""),
          speaker: (["Jesse", "Mum", "Purity", "Narrator"].includes(l.speaker)
            ? l.speaker
            : "Narrator") as SpeakerRole,
          text: String(l.text || "").trim().slice(0, 400),
          needsAudio: l.needsAudio !== false,
        }))
        .filter((l) => l.id && l.text.length > 0);

      if (sanitized.length === 0) {
        return res
          .status(400)
          .json({ error: "Dialogue lines cannot be empty." });
      }

      // Smart Story Expression Engine: emotion, pose & voice acting follow the typed words per line!
      const directions: Record<
        string,
        { emotion: LineEmotion; pose: PoseVariant; actingCue: string }
      > = {};
      for (const l of sanitized) {
        const smart = classifySmartExpression(l.text, l.speaker);
        const pose = getPoseForSpeakerAndEmotion(l.speaker, smart.emotion);
        directions[l.id] = {
          emotion: smart.emotion,
          pose,
          actingCue: smart.actingCue,
        };
      }

      const audioLines = sanitized.filter((l) => l.needsAudio);
      const audioMap: Record<string, { audioBase64: string; mimeType: string }> =
        {};

      for (let i = 0; i < audioLines.length; i += 3) {
        const batch = audioLines.slice(i, i + 3);
        const batchResults = await Promise.all(
          batch.map((line) =>
            synthesizeLineWithRetry(
              line,
              directions[line.id]?.actingCue || "",
              body.jesseVoiceHint
            )
          )
        );
        for (const r of batchResults) {
          audioMap[r.id] = {
            audioBase64: r.audioBase64,
            mimeType: r.mimeType,
          };
        }
      }

      const results = sanitized.map((line) => ({
        id: line.id,
        emotion: directions[line.id].emotion,
        pose: directions[line.id].pose,
        audioBase64: audioMap[line.id]?.audioBase64 || null,
        mimeType: audioMap[line.id]?.mimeType || "audio/wav",
      }));

      return res.json({ clips: results });
    } catch (error: unknown) {
      const rawMsg = error instanceof Error ? error.message : String(error);
      let cleanMsg = rawMsg;
      try {
        const parsed = JSON.parse(rawMsg) as {
          error?: { message?: string; code?: number };
        };
        if (parsed?.error?.message) {
          cleanMsg = parsed.error.message.split("\n")[0];
        }
      } catch {
        // Keep rawMsg
      }
      console.error("TTS generation error:", cleanMsg);
      const status =
        rawMsg.includes("API_KEY_INVALID") || rawMsg.includes("403")
          ? 403
          : rawMsg.includes("429") || rawMsg.includes("RESOURCE_EXHAUSTED")
            ? 429
            : 500;
      const userMessage =
        status === 429
          ? "Voice API quota exceeded right now. Check your API billing/quota in Settings > Secrets, or record Jesse's line live with the RECORD button."
          : status === 403
            ? "Gemini API key is invalid or unauthorized. Please check Settings > Secrets."
            : cleanMsg;
      return res.status(status).json({ error: userMessage });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`BiasharaSync Video Maker running on port ${PORT}`);
  });
}

startServer();
