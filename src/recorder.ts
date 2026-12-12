// Records the ritual as a video. The page is a stack of layers (camera feed,
// WebGL cards, effects canvas, DOM labels), so each frame is composited by
// hand onto one canvas and that canvas is fed to MediaRecorder. Everything
// stays on the device; the result is a Blob the user can save or share.

export interface FrameLayers {
  video: HTMLVideoElement | null; // camera feed, or null when there is none
  mirrored: boolean;
  canvases: HTMLCanvasElement[]; // drawn in order, stretched to the viewport
  labels: { x: number; y: number; pos: string; name: string }[]; // viewport px, top-centre of each label
  caption: string; // the question, shown along the bottom
}

const MIME_CANDIDATES = ["video/mp4;codecs=avc1.42E01E", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];

export class Recorder {
  static get supported() {
    return typeof MediaRecorder !== "undefined" && "captureStream" in HTMLCanvasElement.prototype;
  }

  private canvas = document.createElement("canvas");
  private ctx = this.canvas.getContext("2d")!;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private scale = 1;
  private startedAt = 0;
  mime = "";

  get recording() {
    return this.rec?.state === "recording";
  }

  get seconds() {
    return this.recording ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  start(): boolean {
    if (!Recorder.supported || this.recording) return false;
    // Cap the long side at 1280 px: sharp enough to share, light enough to encode live on a phone.
    this.scale = Math.min(2, 1280 / Math.max(innerWidth, innerHeight));
    this.canvas.width = Math.round((innerWidth * this.scale) / 2) * 2; // encoders want even dimensions
    this.canvas.height = Math.round((innerHeight * this.scale) / 2) * 2;
    this.mime = MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    try {
      this.rec = new MediaRecorder(this.canvas.captureStream(30), { mimeType: this.mime || undefined, videoBitsPerSecond: 4_500_000 });
    } catch {
      this.rec = null;
      return false;
    }
    this.chunks = [];
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
    this.startedAt = performance.now();
    return true;
  }

  /** Finish and return the video, or null if nothing was recorded. */
  stop(): Promise<Blob | null> {
    const rec = this.rec;
    if (!rec || rec.state === "inactive") return Promise.resolve(null);
    return new Promise((resolve) => {
      rec.onstop = () => {
        const blob = this.chunks.length ? new Blob(this.chunks, { type: rec.mimeType || this.mime || "video/webm" }) : null;
        this.chunks = [];
        this.rec = null;
        resolve(blob);
      };
      rec.stop();
    });
  }

  discard() {
    if (this.rec && this.rec.state !== "inactive") {
      this.rec.onstop = null;
      this.rec.stop();
    }
    this.rec = null;
    this.chunks = [];
  }

  /** Composite one frame. Call right after the WebGL render, in the same animation frame. */
  capture(l: FrameLayers) {
    if (!this.recording) return;
    const c = this.ctx;
    const W = innerWidth;
    const H = innerHeight;
    c.setTransform(this.canvas.width / W, 0, 0, this.canvas.height / H, 0, 0);

    // Backdrop: the camera (cover-fitted, mirrored like on screen) or the night sky.
    const v = l.video;
    if (v && v.readyState >= 2 && v.videoWidth) {
      const s = Math.max(W / v.videoWidth, H / v.videoHeight);
      const dw = v.videoWidth * s;
      const dh = v.videoHeight * s;
      c.save();
      if (l.mirrored) {
        c.translate(W, 0);
        c.scale(-1, 1);
      }
      c.drawImage(v, (W - dw) / 2, (H - dh) / 2, dw, dh);
      c.restore();
    } else {
      const sky = c.createRadialGradient(W / 2, H * 0.42, 0, W / 2, H * 0.42, Math.max(W, H) * 0.7);
      sky.addColorStop(0, "#2b2168");
      sky.addColorStop(1, "#0b0920");
      c.fillStyle = sky;
      c.fillRect(0, 0, W, H);
    }
    // The same veil the page lays over the backdrop.
    c.fillStyle = "rgba(11, 9, 32, 0.28)";
    c.fillRect(0, 0, W, H);
    const veil = c.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H * 0.45, Math.max(W, H) * 0.75);
    veil.addColorStop(0, "rgba(8, 6, 24, 0)");
    veil.addColorStop(1, "rgba(8, 6, 24, 0.72)");
    c.fillStyle = veil;
    c.fillRect(0, 0, W, H);

    for (const layer of l.canvases) c.drawImage(layer, 0, 0, W, H);

    // Text that lives in the DOM on screen.
    c.textAlign = "center";
    c.textBaseline = "top";
    c.shadowColor = "rgba(0, 0, 0, 0.9)";
    c.shadowBlur = 8;
    for (const t of l.labels) {
      c.fillStyle = "#e3c27a";
      c.font = `600 10.5px "Be Vietnam Pro", sans-serif`;
      c.fillText(t.pos.toUpperCase(), t.x, t.y);
      if (t.name) {
        c.fillStyle = "#f4ead5";
        c.font = `600 17px "Cormorant Garamond", serif`;
        c.fillText(t.name, t.x, t.y + 15);
      }
    }
    c.textAlign = "left";
    c.fillStyle = "#f6dea0";
    c.font = `600 22px "Cormorant Garamond", serif`;
    c.fillText("Huyền Ảnh", 16, 14);
    if (l.caption) {
      c.textAlign = "center";
      c.fillStyle = "#f4ead5";
      c.font = `italic 500 18px "Cormorant Garamond", serif`;
      const text = l.caption.length > 70 ? l.caption.slice(0, 68) + "…" : l.caption;
      c.fillText(`“${text}”`, W / 2, H - 44, W - 32);
    }
    c.shadowBlur = 0;
  }
}

/** Hand a finished video to the system share sheet, or download it where sharing files isn't supported. */
export async function shareVideo(blob: Blob, text: string): Promise<"shared" | "downloaded" | "cancelled"> {
  const ext = blob.type.includes("mp4") ? "mp4" : "webm";
  const stamp = new Date().toISOString().slice(0, 10);
  const file = new File([blob], `huyen-anh-${stamp}.${ext}`, { type: blob.type });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: "Huyền Ảnh", text });
      return "shared";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "cancelled";
      // fall through to a plain download
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return "downloaded";
}
