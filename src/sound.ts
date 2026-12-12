// A few synthesized chimes — no audio files.

let ctx: AudioContext | null = null;
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

export function unlockSound() {
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
  } catch {
    ctx = null;
  }
}

function tone(freq: number, at: number, dur: number, gain: number, type: OscillatorType = "sine") {
  if (!ctx || !enabled) return;
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

export const sfx = {
  pick() {
    tone(660, 0, 0.35, 0.06, "triangle");
    tone(990, 0.04, 0.3, 0.03);
  },
  flip() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.07, 1.4, 0.045));
  },
  spread() {
    [392, 523.25, 587.33].forEach((f, i) => tone(f, i * 0.12, 1.1, 0.04, "triangle"));
  },
  rustle() {
    tone(180 + Math.random() * 120, 0, 0.08, 0.02, "triangle");
  },
};
