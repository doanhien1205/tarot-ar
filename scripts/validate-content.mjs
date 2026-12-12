// Checks the card library in src/content/*.json: every one of the 78 cards is
// present exactly once, with the full structure and sensible lengths.
//   node scripts/validate-content.mjs
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "content");
const ids = [
  ...Array.from({ length: 22 }, (_, i) => `m${String(i).padStart(2, "0")}`),
  ...["c", "s", "w", "p"].flatMap((s) => Array.from({ length: 14 }, (_, i) => `${s}${String(i + 1).padStart(2, "0")}`)),
];
const SECTIONS = ["intro", "overview", "work", "love", "money", "health", "spirit"];
const words = (s) => s.trim().split(/\s+/).length;
const problems = [];
const seen = new Map();
let total = 0;

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  let cards;
  try {
    cards = JSON.parse(readFileSync(join(dir, file), "utf8"));
  } catch (e) {
    problems.push(`${file}: invalid JSON (${e.message})`);
    continue;
  }
  if (!Array.isArray(cards)) { problems.push(`${file}: top level must be an array`); continue; }
  for (const c of cards) {
    const at = `${file} ${c?.id}`;
    const bad = (msg) => problems.push(`${at}: ${msg}`);
    if (!ids.includes(c.id)) { bad("unknown id"); continue; }
    if (seen.has(c.id)) bad(`duplicate (also in ${seen.get(c.id)})`);
    seen.set(c.id, file);
    const str = (v, lo, hi, name) => {
      if (typeof v !== "string" || !v.trim()) return bad(`${name} missing`);
      const n = words(v);
      total += n;
      if (n < lo || n > hi) bad(`${name} has ${n} words (want ${lo}-${hi})`);
    };
    if (!Array.isArray(c.keywords) || c.keywords.length !== 4) bad("keywords must have 4 items");
    else c.keywords.forEach((k, i) => str(k, 1, 5, `keywords[${i}]`));
    if (!Array.isArray(c.inAction) || c.inAction.length !== 4) bad("inAction must have 4 groups");
    else c.inAction.forEach((g, i) => {
      str(g?.theme, 2, 9, `inAction[${i}].theme`);
      if (!Array.isArray(g?.points) || g.points.length !== 4) bad(`inAction[${i}].points must have 4 items`);
      else g.points.forEach((p, j) => str(p, 3, 16, `inAction[${i}].points[${j}]`));
    });
    str(c.description, 80, 150, "description");
    if (typeof c.description === "string" && c.description.split(/\n\n/).length !== 2) bad("description must be two paragraphs");
    for (const kind of ["reinforce", "oppose"]) {
      const list = c.pairs?.[kind];
      if (!Array.isArray(list) || list.length !== 2) { bad(`pairs.${kind} must have 2 items`); continue; }
      for (const p of list) {
        if (!ids.includes(p?.id) || p.id === c.id) bad(`pairs.${kind} has a bad id ${p?.id}`);
        str(p?.why, 3, 14, `pairs.${kind} why`);
      }
    }
    for (const side of ["upright", "reversed"]) {
      for (const sec of SECTIONS) str(c[side]?.[sec], 22, 52, `${side}.${sec}`);
      const extra = Object.keys(c[side] ?? {}).filter((k) => !SECTIONS.includes(k));
      if (extra.length) bad(`${side} has unexpected keys ${extra}`);
    }
  }
}
for (const id of ids) if (!seen.has(id)) problems.push(`missing card ${id}`);
console.log(`${seen.size}/78 cards, ${total} words`);
if (problems.length) {
  console.log(problems.slice(0, 80).join("\n"));
  if (problems.length > 80) console.log(`… and ${problems.length - 80} more`);
  process.exit(1);
}
console.log("content OK");
