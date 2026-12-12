// The table: 78 cards and every formation they move through
// (orbit → stack → fan → spread). Cards are real 3D objects on the Three.js
// stage; layouts are still computed in viewport pixels (the stage maps z = 0
// 1:1 onto the screen), so hit-testing and the DOM labels stay simple.

import type * as THREE from "three";
import { cardImage, type Card, type Drawn, type Spread } from "./cards";
import type { Anchor, Stage } from "./stage3d";

interface Pose {
  x: number; // centre, viewport px
  y: number;
  r: number; // on-screen rotation, degrees clockwise
  s: number; // scale relative to the deck card size
  z?: number; // depth toward the viewer, px
  rx?: number; // extra tumble, radians
}

// Animated channels of a card.
const X = 0, Y = 1, Z = 2, RX = 3, RY = 4, RZ = 5, S = 6, N = 7;

interface TableCard {
  card: Card;
  reversed: boolean;
  obj: THREE.Group;
  front: THREE.MeshPhysicalMaterial;
  slot: number; // -1 while still in the deck
  flipped: boolean;
  fan: Pose | null;
  index: number;
  cur: Float32Array;
  from: Float32Array;
  to: Float32Array;
  t0: number;
  dur: number;
  hop: number; // extra arc toward the viewer mid-flight
  moving: boolean;
  // orbit parameters for the shuffle
  phase: number;
  speed: number;
  rad: number;
  lift: number;
}

export type SpreadMode = "draw" | "reveal" | "reading";

const RATIO = 600 / 350;
const ease = (t: number) => 1 - Math.pow(1 - t, 4);

export class Table {
  private cards: TableCard[] = [];
  private chosen: TableCard[] = [];
  private labels: HTMLElement[] = [];
  private ghosts: HTMLElement[] = [];
  private spread!: Spread;
  private hovered: TableCard | null = null;
  private cw = 100;
  private ch = 171;
  private clock = 0;
  private shuffling = false;
  private energy = 0;
  private mix = 0;
  private tmp = { x: 0, y: 0 };
  mode: SpreadMode = "draw";
  focused = -1;
  deckVisible = false;

  constructor(private root: HTMLElement, private stage: Stage) {}

  get picked() {
    return this.chosen.length;
  }

  get drawn(): Drawn[] {
    return this.chosen.map((c) => ({ card: c.card, reversed: c.reversed, position: this.spread.positions[c.slot] }));
  }

  get allFlipped() {
    return this.chosen.length === this.spread.positions.length && this.chosen.every((c) => c.flipped);
  }

  private measure() {
    const W = innerWidth;
    this.cw = Math.round(Math.max(64, Math.min(124, W / (W < 720 ? 5.4 : 11.5))));
    this.ch = Math.round(this.cw * RATIO);
  }

  clear() {
    for (const c of this.cards) this.stage.removeCard(c.obj, c.front);
    this.cards = [];
    this.chosen = [];
    this.hovered = null;
    this.stage.setHalo(null);
    this.stage.setDim(false);
    this.root.replaceChildren();
    this.deckVisible = false;
    this.shuffling = false;
  }

  /** (Re)build the deck in the given order. */
  build(order: { card: Card; reversed: boolean }[], spread: Spread) {
    this.clear();
    this.spread = spread;
    this.focused = -1;
    this.mode = "draw";
    this.root.dataset.mode = "shuffle";
    this.measure();

    this.ghosts = spread.positions.map(() => {
      const g = document.createElement("div");
      g.className = "ghost";
      this.root.append(g);
      return g;
    });
    this.cards = order.map(({ card, reversed }, i) => {
      const { obj, front } = this.stage.createCard();
      const c: TableCard = {
        card, reversed, obj, front, slot: -1, flipped: false, fan: null, index: i,
        cur: new Float32Array(N), from: new Float32Array(N), to: new Float32Array(N),
        t0: 0, dur: 0, hop: 0, moving: false,
        phase: Math.random() * Math.PI * 2, speed: 0.7 + Math.random() * 0.6, rad: Math.random(), lift: Math.random() * 2 - 1,
      };
      // Cards rise out of the armillary's heart.
      c.cur.set([0, 0, -40, 0, Math.PI, 0, 0.01]);
      this.apply(c);
      return c;
    });
    this.labels = spread.positions.map((p) => {
      const l = document.createElement("div");
      l.className = "slot-label";
      l.innerHTML = `<span class="pos"></span><span class="name"></span>`;
      l.querySelector(".pos")!.textContent = p.label;
      this.root.append(l);
      return l;
    });
    this.deckVisible = true;
    this.shuffling = true;
    this.energy = 0;
    this.mix = 0;
  }

  /** Give the face-down cards their identities once the shuffle is settled. */
  assign(order: { card: Card; reversed: boolean }[]) {
    this.cards.forEach((c, i) => {
      c.card = order[i].card;
      c.reversed = order[i].reversed;
    });
  }

  // ---- animation -----------------------------------------------------------

  private apply(c: TableCard) {
    const v = c.cur;
    c.obj.position.set(v[X], v[Y], v[Z]);
    c.obj.rotation.set(v[RX], v[RY], v[RZ]);
    c.obj.scale.setScalar(v[S]);
  }

  /** Send a card toward a pose given in screen terms. */
  private place(c: TableCard, p: Pose, dur = 0.7, delay = 0, hop = 0) {
    const z = p.z ?? 0;
    const k = this.stage.toWorld(p.x, p.y, z, this.tmp);
    c.from.set(c.cur);
    c.to.set([this.tmp.x, this.tmp.y, z, p.rx ?? 0, c.flipped ? 0 : Math.PI, (-p.r * Math.PI) / 180, p.s * this.cw * k]);
    // Take the short way round for on-screen spin, so cards never whirl needlessly.
    c.from[RZ] = c.to[RZ] + Math.atan2(Math.sin(c.from[RZ] - c.to[RZ]), Math.cos(c.from[RZ] - c.to[RZ]));
    c.from[RX] = Math.atan2(Math.sin(c.from[RX]), Math.cos(c.from[RX]));
    c.t0 = this.clock + delay;
    c.dur = Math.max(0.001, dur);
    c.hop = hop;
    c.moving = true;
  }

  /** Advance all animation. Call once per frame. */
  update(dt: number) {
    this.clock += dt;
    if (this.shuffling) this.orbit(dt);
    for (const c of this.cards) {
      if (!c.moving || this.clock < c.t0) continue;
      const t = Math.min(1, (this.clock - c.t0) / c.dur);
      const e = ease(t);
      for (let i = 0; i < N; i++) c.cur[i] = c.from[i] + (c.to[i] - c.from[i]) * e;
      c.cur[Z] += Math.sin(Math.PI * t) * c.hop;
      if (t >= 1) c.moving = false;
      this.apply(c);
    }
    const h = this.hovered;
    if (h) this.stage.setHalo({ x: h.cur[X], y: h.cur[Y], z: h.cur[Z], rz: h.cur[RZ], w: h.cur[S], h: h.cur[S] * RATIO });
  }

  // ---- shuffle: the deck orbits the armillary --------------------------------

  /** `energy` is 0..1: how hard the user is stirring. */
  swirl(energy: number) {
    this.energy = energy;
  }

  private orbit(dt: number) {
    const W = innerWidth;
    const H = innerHeight;
    this.mix += (Math.min(1, 0.3 + this.energy * 1.3) - this.mix) * Math.min(1, dt * 2.5);
    const R = Math.min(W, H) * 0.4;
    const grow = Math.min(1, this.clock * 0.9); // first second: cards unfurl from the centre
    const TILT = 0.38;
    const cosT = Math.cos(TILT), sinT = Math.sin(TILT);
    for (const c of this.cards) {
      c.phase += dt * c.speed * (0.25 + this.energy * 3.4);
      const a = c.phase;
      const r = R * (0.78 + 0.22 * c.rad) * (0.72 + 0.28 * this.mix) * grow;
      const ox = Math.cos(a) * r * 1.25;
      const oy = c.lift * H * 0.16 * this.mix + Math.sin(a * 2 + c.rad * 6) * H * 0.03;
      const oz = Math.sin(a) * r * 0.85;
      const v = c.cur;
      const k = Math.min(1, dt * 7);
      v[X] += (ox * cosT - oy * sinT - v[X]) * k;
      v[Y] += (ox * sinT + oy * cosT - v[Y]) * k;
      v[Z] += (oz - v[Z]) * k;
      // Face along the orbit, and tumble harder the faster it goes.
      v[RY] = Math.PI + (a + Math.PI / 2) + Math.sin(a * 1.3 + c.rad * 9) * 0.5 * this.mix;
      v[RX] = Math.sin(a * 0.9 + c.rad * 5) * (0.25 + 0.6 * this.mix);
      v[RZ] = TILT + Math.sin(a * 0.7 + c.lift * 4) * 0.35 * this.mix;
      v[S] += (this.cw * 0.82 - v[S]) * k;
      this.apply(c);
    }
  }

  private get deck() {
    return this.cards.filter((c) => c.slot < 0);
  }

  /** Gather the deck into a real stack. */
  pile() {
    this.shuffling = false;
    const cx = innerWidth / 2;
    const cy = innerHeight * 0.52;
    const thick = 0.012 * this.cw * 1.25;
    this.deck.forEach((c, i) => {
      // Normalise the spin picked up in orbit so the card settles face-down by the short way.
      c.cur[RY] = Math.PI + Math.atan2(Math.sin(c.cur[RY] - Math.PI), Math.cos(c.cur[RY] - Math.PI));
      this.place(c, { x: cx + ((i * 13) % 5) - 2, y: cy + ((i * 7) % 5) - 2, r: ((i * 37) % 9) - 4, s: 1.25, z: i * thick }, 0.65, i * 0.003, 30);
    });
  }

  // ---- fan -----------------------------------------------------------------

  fan(stagger = true) {
    const W = innerWidth;
    const H = innerHeight;
    const rows = W < 720 ? 2 : 1;
    const perRow = Math.ceil(this.cards.length / rows);
    const span = Math.min(W * 0.9, 1500) - this.cw;
    const depth = Math.min(H * 0.07, span * 0.06);
    const top = rows === 1 ? H * 0.69 : H * 0.6;
    this.cards.forEach((c, i) => {
      if (c.slot >= 0) return;
      const row = Math.floor(i / perRow);
      const j = i % perRow;
      const m = Math.min(perRow, this.cards.length - row * perRow);
      const t = m > 1 ? (j / (m - 1)) * 2 - 1 : 0;
      // Later cards sit slightly nearer, so the fan overlaps like a real one; the lower row is nearer still.
      c.fan = { x: W / 2 + (t * span) / 2, y: top + row * this.ch * 0.66 + t * t * depth, r: t * 11, s: 1, z: j * 0.45 + row * 40, rx: -0.12 };
      this.place(c, c.fan, 0.9, stagger ? i * 0.008 : 0, stagger ? 40 : 0);
    });
  }

  /** Highlight the deck card nearest to a screen point. Returns whether one is hovered. */
  hoverAt(x: number, y: number): boolean {
    let best: TableCard | null = null;
    let bestD = this.ch * 0.8;
    for (const c of this.cards) {
      if (c.slot >= 0 || !c.fan) continue;
      const d = Math.hypot(x - c.fan.x, (y - c.fan.y) * 0.7);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    this.setHover(best);
    return !!best;
  }

  /** Keyboard access: move the highlight along the fan. */
  hoverStep(dir: number) {
    const deck = this.deck.filter((c) => c.fan);
    if (!deck.length) return;
    const i = this.hovered ? deck.indexOf(this.hovered) : Math.floor(deck.length / 2) - dir;
    this.setHover(deck[(i + dir + deck.length) % deck.length]);
  }

  private setHover(c: TableCard | null) {
    if (c === this.hovered) return;
    const prev = this.hovered;
    this.hovered = c;
    if (prev && prev.slot < 0 && prev.fan) this.place(prev, prev.fan, 0.3);
    if (c?.fan) this.place(c, this.liftedPose(c.fan), 0.18);
    else this.stage.setHalo(null);
  }

  private liftedPose(fan: Pose): Pose {
    const a = (fan.r * Math.PI) / 180;
    const lift = this.ch * 0.34;
    return { x: fan.x + Math.sin(a) * lift, y: fan.y - Math.cos(a) * lift, r: fan.r, s: 1.12, z: (fan.z ?? 0) + 70, rx: -0.3 };
  }

  /** Move the hovered card into the next free slot. Returns its screen position, or null. */
  pickHovered(): { x: number; y: number } | null {
    const c = this.hovered;
    if (!c || this.chosen.length >= this.spread.positions.length) return null;
    this.hovered = null;
    this.stage.setHalo(null);
    c.slot = this.chosen.length;
    this.chosen.push(c);
    this.stage.loadFace(c.obj, c.front, cardImage(c.card), c.reversed);
    this.layoutSpread();
    const p = this.slotPoses()[c.slot];
    this.place(c, { ...p, z: 24 }, 0.95, 0, 170); // a high arc out of the fan
    return { x: p.x, y: p.y };
  }

  dismissDeck() {
    this.deckVisible = false;
    const W = innerWidth;
    const gone = this.deck;
    gone.forEach((c, i) => {
      const f = c.fan ?? { x: W / 2, y: innerHeight, r: 0, s: 1 };
      this.place(c, { x: f.x + (f.x - W / 2) * 0.3, y: innerHeight + this.ch * 1.4, r: f.r * 4, s: 0.9, z: -260, rx: -1.4 }, 1.1, i * 0.005);
    });
    setTimeout(() => {
      for (const c of gone) this.stage.removeCard(c.obj, c.front);
      this.cards = this.cards.filter((c) => c.slot >= 0);
    }, 1800);
  }

  // ---- spread ------------------------------------------------------------

  /** Where the reading sheet sits, so cards can keep clear of it. */
  private region(): { x: number; y: number; w: number; h: number; row: boolean } {
    const W = innerWidth;
    const H = innerHeight;
    if (this.mode === "draw") {
      const rows = W < 720 ? 2 : 1;
      return { x: 0, y: 64, w: W, h: (rows === 1 ? H * 0.52 : H * 0.44) - 64, row: true };
    }
    if (this.mode === "reading") {
      if (W >= 900) return { x: 0, y: 70, w: W - Math.min(480, W * 0.42), h: H - 110, row: false };
      return { x: 0, y: 58, w: W, h: H * 0.4 - 58, row: true };
    }
    return { x: 0, y: 70, w: W, h: H - 190, row: false };
  }

  private stepX = 0;

  private slotPoses(): Pose[] {
    const g = this.region();
    const pos = this.spread.positions;
    // Labels under each card need more room when cards are small and close together.
    const LABEL = g.row && g.w / pos.length < 100 ? 70 : 56;
    const pad = 24;
    const w = g.w - pad * 2;
    let cols: number, rows: number, cell: (i: number) => [number, number];
    if (g.row) {
      cols = pos.length;
      rows = 1;
      cell = (i) => [i - (pos.length - 1) / 2, 0];
    } else {
      const xs = pos.map((p) => p.gx);
      const ys = pos.map((p) => p.gy);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      cols = x1 - x0 + 1;
      rows = y1 - y0 + 1;
      cell = (i) => [pos[i].gx - (x0 + x1) / 2, pos[i].gy - (y0 + y1) / 2];
    }
    const GAP = 1.2;
    const s = Math.max(0.5, Math.min(250 / this.cw, w / (cols * this.cw * GAP), (g.h / rows - LABEL) / this.ch));
    const stepX = (this.stepX = this.cw * s * GAP);
    const stepY = this.ch * s + LABEL;
    const cx = g.x + g.w / 2;
    const cy = g.y + g.h / 2 - LABEL / 2 + 8;
    return pos.map((_, i) => {
      const [ux, uy] = cell(i);
      return { x: cx + ux * stepX, y: cy + uy * stepY, r: 0, s, z: 24 };
    });
  }

  /** Where the armillary should hang for the current layout: behind the heart of the spread. */
  backdrop(): Anchor {
    const g = this.region();
    const r = Math.max(70, this.mode === "draw" ? Math.min(g.w, g.h) * (innerWidth < 720 ? 0.24 : 0.4) : Math.min(Math.max(g.w, g.h) * 0.36, Math.min(innerWidth, innerHeight) * 0.46));
    // Far enough back that no ring ever swings through the cards.
    return { x: g.x + g.w / 2, y: g.y + g.h / 2, z: -(r * 1.7 + 70), r };
  }

  layoutSpread(mode: SpreadMode = this.mode) {
    this.mode = mode;
    const poses = this.slotPoses();
    this.root.dataset.mode = mode;
    poses.forEach((p, i) => {
      const w = this.cw * p.s;
      const h = this.ch * p.s;
      const ghost = this.ghosts[i];
      ghost.style.width = `${w}px`;
      ghost.style.height = `${h}px`;
      ghost.style.transform = `translate(${p.x - w / 2}px, ${p.y - h / 2}px)`;
      ghost.classList.toggle("filled", i < this.chosen.length);
      ghost.classList.toggle("next", i === this.chosen.length);
      const label = this.labels[i];
      label.style.transform = `translate(${p.x}px, ${p.y + h / 2 + 8}px) translateX(-50%)`;
      label.style.width = `${this.stepX - 6}px`;
    });
    this.root.classList.toggle("dense", this.stepX < 100);
    this.chosen.forEach((c) => {
      if (c.slot === this.focused) {
        const f = this.focusBox();
        this.place(c, { x: innerWidth / 2, y: f.cy, r: 0, s: f.w / this.cw, z: 300 }, 0.7, 0, 30);
      } else {
        this.place(c, poses[c.slot], 0.8);
      }
    });
    this.root.classList.toggle("has-focus", this.focused >= 0);
    this.stage.setDim(this.focused >= 0);
  }

  /** Flip a chosen card face-up. Returns its pose for effects, or null if already flipped. */
  flip(slot: number): { x: number; y: number; drawn: Drawn } | null {
    const c = this.chosen[slot];
    if (!c || c.flipped) return null;
    c.flipped = true;
    const label = this.labels[slot];
    label.querySelector(".name")!.textContent = c.card.vi;
    if (c.reversed) label.querySelector(".pos")!.textContent = `${this.spread.positions[slot].label} · ngược`;
    label.classList.add("revealed");
    const p = this.slotPoses()[slot];
    this.place(c, p, 1.0, 0, 130); // turns over in the air, toward the viewer
    return { x: p.x, y: p.y, drawn: this.drawn[slot] };
  }

  /** The slot labels as plain data, for the video recorder (which can't see the DOM). */
  labelInfo(): { x: number; y: number; pos: string; name: string }[] {
    if (!this.spread || this.root.dataset.mode === "shuffle" || this.focused >= 0) return [];
    return this.slotPoses().map((p, i) => {
      const c = this.chosen[i];
      const label = this.spread.positions[i].label + (c?.flipped && c.reversed ? " · ngược" : "");
      return { x: p.x, y: p.y + (this.ch * p.s) / 2 + 8, pos: label, name: c?.flipped ? c.card.vi : "" };
    });
  }

  /** Screen centres of the chosen cards (used by tests and effects). */
  slotCenters() {
    return this.slotPoses().slice(0, this.chosen.length).map((p, i) => ({ x: p.x, y: p.y, flipped: this.chosen[i].flipped }));
  }

  nextUnflipped(): number {
    return this.chosen.findIndex((c) => !c.flipped);
  }

  /** Which chosen card (slot index) is under a screen point, or -1. */
  slotAt(x: number, y: number): number {
    if (this.focused >= 0) return this.focused;
    const poses = this.slotPoses();
    for (let i = this.chosen.length - 1; i >= 0; i--) {
      const p = poses[i];
      if (Math.abs(x - p.x) < (this.cw * p.s) / 2 + 6 && Math.abs(y - p.y) < (this.ch * p.s) / 2 + 6) return i;
    }
    return -1;
  }

  /** Size and position of the enlarged card. */
  focusBox() {
    const w = Math.min(320, innerWidth * 0.66, (innerHeight * 0.52) / RATIO);
    const cy = innerHeight * 0.38;
    return { w, cy, bottom: cy + (w * RATIO) / 2 };
  }

  setFocus(slot: number) {
    this.focused = slot;
    if (this.spread) this.layoutSpread();
  }

  relayout() {
    this.measure();
    if (this.shuffling) return;
    if (this.deckVisible && this.deck.some((c) => c.fan)) this.fan(false);
    else if (this.deckVisible) this.pile();
    if (this.spread) this.layoutSpread();
  }
}
