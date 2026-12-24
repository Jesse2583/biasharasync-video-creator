import { CHARACTER_ASSETS, POSE_ASSETS } from '../constants/assets';
import {
  BackgroundId,
  CharacterId,
  CharacterSelection,
  LineEmotion,
  PoseVariant,
  SpeakerRole,
  VisualShot,
} from '../types';

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  backgroundId: BackgroundId;
  backgroundImage: HTMLImageElement | null;
  characterSelection: CharacterSelection;
  poseCanvases: Partial<Record<PoseVariant, HTMLCanvasElement>>;
  activeShot: VisualShot | null;
  activeSpeaker: SpeakerRole | null;
  captionText: string;
  voiceEnergy: number; // 0..1
  rainIntensity: number; // 0..1
  isPlaying: boolean;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

const RAIN_POOL: RainDrop[] = Array.from({ length: 110 }, (_, i) => {
  const s1 = Math.sin(i * 12.9898) * 43758.5453;
  const s2 = Math.sin(i * 78.233) * 43758.5453;
  const s3 = Math.sin(i * 39.425) * 43758.5453;
  const r1 = s1 - Math.floor(s1);
  const r2 = s2 - Math.floor(s2);
  const r3 = s3 - Math.floor(s3);
  return {
    x: r1,
    y: r2,
    len: 20 + r3 * 30,
    speed: 0.85 + r2 * 0.9,
    alpha: 0.2 + r3 * 0.3,
  };
});

interface CrowdWalker {
  baseX: number;
  speed: number;
  dir: 1 | -1;
  scale: number;
  phase: number;
  tint: string;
}

const MARKET_CROWD: CrowdWalker[] = [
  { baseX: 0.12, speed: 0.05, dir: 1, scale: 0.92, phase: 0.2, tint: '#161136' },
  { baseX: 0.42, speed: 0.042, dir: -1, scale: 0.84, phase: 1.7, tint: '#1e1647' },
  { baseX: 0.72, speed: 0.056, dir: 1, scale: 0.88, phase: 3.1, tint: '#141030' },
  { baseX: 0.9, speed: 0.044, dir: -1, scale: 0.9, phase: 4.5, tint: '#1a143d' },
];

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const dx = x + (w - dw) / 2;
  const dy = y + (h - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

function drawLivingRoomBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number
) {
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
  wallGrad.addColorStop(0, '#110c28');
  wallGrad.addColorStop(0.65, '#1d1442');
  wallGrad.addColorStop(1, '#080614');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, h);

  const winX = w * 0.1;
  const winY = h * 0.08;
  const winW = w * 0.8;
  const winH = h * 0.38;

  ctx.save();
  ctx.beginPath();
  ctx.rect(winX, winY, winW, winH);
  ctx.clip();

  const skyGrad = ctx.createLinearGradient(winX, winY, winX, winY + winH);
  skyGrad.addColorStop(0, '#070a24');
  skyGrad.addColorStop(0.6, '#1c154a');
  skyGrad.addColorStop(1, '#2d1a5e');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(winX, winY, winW, winH);

  const towers = [
    { x: 0.04, tw: 0.12, th: 0.5, color: '#0d0c28' },
    { x: 0.19, tw: 0.14, th: 0.65, color: '#111036' },
    { x: 0.39, tw: 0.13, th: 0.78, color: '#151242' },
    { x: 0.58, tw: 0.14, th: 0.58, color: '#100f33' },
    { x: 0.77, tw: 0.16, th: 0.68, color: '#14123d' },
  ];

  for (const t of towers) {
    const bx = winX + t.x * winW;
    const bw = t.tw * winW;
    const bh = t.th * winH;
    const by = winY + winH - bh;
    ctx.fillStyle = t.color;
    ctx.fillRect(bx, by, bw, bh);

    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 3; col++) {
        if ((row + col + Math.floor(t.x * 10)) % 3 === 0) continue;
        const twinkle =
          0.4 + 0.35 * Math.sin(timeSec * 2.2 + row * 1.4 + col * 2);
        ctx.fillStyle =
          (row + col) % 2 === 0
            ? `rgba(96, 165, 250, ${twinkle})`
            : `rgba(192, 132, 252, ${twinkle})`;
        ctx.fillRect(
          bx + 6 + col * (bw * 0.28),
          by + 12 + row * 18,
          bw * 0.16,
          6
        );
      }
    }
  }

  ctx.strokeStyle = 'rgba(147, 197, 253, 0.45)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 36; i++) {
    const d = RAIN_POOL[i];
    const rx = winX + ((d.x + timeSec * 0.18) % 1) * winW;
    const ry = winY + ((d.y + timeSec * d.speed) % 1) * winH;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx - 4, ry + d.len * 0.8);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = '#2d225a';
  ctx.lineWidth = 6;
  ctx.strokeRect(winX, winY, winW, winH);
  ctx.beginPath();
  ctx.moveTo(winX + winW / 2, winY);
  ctx.lineTo(winX + winW / 2, winY + winH);
  ctx.stroke();

  const sofaY = h * 0.64;
  ctx.fillStyle = '#1f1842';
  ctx.beginPath();
  ctx.roundRect(w * 0.08, sofaY, w * 0.84, h * 0.24, 20);
  ctx.fill();
}

function drawAnimeRain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  intensity: number
) {
  if (intensity <= 0.05) return;
  const count = Math.floor(RAIN_POOL.length * intensity);
  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const drop = RAIN_POOL[i];
    const progressY = (drop.y + timeSec * drop.speed * 1.6) % 1.1;
    const progressX = (drop.x - timeSec * 0.22 + 2) % 1;
    const x = progressX * w;
    const y = (progressY - 0.05) * h;

    ctx.strokeStyle =
      i % 3 === 0
        ? `rgba(192, 132, 252, ${drop.alpha * intensity})`
        : `rgba(147, 197, 253, ${drop.alpha * intensity})`;
    ctx.lineWidth = i % 5 === 0 ? 1.8 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 6, y + drop.len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawMarketCrowdMovement(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number
) {
  ctx.save();
  for (const walker of MARKET_CROWD) {
    const travel =
      ((walker.baseX + walker.dir * timeSec * walker.speed + 4) % 1.14) - 0.07;
    const wx = travel * w;
    const stride = Math.sin(timeSec * 6.5 + walker.phase);
    const bob = Math.abs(stride) * 4;
    const wy = h * 0.72 - bob;
    const personH = h * 0.16 * walker.scale;
    const personW = personH * 0.34;

    ctx.fillStyle = walker.tint;
    ctx.globalAlpha = 0.7;

    ctx.beginPath();
    ctx.arc(wx, wy - personH * 0.85, personW * 0.34, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.roundRect(
      wx - personW * 0.48,
      wy - personH * 0.7,
      personW * 0.96,
      personH * 0.42,
      8
    );
    ctx.fill();

    ctx.lineWidth = Math.max(4, personW * 0.22);
    ctx.strokeStyle = walker.tint;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(wx - personW * 0.18, wy - personH * 0.3);
    ctx.lineTo(wx - personW * 0.18 + stride * 7, wy);
    ctx.moveTo(wx + personW * 0.18, wy - personH * 0.3);
    ctx.lineTo(wx + personW * 0.18 - stride * 7, wy);
    ctx.stroke();
  }
  ctx.restore();
}

function drawKitchenCookingSteam(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number
) {
  ctx.save();
  for (let i = 0; i < 14; i++) {
    const life = (timeSec * 0.45 + i * 0.18) % 1;
    const baseX = i % 2 === 0 ? w * 0.22 : w * 0.32;
    const drift = Math.sin(life * 5 + i) * 14 + life * 10;
    const sx = baseX + drift;
    const sy = h * 0.65 - life * h * 0.34;
    const radius = 12 + life * 28;
    const alpha = Math.sin(life * Math.PI) * 0.28;

    const grad = ctx.createRadialGradient(sx, sy, 2, sx, sy, radius);
    grad.addColorStop(0, `rgba(226, 232, 240, ${alpha})`);
    grad.addColorStop(1, 'rgba(226, 232, 240, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawActionSpeedLines(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  emotion: LineEmotion,
  intensity: number
) {
  if (intensity <= 0.05) return;
  ctx.save();
  const cx = w / 2;
  const cy = h * 0.42;
  const lineCount = 34;
  for (let i = 0; i < lineCount; i++) {
    const angle = (i / lineCount) * Math.PI * 2 + Math.floor(timeSec * 16) * 0.23;
    const innerR = w * (0.42 + ((i * 7) % 10) * 0.018);
    const outerR = h * 0.95;
    if (emotion === 'angry') {
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(239, 68, 68, ${0.28 * intensity})`
          : `rgba(251, 146, 60, ${0.22 * intensity})`;
    } else {
      ctx.strokeStyle =
        i % 2 === 0
          ? `rgba(192, 132, 252, ${0.24 * intensity})`
          : `rgba(96, 165, 250, ${0.24 * intensity})`;
    }
    ctx.lineWidth = i % 3 === 0 ? 3 : 1.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
    ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
    ctx.stroke();
  }
  ctx.restore();
}

function drawWarmJoySparkles(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeSec: number,
  isLaughing: boolean
) {
  ctx.save();
  const count = isLaughing ? 18 : 12;
  for (let i = 0; i < count; i++) {
    const progress = (timeSec * 0.28 + i * 0.14) % 1;
    const x = w * (0.12 + ((i * 37) % 76) / 100) + Math.sin(timeSec * 2.5 + i) * 14;
    const y = h * 0.85 - progress * h * 0.72;
    const alpha = Math.sin(progress * Math.PI) * 0.78;
    const size = 4 + (i % 4) * 2.2;

    ctx.fillStyle =
      i % 2 === 0
        ? `rgba(253, 224, 71, ${alpha})`
        : `rgba(251, 191, 36, ${alpha})`;

    ctx.beginPath();
    ctx.moveTo(x, y - size);
    ctx.lineTo(x + size * 0.28, y - size * 0.28);
    ctx.lineTo(x + size, y);
    ctx.lineTo(x + size * 0.28, y + size * 0.28);
    ctx.lineTo(x, y + size);
    ctx.lineTo(x - size * 0.28, y + size * 0.28);
    ctx.lineTo(x - size, y);
    ctx.lineTo(x - size * 0.28, y - size * 0.28);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws emotion-specific facial & anime FX overlays + blinking + mouth sync + wind-swept hair.
 */
function drawAnimeCharacterMotionOverlays(
  ctx: CanvasRenderingContext2D,
  pose: PoseVariant,
  emotion: LineEmotion,
  drawX: number,
  drawY: number,
  targetW: number,
  targetH: number,
  timeSec: number,
  isSpeaking: boolean,
  voiceEnergy: number
) {
  const rig = POSE_ASSETS[pose];
  ctx.save();

  // 1. Blinking every 2.0 seconds (unless pose already has happy/crying closed eyes)
  if (!rig.eyesClosed) {
    if (rig.hasSunglasses) {
      const sheenCycle = timeSec % 2.0;
      if (sheenCycle < 0.35) {
        const p = sheenCycle / 0.35;
        const gx = drawX + targetW * (0.37 + p * 0.24);
        const gy = drawY + targetH * 0.25;
        ctx.strokeStyle = 'rgba(147, 197, 253, 0.6)';
        ctx.lineWidth = Math.max(2, targetW * 0.012);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.lineTo(gx - targetW * 0.025, gy + targetH * 0.03);
        ctx.stroke();
      }
    } else if (
      rig.leftEyeX !== undefined &&
      rig.rightEyeX !== undefined &&
      rig.eyeY !== undefined &&
      rig.eyeW !== undefined
    ) {
      const blinkCycle = timeSec % 2.0; // Blink every 2 seconds
      let blinkAmount = 0;
      if (blinkCycle < 0.14) {
        blinkAmount = Math.sin((blinkCycle / 0.14) * Math.PI);
      }
      if (blinkAmount > 0.12) {
        const ew = targetW * rig.eyeW;
        const eh = Math.max(3, ew * 0.45 * blinkAmount);
        const ey = drawY + targetH * rig.eyeY;
        ctx.fillStyle = rig.skinColor;
        ctx.strokeStyle = '#160b07';
        ctx.lineWidth = Math.max(2, targetW * 0.006);

        for (const exNorm of [rig.leftEyeX, rig.rightEyeX]) {
          const ex = drawX + targetW * exNorm;
          ctx.beginPath();
          ctx.ellipse(ex, ey, ew * 0.68, eh, 0, 0, Math.PI * 2);
          ctx.fill();
          if (blinkAmount > 0.5) {
            ctx.beginPath();
            ctx.moveTo(ex - ew * 0.55, ey);
            ctx.quadraticCurveTo(ex, ey + eh * 0.45, ex + ew * 0.55, ey);
            ctx.stroke();
          }
        }
      }
    }
  }

  // 2. Emotion-specific facial accents
  if (emotion === 'angry') {
    // Angry red face flush
    const flushX = drawX + targetW * rig.mouthX;
    const flushY = drawY + targetH * (rig.mouthY - 0.07);
    const flushGrad = ctx.createRadialGradient(
      flushX,
      flushY,
      4,
      flushX,
      flushY,
      targetW * 0.16
    );
    flushGrad.addColorStop(0, 'rgba(220, 38, 38, 0.34)');
    flushGrad.addColorStop(1, 'rgba(220, 38, 38, 0)');
    ctx.fillStyle = flushGrad;
    ctx.beginPath();
    ctx.arc(flushX, flushY, targetW * 0.16, 0, Math.PI * 2);
    ctx.fill();

    // Anime anger cross-vein pop on temple
    const pulse = 1 + Math.sin(timeSec * 14) * 0.12;
    const vx = drawX + targetW * 0.62;
    const vy = drawY + targetH * 0.17;
    const vs = targetW * 0.032 * pulse;
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = Math.max(2.5, targetW * 0.008);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(vx - vs, vy - vs * 0.25);
    ctx.quadraticCurveTo(vx - vs * 0.2, vy - vs * 0.2, vx - vs * 0.25, vy - vs);
    ctx.moveTo(vx + vs, vy - vs * 0.25);
    ctx.quadraticCurveTo(vx + vs * 0.2, vy - vs * 0.2, vx + vs * 0.25, vy - vs);
    ctx.moveTo(vx - vs, vy + vs * 0.25);
    ctx.quadraticCurveTo(vx - vs * 0.2, vy + vs * 0.2, vx - vs * 0.25, vy + vs);
    ctx.moveTo(vx + vs, vy + vs * 0.25);
    ctx.quadraticCurveTo(vx + vs * 0.2, vy + vs * 0.2, vx + vs * 0.25, vy + vs);
    ctx.stroke();

    // Eyebrows angled down strongly for non-sunglasses shocked base (e.g. Purity angry)
    if (
      pose === 'Purity_dramatic' &&
      rig.leftEyeX !== undefined &&
      rig.rightEyeX !== undefined &&
      rig.eyeY !== undefined
    ) {
      ctx.strokeStyle = '#140806';
      ctx.lineWidth = Math.max(3, targetW * 0.011);
      const ey = drawY + targetH * (rig.eyeY - 0.035);
      const lx = drawX + targetW * rig.leftEyeX;
      const rx = drawX + targetW * rig.rightEyeX;
      ctx.beginPath();
      ctx.moveTo(lx - targetW * 0.035, ey - 5);
      ctx.lineTo(lx + targetW * 0.03, ey + 6);
      ctx.moveTo(rx + targetW * 0.035, ey - 5);
      ctx.lineTo(rx - targetW * 0.03, ey + 6);
      ctx.stroke();
    }
  } else if (emotion === 'sad' || emotion === 'scared') {
    // Animated anime tears streaming down cheeks
    const tearStartY = drawY + targetH * (rig.eyeY ?? 0.29);
    const lx = drawX + targetW * (rig.leftEyeX ?? 0.44);
    const rx = drawX + targetW * (rig.rightEyeX ?? 0.56);
    for (let t = 0; t < 2; t++) {
      const baseX = t === 0 ? lx : rx;
      const dropProg = (timeSec * 0.9 + t * 0.45) % 1;
      const ty = tearStartY + dropProg * targetH * 0.14;
      ctx.fillStyle = `rgba(186, 230, 253, ${0.85 * (1 - dropProg * 0.4)})`;
      ctx.beginPath();
      ctx.ellipse(baseX, ty, targetW * 0.009, targetW * 0.016, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (emotion === 'scared') {
      // Anime nervous blue sweatdrop at temple
      const sx = drawX + targetW * 0.65;
      const sy = drawY + targetH * (0.2 + ((timeSec * 0.5) % 1) * 0.03);
      ctx.fillStyle = 'rgba(147, 197, 253, 0.9)';
      ctx.beginPath();
      ctx.moveTo(sx, sy - targetW * 0.03);
      ctx.quadraticCurveTo(
        sx + targetW * 0.022,
        sy + targetW * 0.01,
        sx,
        sy + targetW * 0.025
      );
      ctx.quadraticCurveTo(
        sx - targetW * 0.022,
        sy + targetW * 0.01,
        sx,
        sy - targetW * 0.03
      );
      ctx.fill();
    } else {
      // Sad forehead vertical anime gloom lines
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
      ctx.lineWidth = Math.max(1.5, targetW * 0.005);
      const gx = drawX + targetW * (rig.mouthX - 0.09);
      const gy = drawY + targetH * 0.17;
      for (let k = 0; k < 4; k++) {
        ctx.beginPath();
        ctx.moveTo(gx + k * (targetW * 0.016), gy);
        ctx.lineTo(gx + k * (targetW * 0.016), gy + targetH * 0.065);
        ctx.stroke();
      }
    }
  }

  // 3. Mouth opening/closing while talking (keeps cheerful smile curve on happy/laughing!)
  if (isSpeaking && voiceEnergy > 0.05) {
    const mx = drawX + targetW * rig.mouthX;
    const my = drawY + targetH * rig.mouthY;
    const mw = targetW * rig.mouthW;
    const talkOsc = 0.35 + 0.65 * Math.abs(Math.sin(timeSec * 24));
    const openness = Math.min(1, voiceEnergy * 1.2 * talkOsc);
    const mh = Math.max(2.5, mw * 0.55 * openness);

    ctx.fillStyle = rig.skinColor;
    ctx.beginPath();
    ctx.ellipse(mx, my, mw * 0.72, mw * 0.38, 0, 0, Math.PI * 2);
    ctx.fill();

    if (emotion === 'happy' || emotion === 'laughing') {
      // Bright happy smiling mouth arc
      ctx.fillStyle = '#3B0D18';
      ctx.beginPath();
      ctx.ellipse(mx, my, mw * 0.62, mh * 0.85, 0, 0, Math.PI);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.ellipse(mx, my + mh * 0.12, mw * 0.48, mh * 0.28, 0, 0, Math.PI);
      ctx.fill();
    } else {
      ctx.fillStyle = '#290C14';
      ctx.strokeStyle = '#12060A';
      ctx.lineWidth = Math.max(1.5, targetW * 0.005);
      ctx.beginPath();
      ctx.ellipse(mx, my, mw * 0.58, mh, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (openness > 0.4) {
        ctx.fillStyle = '#F8FAFC';
        ctx.beginPath();
        ctx.ellipse(mx, my - mh * 0.42, mw * 0.38, mh * 0.22, 0, 0, Math.PI);
        ctx.fill();
      }
    }
  }

  // 4. Subtle wind-swept hair movement strands around crown/sides
  const sway = Math.sin(timeSec * 4.2) * 8;
  ctx.strokeStyle = 'rgba(20, 14, 34, 0.52)';
  ctx.lineWidth = Math.max(2, targetW * 0.006);
  ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const side = i % 2 === 0 ? 0.24 : 0.76;
    const sx = drawX + targetW * side;
    const sy = drawY + targetH * (0.16 + i * 0.06);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.quadraticCurveTo(
      sx + (side < 0.5 ? -14 : 14) + sway * 0.6,
      sy + targetH * 0.08,
      sx + (side < 0.5 ? -20 : 20) + sway,
      sy + targetH * 0.16
    );
    ctx.stroke();
  }

  ctx.restore();
}

function wrapCenterCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    const test = current ? `${current} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines.slice(0, 2);
}

export function renderAnimeSceneFrame(params: RenderFrameParams) {
  const {
    ctx,
    width: w,
    height: h,
    timeSec,
    backgroundId,
    backgroundImage,
    characterSelection,
    poseCanvases,
    activeShot,
    activeSpeaker,
    captionText,
    voiceEnergy,
    rainIntensity,
    isPlaying,
  } = params;

  ctx.clearRect(0, 0, w, h);

  const emotion: LineEmotion = activeShot?.emotion || 'happy';

  // Camera zoom-in on speaker's face + emotion-driven camera motion
  const shotProgress = activeShot
    ? Math.max(
        0,
        Math.min(
          1,
          (timeSec - activeShot.startTime) /
            Math.max(0.2, activeShot.endTime - activeShot.startTime)
        )
      )
    : 0;

  const cameraZoom = activeShot
    ? activeShot.zoomStart +
      (activeShot.zoomEnd - activeShot.zoomStart) * shotProgress
    : 1.04 + Math.sin(timeSec * 0.4) * 0.02;

  let shakeX = 0;
  let shakeY = 0;
  if (isPlaying && activeShot && activeShot.shakeIntensity > 0) {
    if (emotion === 'scared') {
      // Rapid scared nervous shiver
      shakeX = Math.sin(timeSec * 42) * 3.8;
      shakeY = Math.cos(timeSec * 34) * 1.5;
    } else {
      const shakeAmp = activeShot.shakeIntensity * (3.5 + voiceEnergy * 5);
      shakeX = Math.sin(timeSec * 52) * shakeAmp;
      shakeY = Math.cos(timeSec * 47) * (shakeAmp * 0.7);
    }
  }

  // 1. Background Layer
  ctx.save();
  ctx.translate(w / 2 + shakeX * 0.5, h / 2 + shakeY * 0.5);
  const bgZoom = 1.04 + (cameraZoom - 1) * 0.35;
  ctx.scale(bgZoom, bgZoom);
  ctx.translate(-w / 2, -h / 2);

  if (backgroundId === 'Living Room' || !backgroundImage) {
    drawLivingRoomBackground(ctx, w, h, timeSec);
  } else {
    drawImageCover(ctx, backgroundImage, 0, 0, w, h);
  }
  ctx.restore();

  if (backgroundId === 'Market') {
    drawMarketCrowdMovement(ctx, w, h, timeSec);
  } else if (backgroundId === 'Kitchen') {
    drawKitchenCookingSteam(ctx, w, h, timeSec);
  }

  // Emotion-sensitive lighting & atmosphere grade!
  const grade = ctx.createLinearGradient(0, 0, 0, h);
  if (emotion === 'happy' || emotion === 'laughing') {
    // Warm sunlit golden light when happy/laughing!
    grade.addColorStop(0, 'rgba(251, 191, 36, 0.22)');
    grade.addColorStop(0.5, 'rgba(253, 224, 71, 0.08)');
    grade.addColorStop(1, 'rgba(15, 10, 32, 0.42)');
  } else if (emotion === 'angry') {
    // Crimson fiery heat atmosphere when angry
    grade.addColorStop(0, 'rgba(127, 29, 29, 0.34)');
    grade.addColorStop(0.5, 'rgba(185, 28, 28, 0.14)');
    grade.addColorStop(1, 'rgba(12, 6, 18, 0.6)');
  } else {
    // Deep Demon Slayer indigo night atmosphere
    grade.addColorStop(0, 'rgba(30, 27, 75, 0.28)');
    grade.addColorStop(0.5, 'rgba(10, 8, 28, 0.16)');
    grade.addColorStop(1, 'rgba(8, 6, 20, 0.58)');
  }
  ctx.fillStyle = grade;
  ctx.fillRect(0, 0, w, h);

  // Warm sparkles for Happy / Laughing, or Rain for dark moods
  if (emotion === 'happy' || emotion === 'laughing') {
    drawWarmJoySparkles(ctx, w, h, timeSec, emotion === 'laughing');
  } else {
    drawAnimeRain(ctx, w, h, timeSec, Math.max(0.35, rainIntensity * 0.75));
  }

  // Action speedlines ONLY for angry or shocked!
  if (
    isPlaying &&
    activeShot &&
    (emotion === 'angry' || emotion === 'shocked') &&
    activeShot.shakeIntensity > 0.25
  ) {
    drawActionSpeedLines(ctx, w, h, timeSec, emotion, activeShot.shakeIntensity);
  }

  // 2. Character Stage Composition (9:16 Vertical Demon Slayer Camera)
  ctx.save();
  const focusY = activeShot ? activeShot.focusY : 0.36;
  ctx.translate(w / 2 + shakeX, h * focusY + shakeY);
  ctx.scale(cameraZoom, cameraZoom);
  ctx.translate(-w / 2, -h * focusY);

  const primaryPose: PoseVariant = activeShot
    ? activeShot.pose
    : characterSelection === 'All'
      ? 'Jesse_happy'
      : CHARACTER_ASSETS[characterSelection].defaultPose;

  const primaryChar = POSE_ASSETS[primaryPose].character;
  const primaryCanvas = poseCanvases[primaryPose];

  // Optional background reaction character on cutaway shots
  if (
    activeShot?.showReactionCharacter &&
    activeShot.reactionPose &&
    poseCanvases[activeShot.reactionPose]
  ) {
    const reactCanvas = poseCanvases[activeShot.reactionPose]!;
    const rH = h * 0.52;
    const rW = rH * (reactCanvas.width / reactCanvas.height);
    const rx = w * 0.12 - rW * 0.25;
    const ry = h * 0.28 + Math.sin(timeSec * 2.4) * 3;
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.drawImage(reactCanvas, rx, ry, rW, rH);
    ctx.restore();
  }

  // Emotion-driven body animation:
  // - laughing: rhythmic belly chuckle bounce
  // - happy: gentle warm friendly sway
  // - sad: head & shoulders lowered subtly
  // - scared: nervous rapid shiver
  const breathY = 1 + Math.sin(timeSec * 2.8) * 0.015;
  const breathX = 1 - Math.sin(timeSec * 2.8) * 0.006;
  const happySway =
    emotion === 'happy' ? Math.sin(timeSec * 3.1) * 0.022 : 0;
  const laughBounce =
    emotion === 'laughing' ? Math.abs(Math.sin(timeSec * 14)) * 7 : 0;
  const sadDroopY = emotion === 'sad' ? 14 : 0;
  const hairSwayRot = Math.sin(timeSec * 2.2) * 0.012 + happySway;
  const walkBob =
    isPlaying && shotProgress < 0.35
      ? Math.abs(Math.sin(timeSec * 11)) * 6 * (1 - shotProgress / 0.35)
      : 0;

  const isSpeaking =
    isPlaying &&
    activeSpeaker !== null &&
    (activeSpeaker === primaryChar || activeSpeaker === 'Narrator');

  // Emotion-reactive character rim aura
  const auraColor =
    emotion === 'happy' || emotion === 'laughing'
      ? '#FBBF24'
      : emotion === 'angry'
        ? '#EF4444'
        : emotion === 'sad' || emotion === 'scared'
          ? '#60A5FA'
          : CHARACTER_ASSETS[primaryChar].accentColor;

  const aura = ctx.createRadialGradient(
    w * 0.5,
    h * 0.42,
    18,
    w * 0.5,
    h * 0.42,
    w * 0.62
  );
  aura.addColorStop(0, `${auraColor}66`);
  aura.addColorStop(0.55, `${auraColor}1F`);
  aura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = aura;
  ctx.fillRect(0, 0, w, h);

  if (primaryCanvas && primaryCanvas.width > 0 && primaryCanvas.height > 0) {
    const aspect = primaryCanvas.width / primaryCanvas.height;
    const targetH = h * 0.72;
    const targetW = targetH * aspect;
    const drawX = w * 0.5 - targetW / 2;
    const drawY =
      h * 0.9 -
      targetH -
      walkBob -
      laughBounce +
      sadDroopY -
      (isSpeaking ? voiceEnergy * 5 : 0);

    const pivotX = drawX + targetW / 2;
    const pivotY = drawY + targetH * 0.85;

    ctx.save();
    ctx.translate(pivotX, pivotY);
    if (activeShot?.mirrorX) {
      ctx.scale(-1, 1);
    }
    ctx.rotate(hairSwayRot);
    ctx.scale(breathX, breathY);
    ctx.translate(-pivotX, -pivotY);

    ctx.drawImage(primaryCanvas, drawX, drawY, targetW, targetH);

    drawAnimeCharacterMotionOverlays(
      ctx,
      primaryPose,
      emotion,
      drawX,
      drawY,
      targetW,
      targetH,
      timeSec,
      isSpeaking,
      voiceEnergy
    );

    ctx.restore();
  }

  ctx.restore();

  // 3. Foreground Rain (lightened mist on happy scenes, full storm on dark/angry/sad scenes)
  const effectiveRain =
    emotion === 'happy' || emotion === 'laughing'
      ? rainIntensity * 0.25
      : rainIntensity;
  drawAnimeRain(ctx, w, h, timeSec + 0.5, effectiveRain);

  // Cut flash at start of each 3-4s cut
  if (isPlaying && activeShot) {
    const cutAge = timeSec - activeShot.startTime;
    if (cutAge >= 0 && cutAge < 0.11) {
      const flashAlpha = (1 - cutAge / 0.11) * 0.36;
      ctx.fillStyle = `rgba(224, 231, 255, ${flashAlpha})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // 4. Watermark: BiasharaSync
  ctx.save();
  ctx.font = '700 15px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillText('BiasharaSync', w - 17, 31);
  ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
  ctx.fillText('BiasharaSync', w - 18, 30);
  ctx.restore();

  // 5. TORIA-STYLE CAPTIONS: Big bold white text in CENTER (3-4 words at a time)
  if (captionText.trim().length > 0) {
    const centerY = h * 0.56;
    const maxW = w * 0.86;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (activeSpeaker) {
      const spColor =
        activeSpeaker !== 'Narrator'
          ? CHARACTER_ASSETS[activeSpeaker].accentColor
          : '#A78BFA';
      ctx.font = '800 16px "Bricolage Grotesque", system-ui, sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(6, 4, 16, 0.9)';
      ctx.strokeText(activeSpeaker.toUpperCase(), w / 2, centerY - 56);
      ctx.fillStyle = spColor;
      ctx.fillText(activeSpeaker.toUpperCase(), w / 2, centerY - 56);
    }

    const displayWords = captionText.toUpperCase();
    ctx.font = '900 36px "Bricolage Grotesque", system-ui, sans-serif';
    const lines = wrapCenterCaption(ctx, displayWords, maxW);
    const lineH = 44;
    const startY = centerY - ((lines.length - 1) * lineH) / 2;

    lines.forEach((line, idx) => {
      const ly = startY + idx * lineH;
      ctx.lineJoin = 'round';
      ctx.lineWidth = 9;
      ctx.strokeStyle = 'rgba(6, 4, 18, 0.95)';
      ctx.strokeText(line, w / 2, ly);

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, w / 2, ly);
    });

    ctx.restore();
  }
}
