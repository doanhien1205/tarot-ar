// Overlay canvas: the hand drawn as a constellation, a pinch cursor, and
// gold-dust particles for picks and reveals.

import { HAND_BONES, type HandState } from "./hands";

interface Particle {
  x: number; y: number; vx: number; vy: number;
  life: number; max: number; size: number;
}

const GOLD = "246, 222, 160";

export class Fx {
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private dpr = 1;
  private last = 0;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext("2d")!;
    this.resize();
  }

  resize() {
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(innerWidth * this.dpr);
    this.canvas.height = Math.round(innerHeight * this.dpr);
  }

  burst(x: number, y: number, count = 46, power = 1) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = (40 + Math.random() * 260) * power;
      const max = 0.6 + Math.random() * 0.9;
      this.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: max, max, size: 0.8 + Math.random() * 2.2 });
    }
  }

  private trail(x: number, y: number) {
    const max = 0.35 + Math.random() * 0.4;
    this.particles.push({
      x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 30, vy: 10 + Math.random() * 30,
      life: max, max, size: 0.6 + Math.random() * 1.6,
    });
  }

  frame(now: number, hand: HandState | null) {
    const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
    this.last = now;
    const c = this.ctx;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, innerWidth, innerHeight);

    if (hand?.present && hand.points.length === 21) {
      // Constellation
      c.lineWidth = 1.2;
      c.shadowColor = `rgba(${GOLD}, 0.9)`;
      c.shadowBlur = 8;
      c.strokeStyle = `rgba(${GOLD}, 0.6)`;
      c.beginPath();
      for (const [a, b] of HAND_BONES) {
        c.moveTo(hand.points[a].x, hand.points[a].y);
        c.lineTo(hand.points[b].x, hand.points[b].y);
      }
      c.stroke();
      for (let i = 0; i < 21; i++) {
        const tip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        c.fillStyle = `rgba(${GOLD}, ${tip ? 0.95 : 0.6})`;
        c.beginPath();
        c.arc(hand.points[i].x, hand.points[i].y, tip ? 2.6 : 1.5, 0, Math.PI * 2);
        c.fill();
      }
      c.shadowBlur = 0;
      // Cursor: a ring that closes when pinching
      const r = 22 - 14 * hand.pinchAmount; // the ring tightens as the fingers approach
      const glow = c.createRadialGradient(hand.x, hand.y, 0, hand.x, hand.y, 46);
      glow.addColorStop(0, `rgba(${GOLD}, ${0.2 + 0.35 * hand.pinchAmount})`);
      glow.addColorStop(1, `rgba(${GOLD}, 0)`);
      c.fillStyle = glow;
      c.beginPath();
      c.arc(hand.x, hand.y, 46, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = `rgba(${GOLD}, 0.95)`;
      c.lineWidth = 1.5 + 1.8 * hand.pinchAmount;
      c.beginPath();
      c.arc(hand.x, hand.y, r, 0, Math.PI * 2);
      c.stroke();
      // Open palm: a wide ring sweeps closed around the palm while the pose is held.
      if (hand.palmMs > 0) {
        const p = hand.points[9];
        c.strokeStyle = `rgba(${GOLD}, 0.9)`;
        c.lineWidth = 2.5;
        c.beginPath();
        c.arc(p.x, p.y, 54, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, hand.palmMs / 280));
        c.stroke();
      }
      if (Math.random() < 0.5 + hand.speed) this.trail(hand.x, hand.y);
    }

    c.globalCompositeOperation = "lighter";
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vx *= 0.96;
      p.vy = p.vy * 0.96 + 60 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.max;
      c.fillStyle = `rgba(${GOLD}, ${k * 0.9})`;
      c.beginPath();
      c.arc(p.x, p.y, p.size * (0.5 + k), 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
  }
}
