// ============================================================
// FESTIVITY AUDIO — contextual sounds for each holiday
//
// File-based sounds (e.g. /brasil.mpeg) are played directly.
// All other sounds are synthesised via Web Audio API so no
// extra audio files are required.
// ============================================================

import { type Festivity } from "@/config/festivities";

// Lazy AudioContext — created only on first use to comply with
// browser autoplay policies that require a user gesture first.
let _ctx: AudioContext | null = null;
function getCtx(): AudioContext {
  if (!_ctx) {
    _ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  }
  // Resume in case the context was suspended (Chrome autoplay policy)
  if (_ctx.state === "suspended") _ctx.resume();
  return _ctx;
}

// ----- Primitive building blocks -----

function tone(
  ctx: AudioContext,
  freq: number,
  start: number,
  dur: number,
  vol = 0.3,
  type: OscillatorType = "sine",
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(vol, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function noiseBurst(ctx: AudioContext, start: number, dur: number, vol = 0.4) {
  const bufLen = Math.ceil(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < bufLen; i++) {
    data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.15));
  }
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, start);
  src.connect(gain);
  gain.connect(ctx.destination);
  src.start(start);
}

// ----- Sound designers per festivity ID -----

/** ⚽ Copa / Brasil jogos — file-based, handled by playFestivitySound */
// (no generator needed; soundFile: '/brasil.mpeg' set in festivities.ts)

/** 🎪 Festa Junina — lively forró accordion riff */
function playForro() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // Forró characteristic: I–IV–V in D major, lively 8th-note feel
  const melody = [
    [293, 0.00], [370, 0.14], [440, 0.28], [370, 0.42],
    [293, 0.56], [440, 0.70], [370, 0.84], [293, 0.98],
    [523, 1.12], [440, 1.26], [370, 1.40], [293, 1.54],
  ] as [number, number][];
  melody.forEach(([freq, dt]) => tone(ctx, freq, t + dt, 0.22, 0.28, "sawtooth"));
  // Zabumba kick on beat 1 and 3
  [0, 0.56, 1.12].forEach((dt) => noiseBurst(ctx, t + dt, 0.08, 0.35));
}

/** 🌟 Independência — patriotic bugle fanfare */
function playFanfare() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // Classic bugle call: C–E–G–C (ascending, then sustained high)
  const seq: [number, number, number][] = [
    [392, 0.00, 0.20], // G4
    [494, 0.20, 0.20], // B4
    [587, 0.40, 0.20], // D5
    [784, 0.60, 0.50], // G5 — hold
    [659, 1.10, 0.20], // E5
    [784, 1.30, 0.70], // G5 — final hold
  ];
  seq.forEach(([freq, dt, dur]) => tone(ctx, freq, t + dt, dur, 0.4, "triangle"));
}

/** ✊ Consciência Negra — solemn, dignified bell chord */
// Three pure sine-wave bell tones building a major chord:
// uplifting (major third) yet reflective — evoking respect and solidarity.
function playDignifiedBells() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // A major chord: A4–C#5–E5, spaced so each bell rings out
  const bells: [number, number][] = [
    [440, 0.00],  // A4 — foundation
    [554, 0.40],  // C#5 — warmth
    [659, 0.80],  // E5 — resolve
  ];
  bells.forEach(([freq, dt]) => tone(ctx, freq, t + dt, 1.6, 0.22, "sine"));
}

/** 🎅 Natal — first four bars of Jingle Bells */
function playJingleBells() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // E–E–E / E–E–E / E–G–C–D–E (classic opening)
  const E5 = 659, G5 = 784, C5 = 523, D5 = 587;
  const melody: [number, number][] = [
    [E5, 0.00], [E5, 0.22], [E5, 0.44],
    [E5, 0.78], [E5, 1.00], [E5, 1.22],
    [E5, 1.56], [G5, 1.78], [C5, 2.00], [D5, 2.22], [E5, 2.44],
  ];
  melody.forEach(([freq, dt]) => tone(ctx, freq, t + dt, 0.26, 0.3, "triangle"));
}

/** 🎆 Ano Novo — rising arpeggio + three firework pops */
function playNewYear() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // Chromatic ascent C4→C6 — builds anticipation
  const ascent = [261, 294, 330, 349, 392, 440, 494, 523, 587, 659, 784, 1046];
  ascent.forEach((freq, i) => tone(ctx, freq, t + i * 0.09, 0.28, 0.25, "sine"));
  // Three firework noise bursts
  [1.15, 1.45, 1.75].forEach((dt) => noiseBurst(ctx, t + dt, 0.12, 0.5));
  // Celebratory high chime
  [1046, 1319, 1568].forEach((freq, i) =>
    tone(ctx, freq, t + 1.9 + i * 0.15, 0.4, 0.2, "sine"),
  );
}

/** 🎭 Carnaval — caixa + surdo percussion pattern */
function playSamba() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // Surdo (low thud) — beat 1 and 3
  const surdo = [0, 0.5, 1.0, 1.5];
  surdo.forEach((dt) => noiseBurst(ctx, t + dt, 0.12, 0.5));
  // Caixa (snare-like) — 16th note subdivision
  const caixa = [0.125, 0.25, 0.375, 0.625, 0.75, 0.875, 1.125, 1.25, 1.375, 1.625, 1.75, 1.875];
  caixa.forEach((dt) => noiseBurst(ctx, t + dt, 0.05, 0.22));
  // Tamborim melody hint on top (bright triangle)
  const tamborim: [number, number][] = [
    [1200, 0], [1600, 0.25], [1200, 0.5], [1800, 0.75],
    [1200, 1.0], [1600, 1.25], [1200, 1.5], [1800, 1.75],
  ];
  tamborim.forEach(([freq, dt]) => tone(ctx, freq, t + dt, 0.08, 0.15, "square"));
}

/** 🐣 Páscoa — bright, airy major scale arpeggio */
function playEasterChimes() {
  const ctx = getCtx();
  const t = ctx.currentTime;
  // Ascending C major scale C5→C6 → resolving back to E5
  const notes = [523, 587, 659, 698, 784, 880, 988, 1046, 784, 659];
  notes.forEach((freq, i) =>
    tone(ctx, freq, t + i * 0.17, 0.5, 0.22, "sine"),
  );
}

// ----- Dispatch map (festivity.id → generator) -----

const generators: Record<string, () => void> = {
  // Copa do Mundo group-stage entries share soundFile; no generator needed.
  // Individual game badges (brasil-X) also use soundFile.
  "festa-junina-2026": playForro,
  "festa-junina-2027": playForro,
  "independencia-2026": playFanfare,
  "independencia-2027": playFanfare,
  "consciencia-negra-2026": playDignifiedBells,
  "consciencia-negra-2027": playDignifiedBells,
  "christmas-2026": playJingleBells,
  "christmas-2027": playJingleBells,
  "new-year-2027": playNewYear,
  "new-year-2028": playNewYear,
  "carnaval-2027": playSamba,
  "carnaval-2028": playSamba,
  "pascoa-2027": playEasterChimes,
  "pascoa-2028": playEasterChimes,
  // Copa Feminina 2027 uses soundFile ('/brasil.mpeg'); no generator needed.
};

// ----- Public API -----

/**
 * Play the contextual sound for a festivity.
 * - If `festivity.soundFile` is set, plays that audio file.
 * - Otherwise synthesises the sound via Web Audio API.
 * - Silently swallows errors (browsers may block audio without a prior gesture).
 */
export function playFestivitySound(festivity: Festivity): void {
  try {
    if (festivity.soundFile) {
      const audio = new Audio(festivity.soundFile);
      audio.volume = 0.5;
      audio.play().catch((err) =>
        console.log("Festivity audio playback blocked:", err),
      );
      return;
    }
    const gen = generators[festivity.id];
    if (gen) gen();
  } catch (err) {
    console.log("Festivity sound error:", err);
  }
}
