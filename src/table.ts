// The table: 78 card elements and every layout they move through
// (pile → shuffle swirl → fan → spread). Cards are plain DOM with CSS
// transforms; the camera feed shows through behind them.

import { cardImage, type Card, type Drawn, type Spread } from "./cards";

interface Pose {
  x: number; // centre, viewport px
  y: number;
  r: number; // degrees
  s: number; // scale relative to base card size
}

interface TableCard {
  card: Card;
  reversed: boolean;
  el: HTMLElement;
  slot: number; // -1 while still in the deck
  flipped: boolean;
  fan: Pose | null;
  w: number; // layout box width, px
}

export type SpreadMode = "draw" | "reveal" | "reading";

const RATIO = 600 / 350;
// Drawn cards get a large layout box and are scaled *down* into place, so they
// stay sharp when enlarged (a scaled-up layer would be rasterized blurry).
const BIG = 320;

export class Table {
  private cards: TableCard[] = [];
  private chosen: TableCard[] = [];
  private labels: HTMLElement[] = [];
  private ghosts: HTMLElement[] = [];
  private spread!: Spread;
  private hovered: TableCard | null = null;
  private cw = 100;
  private ch = 171;
  mode: SpreadMode = "draw";
  focused = -1;
  deckVisible = false;

  constructor(private root: HTMLElement) {}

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
    this.root.style.setProperty("--cw", `${this.cw}px`);
    this.root.style.setProperty("--ch", `${this.ch}px`);
  }

  /** (Re)build the deck in the given order. */
  build(order: { card: Card; reversed: boolean }[], spread: Spread) {
    this.root.replaceChildren();
    this.spread = spread;
    this.chosen = [];
    this.hovered = null;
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
      const el = document.createElement("div");
      el.className = "card";
      el.style.zIndex = String(i + 1);
      el.innerHTML = `<div class="card-inner"><div class="face back"></div></div>`;
      this.root.append(el);
      return { card, reversed, el, slot: -1, flipped: false, fan: null, w: this.cw };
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
  }

  /** Give the face-down cards their identities once the shuffle is settled. */
  assign(order: { card: Card; reversed: boolean }[]) {
    this.cards.forEach((c, i) => {
      c.card = order[i].card;
      c.reversed = order[i].reversed;
    });
  }

  private place(c: TableCard, p: Pose, dur = 0.7, delay = 0) {
    const el = c.el;
    el.style.transitionDuration = `${dur}s`;
    el.style.transitionDelay = `${delay}s`;
    const k = this.cw / c.w; // p.s is in units of the small deck card
    el.style.transform = `translate(${p.x - c.w / 2}px, ${p.y - (c.w * RATIO) / 2}px) rotate(${p.r}deg) scale(${p.s * k})`;
  }

  private get deck() {
    return this.cards.filter((c) => c.slot < 0);
  }

  // ---- shuffle -----------------------------------------------------------

  pile(instant = false) {
    const cx = innerWidth / 2;
    const cy = innerHeight * 0.5;
    this.deck.forEach((c, i) => {
      this.place(c, { x: cx + ((i % 7) - 3) * 0.6, y: cy - i * 0.12, r: ((i * 37) % 9) - 4, s: 1.25 }, instant ? 0 : 0.6, 0);
    });
  }

  /** Throw a handful of cards into a swirl. `energy` is 0..1. */
  swirl(energy: number) {
    const deck = this.deck;
    const cx = innerWidth / 2;
    const cy = innerHeight * 0.5;
    const R = Math.min(innerWidth, innerHeight) * 0.42;
    const n = Math.round(6 + energy * 14);
    for (let k = 0; k < n; k++) {
      const c = deck[Math.floor(Math.random() * deck.length)];
      if (energy < 0.06) {
        this.place(c, { x: cx, y: cy, r: Math.random() * 10 - 5, s: 1.25 }, 0.7);
        continue;
      }
      const a = Math.random() * Math.PI * 2;
      const d = R * (0.15 + Math.random() * 0.85) * Math.min(1, 0.35 + energy);
      this.place(c, { x: cx + Math.cos(a) * d * 1.15, y: cy + Math.sin(a) * d * 0.8, r: Math.random() * 360 - 180, s: 1.05 }, 0.55);
      c.el.style.zIndex = String(1 + Math.floor(Math.random() * 78));
    }
  }

  // ---- fan ---------------------------------------------------------------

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
      c.fan = { x: W / 2 + (t * span) / 2, y: top + row * this.ch * 0.66 + t * t * depth, r: t * 11, s: 1 };
      c.el.style.zIndex = String(i + 1);
      this.place(c, c.fan, 0.8, stagger ? i * 0.007 : 0);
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
    if (prev && prev.slot < 0 && prev.fan) {
      prev.el.classList.remove("hover");
      this.place(prev, prev.fan, 0.25);
    }
    if (c?.fan) {
      c.el.classList.add("hover");
      this.place(c, this.liftedPose(c.fan), 0.16);
    }
  }

  private liftedPose(fan: Pose): Pose {
    const a = (fan.r * Math.PI) / 180;
    const lift = this.ch * 0.34;
    return { x: fan.x + Math.sin(a) * lift, y: fan.y - Math.cos(a) * lift, r: fan.r, s: 1.12 };
  }

  /** Move the hovered card into the next free slot. Returns its screen position, or null. */
  pickHovered(): { x: number; y: number } | null {
    const c = this.hovered;
    if (!c || this.chosen.length >= this.spread.positions.length) return null;
    this.hovered = null;
    c.el.classList.remove("hover");
    c.slot = this.chosen.length;
    this.chosen.push(c);
    c.el.classList.add("chosen");
    c.el.style.zIndex = String(200 + c.slot);
    // Front face is only created for cards that are actually drawn.
    const front = document.createElement("div");
    front.className = "face front" + (c.reversed ? " reversed" : "");
    const img = new Image();
    img.src = cardImage(c.card);
    img.alt = "";
    img.draggable = false;
    front.append(img);
    c.el.firstElementChild!.append(front);
    c.el.dataset.slot = String(c.slot);
    // Swap to the large box without a visible jump, then let it fly to its slot.
    c.w = BIG;
    c.el.style.transition = "none";
    c.el.style.width = `${BIG}px`;
    c.el.style.height = `${BIG * RATIO}px`;
    if (c.fan) this.place(c, this.liftedPose(c.fan), 0);
    void c.el.offsetWidth;
    c.el.style.transition = "";
    this.layoutSpread();
    const p = this.slotPoses()[c.slot];
    return { x: p.x, y: p.y };
  }

  dismissDeck() {
    this.deckVisible = false;
    const W = innerWidth;
    this.deck.forEach((c, i) => {
      const f = c.fan ?? { x: W / 2, y: innerHeight, r: 0, s: 1 };
      this.place(c, { x: f.x + (f.x - W / 2) * 0.25, y: innerHeight + this.ch, r: f.r * 3, s: 0.9 }, 0.9, i * 0.004);
      c.el.classList.add("gone");
    });
    setTimeout(() => this.deck.forEach((c) => c.el.remove()), 1600);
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
      return { x: cx + ux * stepX, y: cy + uy * stepY, r: 0, s };
    });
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
        this.place(c, { x: innerWidth / 2, y: f.cy, r: 0, s: f.w / this.cw }, 0.6);
        c.el.style.zIndex = "400";
        c.el.classList.add("focus");
      } else {
        c.el.classList.remove("focus");
        this.place(c, poses[c.slot], 0.8);
        c.el.style.zIndex = String(200 + c.slot);
      }
    });
    this.root.classList.toggle("has-focus", this.focused >= 0);
  }

  /** Flip a chosen card face-up. Returns its pose for effects, or null if already flipped. */
  flip(slot: number): { x: number; y: number; drawn: Drawn } | null {
    const c = this.chosen[slot];
    if (!c || c.flipped) return null;
    c.flipped = true;
    c.el.classList.add("flipped");
    const label = this.labels[slot];
    label.querySelector(".name")!.textContent = c.card.vi;
    if (c.reversed) label.querySelector(".pos")!.textContent = `${this.spread.positions[slot].label} · ngược`;
    label.classList.add("revealed");
    const p = this.slotPoses()[slot];
    return { x: p.x, y: p.y, drawn: this.drawn[slot] };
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
    this.layoutSpread();
  }

  relayout() {
    this.measure();
    if (this.deckVisible && this.deck.some((c) => c.fan)) this.fan(false);
    else if (this.deckVisible) this.pile(true);
    if (this.spread) this.layoutSpread();
  }
}
