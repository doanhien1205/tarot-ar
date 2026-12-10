// Hand tracking → a small gesture vocabulary:
//   cursor  : midpoint of thumb tip & index tip (stable through a pinch)
//   pinch   : thumb and index touch            → "pick this card"
//   palm    : open hand held for a moment      → "reveal"
//   speed   : how fast the hand is moving      → "shuffle energy"
// MediaPipe is loaded lazily and fully self-hosted (see scripts/prepare-assets).

import type { HandLandmarker, NormalizedLandmark } from "@mediapipe/tasks-vision";
import type { Camera } from "./camera";

export interface HandState {
  present: boolean;
  x: number; // viewport px
  y: number;
  pinch: boolean;
  pinchStart: boolean; // true only on the frame the pinch begins
  pinchAmount: number; // 0 fingers apart … 1 touching, for visual feedback
  closing: boolean; // fingers are nearly together: the cursor should hold still
  palm: boolean;
  palmMs: number; // how long the palm has been open, ms (0 when it isn't)
  speed: number; // viewport-heights per second, smoothed
  points: { x: number; y: number }[]; // 21 landmarks in viewport px
}

export const HAND_BONES: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20], [0, 17],
];

type P3 = { x: number; y: number; z: number };
const dist = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

// Thumb-tip to index-tip distance, as a fraction of the wrist → middle-knuckle
// length. The landmarks sit inside the fingertips, so two fingers that are
// actually touching still measure about 0.2–0.35.
const FINGERS = [[5, 6, 8], [9, 10, 12], [13, 14, 16], [17, 18, 20]]; // knuckle, middle joint, tip

const PINCH_ON = 0.4;
const PINCH_OFF = 0.58;
const PINCH_NEAR = 0.62; // closer than this, freeze the cursor so the closing motion can't drag it off the card

export class HandTracker {
  private landmarker: HandLandmarker | null = null;
  private lastVideoTime = -1;
  private lastSeen = 0;
  private pinching = false;
  private ratio = 1;
  private palmSince = 0;
  private palmLost = 0;
  private prev: { x: number; y: number; t: number } | null = null;
  private frameMs = 33; // smoothed time between processed frames
  private lastRun = 0;
  readonly state: HandState = {
    present: false, x: 0, y: 0, pinch: false, pinchStart: false, pinchAmount: 0, closing: false,
    palm: false, palmMs: 0, speed: 0, points: [],
  };

  constructor(private camera: Camera) {}

  get ready() {
    return !!this.landmarker;
  }

  async load(): Promise<void> {
    const { FilesetResolver, HandLandmarker } = await import("@mediapipe/tasks-vision");
    const base = import.meta.env.BASE_URL;
    const fileset = await FilesetResolver.forVisionTasks(`${base}vendor/mediapipe`);
    this.create = (delegate) =>
      HandLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: `${base}models/hand_landmarker.task`, delegate },
        runningMode: "VIDEO",
        numHands: 1,
        minHandDetectionConfidence: 0.6,
        minTrackingConfidence: 0.5,
      });
    try {
      this.landmarker = await this.create("GPU");
      this.delegate = "GPU";
    } catch {
      this.landmarker = await this.create("CPU");
      this.delegate = "CPU";
      this.settled = true;
    }
  }

  // Some devices have a GPU path that is slower than plain WASM (software GL,
  // weak drivers). Time the first few detections and keep whichever is faster.
  private create: ((d: "GPU" | "CPU") => Promise<HandLandmarker>) | null = null;
  delegate: "GPU" | "CPU" = "GPU";
  private settled = false;
  private timings: number[] = [];
  private gpuMs = 0;
  private fallback: HandLandmarker | null = null; // the GPU instance, kept while CPU is on trial

  private tune(ms: number) {
    if (this.settled) return;
    this.timings.push(ms);
    if (this.timings.length < 6) return;
    const median = this.timings.slice(1).sort((a, b) => a - b)[2]; // first call includes warm-up
    this.timings = [];
    if (this.delegate === "GPU") {
      if (median < 45 || !this.create) {
        this.settled = true;
        return;
      }
      this.gpuMs = median;
      this.settled = true; // pause tuning while the CPU instance loads
      this.create("CPU").then(
        (cpu) => {
          this.fallback = this.landmarker;
          this.landmarker = cpu;
          this.delegate = "CPU";
          this.settled = false;
        },
        () => {},
      );
    } else {
      if (median > this.gpuMs && this.fallback) {
        this.landmarker?.close();
        this.landmarker = this.fallback;
        this.delegate = "GPU";
      } else this.fallback?.close();
      this.fallback = null;
      this.settled = true;
    }
  }

  /** Call once per animation frame. Mutates and returns `state`. */
  update(now: number): HandState {
    const s = this.state;
    s.pinchStart = false;
    const video = this.camera.video;
    if (!this.landmarker || !this.camera.active || video.readyState < 2) {
      s.present = false;
      return s;
    }
    if (video.currentTime === this.lastVideoTime) return s; // no new frame
    this.lastVideoTime = video.currentTime;

    let lm: NormalizedLandmark[] | undefined;
    let world: P3[] | undefined;
    const t0 = performance.now();
    try {
      const result = this.landmarker.detectForVideo(video, now);
      lm = result.landmarks[0];
      world = result.worldLandmarks?.[0];
    } catch {
      lm = undefined;
    }
    const took = performance.now() - t0;
    this.tune(took);
    this.frameMs += (Math.max(took, now - this.lastRun) - this.frameMs) * 0.2;
    this.lastRun = now;

    if (!lm) {
      // Brief dropouts are normal; keep the cursor alive for a moment (longer on slow devices).
      if (now - this.lastSeen > Math.max(250, this.frameMs * 2.5)) {
        s.present = false;
        s.pinch = this.pinching = false;
        s.pinchAmount = 0;
        s.closing = false;
        s.palm = false;
        s.palmMs = 0;
        this.palmSince = 0;
        this.prev = null;
        s.speed *= 0.8;
      }
      return s;
    }
    this.lastSeen = now;

    // Measure the hand in metric 3D (world landmarks) when available: unlike
    // image coordinates, those don't stretch with the video's aspect ratio or
    // shrink when the hand points toward the lens. Fall back to the image
    // landmarks with the aspect ratio corrected.
    const aspect = (video.videoWidth || 1) / (video.videoHeight || 1);
    const g: P3[] = world ?? lm.map((p) => ({ x: p.x * aspect, y: p.y, z: 0 }));
    const size = dist(g[0], g[9]) || 1e-3; // wrist → middle knuckle
    // Light smoothing takes the jitter out of the ratio without adding real lag.
    const raw = dist(g[4], g[8]) / size;
    this.ratio = s.present ? this.ratio + (raw - this.ratio) * 0.6 : raw;
    const pinchRatio = Math.min(raw, this.ratio); // closing registers at once, opening is debounced
    // Hysteresis so a pinch doesn't flicker at the threshold.
    const wasPinching = this.pinching;
    if (!wasPinching && pinchRatio < PINCH_ON) this.pinching = true;
    else if (wasPinching && this.ratio > PINCH_OFF) this.pinching = false;
    s.pinchStart = this.pinching && !wasPinching;
    s.pinch = this.pinching;
    s.closing = this.pinching || pinchRatio < PINCH_NEAR;
    s.pinchAmount = this.pinching ? 1 : Math.max(0, Math.min(1, (0.9 - pinchRatio) / (0.9 - PINCH_ON)));

    // Open palm: a finger counts as extended when it is roughly straight at its
    // middle joint. Three of four is enough — the little finger rarely
    // straightens fully, and the model often underestimates it.
    const straight = FINGERS.filter(([mcp, pip, tip]) => {
      const ax = g[pip].x - g[mcp].x, ay = g[pip].y - g[mcp].y, az = g[pip].z - g[mcp].z;
      const bx = g[tip].x - g[pip].x, by = g[tip].y - g[pip].y, bz = g[tip].z - g[pip].z;
      const cos = (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1);
      return cos > 0.5; // bent less than 60°
    }).length;
    const open = straight >= 3 && !s.closing;
    if (open) {
      this.palmSince ||= now;
      this.palmLost = 0;
    } else if (this.palmSince && (this.palmLost ||= now) && now - this.palmLost > 220) {
      // A frame or two of doubt doesn't reset the hold; a real change of pose does.
      this.palmSince = 0;
    }
    s.palm = open;
    s.palmMs = this.palmSince ? now - this.palmSince : 0;

    s.points = lm.map((p) => this.camera.toScreen(p.x, p.y));
    const tx = (s.points[4].x + s.points[8].x) / 2;
    const ty = (s.points[4].y + s.points[8].y) / 2;
    // Light smoothing with a ~45 ms time constant, so the cursor doesn't lag on slow devices.
    const k = s.present ? 1 - Math.exp(-this.frameMs / 45) : 1;
    if (!s.closing || !s.present) {
      s.x += (tx - s.x) * k;
      s.y += (ty - s.y) * k;
    } else if (Math.hypot(tx - s.x, ty - s.y) > innerHeight * 0.09) {
      // A held pinch that travels is a drag: follow, but only once it has clearly moved.
      s.x += (tx - s.x) * k * 0.5;
      s.y += (ty - s.y) * k * 0.5;
    }

    const palmPt = s.points[9];
    if (this.prev) {
      const dt = Math.max(1, now - this.prev.t) / 1000;
      const v = Math.hypot(palmPt.x - this.prev.x, palmPt.y - this.prev.y) / innerHeight / dt;
      s.speed += (Math.min(v, 6) - s.speed) * 0.3;
    }
    this.prev = { x: palmPt.x, y: palmPt.y, t: now };
    s.present = true;
    return s;
  }
}
