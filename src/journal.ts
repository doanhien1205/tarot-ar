// The journal: every finished reading, kept in this browser. Works with no
// account and no network; signing in additionally mirrors entries to the cloud
// (see cloud.ts).

export interface SavedReading {
  id: string;
  createdAt: number; // ms since epoch
  question: string;
  spreadId: string;
  cards: { id: string; reversed: boolean }[];
  reading: string; // the transcript, in the app's small Markdown subset
  source: "claude" | "gemini" | "other" | "offline";
}

const KEY = "huyen-anh.journal";
const MAX = 60;

export const journal = {
  list(): SavedReading[] {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  },
  /** Insert or replace by id; newest first. */
  upsert(r: SavedReading) {
    const all = [r, ...this.list().filter((x) => x.id !== r.id)].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX);
    try {
      localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
      // Storage full or unavailable: the reading is still on screen, just not kept.
    }
  },
  remove(id: string) {
    localStorage.setItem(KEY, JSON.stringify(this.list().filter((x) => x.id !== id)));
  },
};

export const newId = () => crypto.randomUUID();
