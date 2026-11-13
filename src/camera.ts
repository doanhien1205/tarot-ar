// Camera passthrough. The <video> fills the viewport with object-fit: cover,
// so we also expose the mapping from normalized video coords to screen pixels.

export type Facing = "user" | "environment";

export class Camera {
  stream: MediaStream | null = null;
  facing: Facing;

  constructor(readonly video: HTMLVideoElement) {
    const mobile = matchMedia("(pointer: coarse)").matches;
    this.facing = mobile ? "environment" : "user";
  }

  get active() {
    return !!this.stream;
  }

  /** Mirrored like a mirror when the camera looks at the user. */
  get mirrored() {
    return this.facing === "user";
  }

  async start(facing: Facing = this.facing): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera-api");
    this.stop();
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    this.stream = stream;
    // Trust what we actually got: laptops ignore "environment".
    const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
    this.facing = actual === "environment" || actual === "user" ? actual : "user";
    this.video.srcObject = stream;
    this.video.classList.toggle("mirrored", this.mirrored);
    await this.video.play();
  }

  async flip(): Promise<void> {
    const next: Facing = this.facing === "user" ? "environment" : "user";
    await this.start(next);
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Map a normalized point in the video frame to viewport pixels. */
  toScreen(nx: number, ny: number): { x: number; y: number } {
    const vw = this.video.videoWidth || 1;
    const vh = this.video.videoHeight || 1;
    const W = innerWidth;
    const H = innerHeight;
    const scale = Math.max(W / vw, H / vh);
    const ox = (W - vw * scale) / 2;
    const oy = (H - vh * scale) / 2;
    const x = (this.mirrored ? 1 - nx : nx) * vw * scale + ox;
    return { x, y: ny * vh * scale + oy };
  }
}
