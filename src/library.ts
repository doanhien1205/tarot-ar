// The card library: long-form meanings for all 78 cards, written for this app
// (src/content/*.json, checked by scripts/validate-content.mjs). It is loaded
// on demand, in one go, the first time anything needs it.

export const SECTIONS = [
  ["intro", "Dẫn nhập"],
  ["overview", "Tổng quan"],
  ["work", "Công việc"],
  ["love", "Tình yêu"],
  ["money", "Tài chính"],
  ["health", "Sức khỏe"],
  ["spirit", "Tinh thần"],
] as const;

export type SectionKey = (typeof SECTIONS)[number][0];
export type Side = Record<SectionKey, string>;

export interface CardContent {
  id: string;
  keywords: string[];
  inAction: { theme: string; points: string[] }[];
  description: string;
  pairs: Record<"reinforce" | "oppose", { id: string; why: string }[]>;
  upright: Side;
  reversed: Side;
}

const files = import.meta.glob<{ default: CardContent[] }>("./content/*.json");
let cache: Promise<Map<string, CardContent>> | null = null;

export function loadLibrary(): Promise<Map<string, CardContent>> {
  cache ??= Promise.all(Object.values(files).map((load) => load())).then(
    (groups) => new Map(groups.flatMap((g) => g.default).map((c) => [c.id, c])),
  );
  cache.catch(() => (cache = null)); // allow a retry after a failed load
  return cache;
}

/** Which life area a question is about, so a reading can quote the matching section. */
export function topicOf(question: string): SectionKey {
  const q = question.toLowerCase();
  const has = (...words: string[]) => words.some((w) => q.includes(w));
  if (has("yêu", "tình", "người ấy", "hôn nhân", "vợ", "chồng", "bạn trai", "bạn gái", "crush", "chia tay", "cưới")) return "love";
  if (has("tiền", "tài chính", "lương", "đầu tư", "nợ", "kinh doanh", "buôn bán", "thu nhập", "mua nhà")) return "money";
  if (has("công việc", "việc làm", "sự nghiệp", "nghề", "sếp", "đồng nghiệp", "đổi việc", "nghỉ việc", "thăng chức", "học", "thi")) return "work";
  if (has("sức khỏe", "sức khoẻ", "bệnh", "giấc ngủ", "cơ thể", "mệt")) return "health";
  if (has("tinh thần", "tâm linh", "bình an", "ý nghĩa", "nội tâm")) return "spirit";
  return "overview";
}
