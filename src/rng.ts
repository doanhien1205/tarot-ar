// Seedable shuffle. The seed mixes OS randomness with "ritual entropy" the app
// gathers while the user shuffles (hand motion, pixel noise from the camera).

export class Entropy {
  private h = 0x811c9dc5;
  mix(n: number) {
    // FNV-1a over the 32 bits of n
    for (let i = 0; i < 4; i++) {
      this.h ^= (n >>> (i * 8)) & 0xff;
      this.h = Math.imul(this.h, 0x01000193);
    }
  }
  mixFloat(f: number) {
    this.mix(Math.floor(f * 1e6) | 0);
  }
  seed(): number {
    const os = new Uint32Array(1);
    crypto.getRandomValues(os);
    return (this.h ^ os[0]) >>> 0;
  }
}

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: readonly T[], rand: () => number): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
