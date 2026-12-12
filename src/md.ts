// Tiny, safe Markdown subset for streamed readings: headings, bold, italic,
// bullet lists, paragraphs. Everything is escaped first.

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const inline = (s: string) =>
  esc(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");

export function renderMarkdown(src: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "))}</p>`);
    if (list.length) out.push(`<ul>${list.map((l) => `<li>${inline(l)}</li>`).join("")}</ul>`);
    para = [];
    list = [];
  };
  for (const raw of src.split("\n")) {
    const line = raw.trim();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const li = /^[-*•]\s+(.*)$/.exec(line);
    if (!line) flush();
    else if (h) {
      flush();
      out.push(`<h3>${inline(h[2])}</h3>`);
    } else if (/^(-{3,}|\*{3,})$/.test(line)) {
      flush();
      out.push("<hr>");
    } else if (li) {
      if (para.length) flush();
      list.push(li[1]);
    } else {
      if (list.length) flush();
      para.push(line);
    }
  }
  flush();
  return out.join("");
}

/** A reading transcript: Markdown, with the user's follow-up questions marked by a leading ">> ". */
export function renderTranscript(src: string): string {
  return renderMarkdown(src).replace(/<p>&gt;&gt; (.*?)<\/p>/g, '<p class="you">$1</p>');
}

/** Plain-text excerpt of a transcript, for list previews. */
export function excerpt(src: string, max = 200): string {
  const text = src.replace(/^#+\s+.*$/gm, "").replace(/^>> .*$/gm, "").replace(/[*_]/g, "").replace(/\s+/g, " ").trim();
  return text.length > max ? text.slice(0, max).replace(/\s+\S*$/, "") + "…" : text;
}
