// The reading itself. A model streams an interpretation when a provider is
// configured; otherwise a local reading is composed from the card keywords so
// the app is never a dead end.
//
// Providers, chosen in Settings (each visitor brings their own key, which stays
// in their browser's localStorage and is sent only to that provider):
//   anthropic  Claude through the Anthropic API
//   bedrock    Amazon Bedrock with a Bedrock API key: Claude, or any chat
//              model the account has (GLM, Mistral, …)
//   gemini     Google Gemini, with a Gemini API key

import Anthropic from "@anthropic-ai/sdk";
import { SUIT_THEME, type Drawn, type Spread, type Suit } from "./cards";
import { SECTIONS, topicOf, type CardContent } from "./library";

export type Provider = "anthropic" | "bedrock" | "gemini";

const MODEL = "claude-opus-5-5";
const BEDROCK_MODEL = "anthropic.claude-opus-5-5";
// Optional: a server-side proxy that holds an Anthropic key (see worker/). When
// set at build time, visitors don't need their own key.
const PROXY_URL: string | undefined = import.meta.env.VITE_AI_PROXY_URL || undefined;

export type Turn = Anthropic.Beta.BetaMessageParam;

const stored = (name: string, fallback = "") => ({
  get: () => localStorage.getItem(`huyen-anh.${name}`) ?? fallback,
  set: (v: string) => (v && v !== fallback ? localStorage.setItem(`huyen-anh.${name}`, v) : localStorage.removeItem(`huyen-anh.${name}`)),
});

export const ai = {
  provider: stored("provider", "anthropic") as { get: () => Provider; set: (v: string) => void },
  anthropicKey: stored("api-key"),
  bedrockKey: stored("bedrock-key"),
  bedrockRegion: stored("bedrock-region", "us-east-1"),
  bedrockModel: stored("bedrock-model", BEDROCK_MODEL),
  geminiKey: stored("gemini-key"),
  geminiModel: stored("gemini-model"), // empty = pick the newest Flash model automatically
};

const provider = (): Provider => {
  const p = ai.provider.get();
  return p === "bedrock" || p === "gemini" ? p : "anthropic";
};

export const usingProxy = () => provider() === "anthropic" && !!PROXY_URL && !ai.anthropicKey.get();
export const proxyConfigured = !!PROXY_URL;
export function aiAvailable(): boolean {
  switch (provider()) {
    case "bedrock": return !!ai.bedrockKey.get();
    case "gemini": return !!ai.geminiKey.get();
    default: return !!PROXY_URL || !!ai.anthropicKey.get();
  }
}
// Bedrock model ids are "<vendor>.<model>"; Claude models take a different API from the rest.
const bedrockIsClaude = () => ai.bedrockModel.get().startsWith("anthropic.");
const VENDORS: Record<string, string> = {
  anthropic: "Claude", zai: "GLM", mistral: "Mistral", openai: "GPT", deepseek: "DeepSeek", qwen: "Qwen",
  moonshotai: "Kimi", google: "Gemma", xai: "Grok", minimax: "MiniMax", nvidia: "Nemotron", writer: "Palmyra",
};
const bedrockVendor = () => VENDORS[ai.bedrockModel.get().split(".")[0]] ?? "AI";

/** What to call the reader in the interface, and how to record it. */
export const readerLabel = () => ({ anthropic: "Claude", bedrock: `${bedrockVendor()} · Bedrock`, gemini: "Gemini" })[provider()];
export function readerSource(): "claude" | "gemini" | "other" {
  if (provider() === "gemini") return "gemini";
  return provider() === "bedrock" && !bedrockIsClaude() ? "other" : "claude";
}

const mantle = () => `https://bedrock-mantle.${ai.bedrockRegion.get()}.api.aws/v1`;

export const bedrockVendorOf = (model: string) => VENDORS[model.split(".")[0]] ?? model.split(".")[0];

// Listed but not meant for writing a reading: audio, code, vision-only and moderation models.
const UNSUITED = /voxtral|safeguard|coder|devstral|vision|-vl-|embed/;
// Shown first when available, best first.
const PREFERRED = [
  "anthropic.claude-opus-5-5", "anthropic.claude-opus-5", "anthropic.claude-sonnet-5", "anthropic.claude-opus-4-8",
  "zai.glm-5", "mistral.mistral-large-3-675b-instruct", "deepseek.v3.2", "qwen.qwen3-235b-a22b-2507", "moonshotai.kimi-k2.5",
];
const rank = (m: string) => {
  const i = PREFERRED.indexOf(m);
  return i < 0 ? (m.startsWith("anthropic.") ? PREFERRED.length : PREFERRED.length + 1) : i;
};

/**
 * Find the models this Bedrock key can really run. The catalogue lists every
 * model in the region, including ones the account has no access to, so each
 * candidate gets a one-token request; only those that answer are returned,
 * best first. Costs a fraction of a cent and takes a few seconds.
 */
export async function findBedrockModels(key: string, region: string, onProgress?: (done: number, total: number) => void): Promise<string[]> {
  const base = `https://bedrock-mantle.${region}.api.aws`;
  const auth = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const res = await fetch(`${base}/v1/models`, { headers: auth });
  if (!res.ok) throw Object.assign(new Error("list"), { status: res.status });
  const listed = ((await res.json()) as { data?: { id: string }[] }).data ?? [];
  const candidates = listed.map((m) => m.id).filter((id) => !UNSUITED.test(id));

  const usable: string[] = [];
  let done = 0;
  const queue = [...candidates];
  const worker = async () => {
    for (let id = queue.shift(); id; id = queue.shift()) {
      const claude = id.startsWith("anthropic.");
      try {
        const r = await fetch(claude ? `${base}/anthropic/v1/messages` : `${base}/v1/chat/completions`, {
          method: "POST",
          headers: claude ? { ...auth, "anthropic-version": "2023-06-01" } : auth,
          body: JSON.stringify({ model: id, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
        });
        if (r.ok) usable.push(id);
      } catch {
        // unreachable: treat as not usable
      }
      onProgress?.(++done, candidates.length);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  return usable.sort((x, y) => rank(x) - rank(y) || x.localeCompare(y));
}

const SYSTEM = `Bạn là người đọc bài Tarot của "Huyền Ảnh" — một ứng dụng web nơi người dùng đưa tay vào khung hình camera, tự xào và rút những lá bài Rider–Waite–Smith lơ lửng trong chính căn phòng của họ. Khi bạn bắt đầu viết, họ vừa lật xong các lá và đang nhìn chúng; phần luận giải của bạn hiện ra từng chữ ngay bên cạnh.

Cách đọc bài ở đây:
- Xem Tarot như một tấm gương để người hỏi tự soi, không phải lời tiên tri. Nói về khuynh hướng, lựa chọn và điều họ có thể làm; đừng khẳng định chắc chắn chuyện sẽ xảy ra.
- Hãy cụ thể. Bám vào hình ảnh thật trên lá bài (nhân vật, tư thế, vật trong tay, bầu trời) và nối nó với đúng câu hỏi của người này. Một câu nói riêng cho họ đáng giá hơn ba câu ai nghe cũng thấy đúng.
- Lá ngược là cùng năng lượng ấy nhưng bị nghẽn, hướng vào trong, hoặc đang ở mặt trái — không mặc định là điềm xấu.
- Chú ý các mối liên hệ giữa những lá: lặp lại một chất, nhiều lá Ẩn Chính, các con số, hai lá đối thoại hay mâu thuẫn nhau. Phần này là thứ một bảng tra nghĩa không cho được.
- Từ khoá đi kèm mỗi lá chỉ là điểm tựa; bạn hiểu bộ bài sâu hơn thế, cứ dùng hiểu biết của mình.
- Nếu câu hỏi chạm tới sức khoẻ, pháp lý, tiền bạc lớn, hãy đọc bài ở tầng cảm xúc và lựa chọn, và nói nhẹ một câu rằng quyết định nên dựa vào người có chuyên môn. Nếu người hỏi có vẻ đang khủng hoảng hoặc muốn tự hại, hãy đặt lá bài sang một bên, nói với họ bằng sự quan tâm thật và khuyên họ tìm đến người thân hoặc đường dây hỗ trợ.

Hình thức: tiếng Việt, xưng "mình" gọi "bạn", giọng ấm và điềm tĩnh, không sáo ngữ huyền bí. Mở đầu bằng một hai câu chạm vào câu hỏi (hoặc không khí chung của trải bài nếu họ không hỏi gì). Sau đó mỗi lá một đoạn ngắn dưới tiêu đề dạng "### Vị trí — Tên lá". Tiếp theo là "### Sợi chỉ xuyên suốt" nối các lá thành một câu chuyện (bỏ phần này khi chỉ có một lá). Khép lại bằng một dòng in nghiêng: một câu hỏi để họ tự vấn hoặc một việc nhỏ làm được trong hôm nay. Chỉ dùng tiêu đề ###, **đậm**, *nghiêng*; không bảng, không gạch đầu dòng. Màn hình đọc khá hẹp nên hãy gọn: khoảng 120 từ cho trải một lá, 300 từ cho ba lá, 420 từ cho năm lá.

Khi người dùng hỏi tiếp, trả lời ngắn (dưới 150 từ), không lặp lại cấu trúc trên, và vẫn dựa trên những lá đã rút — không rút thêm lá mới.`;

export function describeDraw(question: string, spread: Spread, drawn: Drawn[]): string {
  const lines = drawn.map((d, i) => {
    const c = d.card;
    const kind = c.arcana === "major" ? "Ẩn Chính" : `Ẩn Phụ, chất ${SUIT_THEME[c.suit as Suit].vi}`;
    return `${i + 1}. Vị trí "${d.position.label}" (${d.position.hint}): ${c.en} — ${c.vi}, ${d.reversed ? "NGƯỢC" : "xuôi"} [${kind}]. Từ khoá: ${d.reversed ? c.rev : c.up}.`;
  });
  const q = question.trim()
    ? `Câu hỏi của người rút bài: "${question.trim()}"`
    : "Người rút bài không đặt câu hỏi cụ thể — họ muốn một thông điệp chung cho lúc này.";
  return `${q}\n\nTrải bài: ${spread.name} (${spread.blurb}).\n${lines.join("\n")}`;
}

export class ReadingError extends Error {
  constructor(message: string, readonly kind: "auth" | "rate" | "network" | "refusal" | "other") {
    super(message);
  }
}

const textOf = (content: Turn["content"]): string =>
  typeof content === "string" ? content : (content ?? []).map((b) => ("text" in b && b.type === "text" ? b.text : "")).join("");

/** Stream one assistant turn from the chosen provider. Appends the reply to `history` on success. */
export function streamTurn(history: Turn[], onText: (full: string) => void, signal: AbortSignal): Promise<string> {
  if (provider() === "gemini") return streamGemini(history, onText, signal);
  if (provider() === "bedrock" && !bedrockIsClaude()) return streamBedrockChat(history, onText, signal);
  return streamClaude(history, onText, signal);
}

async function streamClaude(history: Turn[], onText: (full: string) => void, signal: AbortSignal): Promise<string> {
  const viaBedrock = provider() === "bedrock";
  const name = viaBedrock ? "Bedrock" : "Claude";
  let text = "";
  try {
    let final: { stop_reason: string | null; content: unknown };
    const onDelta = (delta: string) => {
      text += delta;
      onText(text);
    };
    if (viaBedrock) {
      // Loaded on demand: only people who choose Bedrock download its client.
      const { AnthropicBedrockMantle } = await import("@anthropic-ai/bedrock-sdk");
      const client = new AnthropicBedrockMantle({
        awsRegion: ai.bedrockRegion.get(),
        apiKey: ai.bedrockKey.get(),
        dangerouslyAllowBrowser: true, // the visitor's own key, as above
      });
      const stream = client.messages.stream(
        { model: ai.bedrockModel.get(), max_tokens: 16000, system: SYSTEM, messages: history as Anthropic.MessageParam[] },
        { signal },
      );
      stream.on("text", onDelta);
      final = await stream.finalMessage();
    } else {
      const client = new Anthropic({
        apiKey: ai.anthropicKey.get() || "via-proxy",
        baseURL: usingProxy() ? PROXY_URL : undefined,
        // Deliberate: this is a static app. The key is the visitor's own, kept in
        // their browser's localStorage and sent only to the Anthropic API.
        dangerouslyAllowBrowser: true,
      });
      const stream = client.beta.messages.stream(
        {
          model: MODEL,
          max_tokens: 16000,
          system: SYSTEM,
          messages: history,
          output_config: { effort: "medium" },
          // If the model declines, let the API retry on a fallback model in the same call.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
        },
        { signal },
      );
      stream.on("text", onDelta);
      final = await stream.finalMessage();
    }
    if (final.stop_reason === "refusal") {
      throw new ReadingError("Claude đã từ chối luận giải yêu cầu này.", "refusal");
    }
    // Keep the full content (including thinking blocks) so follow-ups replay it unchanged.
    history.push({ role: "assistant", content: final.content as Anthropic.Beta.BetaContentBlockParam[] });
    return text;
  } catch (err) {
    if (err instanceof ReadingError) throw err;
    // The Bedrock client bundles its own copy of these classes, so go by shape rather than instanceof.
    const e = err as { name?: string; status?: number; message?: string };
    if (e.name === "APIUserAbortError" || signal.aborted) throw err;
    if (viaBedrock && e.status === 403 && /not available for this account/i.test(e.message ?? "")) {
      throw new ReadingError(`Tài khoản AWS của bạn chưa được cấp quyền dùng model ${ai.bedrockModel.get()}. Bật nó trong Bedrock → Model access, hoặc chọn model khác trong Cài đặt (ví dụ zai.glm-5 hay mistral.mistral-large-3-675b-instruct).`, "auth");
    }
    if (viaBedrock && e.status === 404) {
      throw new ReadingError(`Model ${ai.bedrockModel.get()} không có ở vùng ${ai.bedrockRegion.get()}. Đổi model hoặc vùng trong Cài đặt.`, "other");
    }
    if (e.status === 401 || e.status === 403) {
      throw new ReadingError("API key không hợp lệ hoặc không có quyền. Kiểm tra lại trong phần Cài đặt.", "auth");
    }
    if (e.status === 429) throw new ReadingError("Đang có quá nhiều yêu cầu. Chờ một chút rồi thử lại nhé.", "rate");
    if (e.name === "APIConnectionError" || e.name === "APIConnectionTimeoutError") {
      throw new ReadingError(`Không kết nối được tới ${name}. Kiểm tra mạng rồi thử lại.`, "network");
    }
    if (typeof e.status === "number") throw new ReadingError(`${name} trả về lỗi (${e.status}). Thử lại sau nhé.`, "other");
    throw new ReadingError("Có lỗi không mong muốn khi luận giải.", "other");
  }
}

// ---- Bedrock, non-Claude models (OpenAI-compatible chat endpoint) -------------

/** Read a server-sent-event stream, calling `onData` with each JSON payload. */
async function readSse(body: ReadableStream<Uint8Array>, onData: (chunk: any) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data && data !== "[DONE]") onData(JSON.parse(data));
    }
  }
}

async function streamBedrockChat(history: Turn[], onText: (full: string) => void, signal: AbortSignal): Promise<string> {
  const model = ai.bedrockModel.get();
  let text = "";
  try {
    const res = await fetch(`${mantle()}/chat/completions`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${ai.bedrockKey.get()}` },
      body: JSON.stringify({
        model,
        stream: true,
        max_tokens: 4096,
        messages: [{ role: "system", content: SYSTEM }, ...history.map((t) => ({ role: t.role, content: textOf(t.content) }))],
      }),
    });
    if (!res.ok || !res.body) {
      const detail = await res.text().catch(() => "");
      throw Object.assign(new Error(detail), { status: res.status });
    }
    let filtered = false;
    await readSse(res.body, (chunk: { choices?: { delta?: { content?: string }; finish_reason?: string | null }[] }) => {
      const choice = chunk.choices?.[0];
      if (choice?.finish_reason === "content_filter") filtered = true;
      if (choice?.delta?.content) {
        text += choice.delta.content;
        onText(text);
      }
    });
    if (!text) throw new ReadingError(filtered ? "Model đã từ chối luận giải yêu cầu này." : "Model không trả về nội dung nào.", filtered ? "refusal" : "other");
    history.push({ role: "assistant", content: text });
    return text;
  } catch (err) {
    if (err instanceof ReadingError) throw err;
    const e = err as { name?: string; status?: number; message?: string };
    if (e.name === "AbortError" || signal.aborted) throw err;
    if (e.status === 403 && /not available for this account/i.test(e.message ?? "")) {
      throw new ReadingError(`Tài khoản AWS của bạn chưa được cấp quyền dùng model ${model}. Chọn model khác trong Cài đặt.`, "auth");
    }
    if (e.status === 404) throw new ReadingError(`Model ${model} không có ở vùng ${ai.bedrockRegion.get()}. Đổi model hoặc vùng trong Cài đặt.`, "other");
    if (e.status === 401 || e.status === 403) throw new ReadingError("Bedrock API key không hợp lệ hoặc không có quyền. Kiểm tra lại trong phần Cài đặt.", "auth");
    if (e.status === 429) throw new ReadingError("Đang có quá nhiều yêu cầu. Chờ một chút rồi thử lại nhé.", "rate");
    if (typeof e.status === "number") throw new ReadingError(`Bedrock trả về lỗi (${e.status}). Thử lại sau nhé.`, "other");
    throw new ReadingError("Không kết nối được tới Bedrock. Kiểm tra mạng rồi thử lại.", "network");
  }
}

// ---- Gemini ----------------------------------------------------------------

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
let geminiModelCache: { key: string; model: string } | null = null;

/** The newest stable Flash model this key can use, unless the user named one. */
async function geminiModel(key: string, signal: AbortSignal): Promise<string> {
  const chosen = ai.geminiModel.get().trim();
  if (chosen) return chosen.replace(/^models\//, "");
  if (geminiModelCache?.key === key) return geminiModelCache.model;
  const res = await fetch(`${GEMINI}/models?pageSize=200`, { headers: { "x-goog-api-key": key }, signal });
  if (!res.ok) throw Object.assign(new Error("gemini-models"), { status: res.status });
  const data = (await res.json()) as { models?: { name: string; supportedGenerationMethods?: string[] }[] };
  const names = (data.models ?? [])
    .filter((m) => m.supportedGenerationMethods?.includes("generateContent"))
    .map((m) => m.name.replace(/^models\//, ""));
  const version = (n: string) => parseFloat(/gemini-(\d+(?:\.\d+)?)/.exec(n)?.[1] ?? "0");
  const flash = names.filter((n) => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => version(b) - version(a));
  const model = flash[0] ?? names.find((n) => n.startsWith("gemini-") && n.includes("flash")) ?? names.find((n) => n.startsWith("gemini-"));
  if (!model) throw Object.assign(new Error("gemini-no-model"), { status: 404 });
  geminiModelCache = { key, model };
  return model;
}

async function streamGemini(history: Turn[], onText: (full: string) => void, signal: AbortSignal): Promise<string> {
  const key = ai.geminiKey.get();
  let text = "";
  try {
    const model = await geminiModel(key, signal);
    const res = await fetch(`${GEMINI}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: "POST",
      signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: history.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: textOf(t.content) }] })),
      }),
    });
    if (!res.ok || !res.body) throw Object.assign(new Error("gemini-http"), { status: res.status });

    let blocked = false;
    await readSse(res.body, (chunk: {
      candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
    }) => {
      if (chunk.promptFeedback?.blockReason) blocked = true;
      const cand = chunk.candidates?.[0];
      if (cand?.finishReason && /SAFETY|PROHIBITED|BLOCKLIST/.test(cand.finishReason)) blocked = true;
      for (const part of cand?.content?.parts ?? []) {
        if (part.text && !part.thought) {
          text += part.text;
          onText(text);
        }
      }
    });
    if (!text) throw new ReadingError(blocked ? "Gemini đã từ chối luận giải yêu cầu này." : "Gemini không trả về nội dung nào.", blocked ? "refusal" : "other");
    history.push({ role: "assistant", content: text });
    return text;
  } catch (err) {
    if (err instanceof ReadingError) throw err;
    const e = err as { name?: string; status?: number };
    if (e.name === "AbortError" || signal.aborted) throw err;
    if (e.status === 400 || e.status === 401 || e.status === 403) {
      throw new ReadingError("Gemini API key không hợp lệ hoặc không có quyền. Kiểm tra lại trong phần Cài đặt.", "auth");
    }
    if (e.status === 404) throw new ReadingError("Không tìm thấy model Gemini đã chọn. Để trống ô model trong Cài đặt để app tự chọn.", "other");
    if (e.status === 429) throw new ReadingError("Gemini đang giới hạn tần suất hoặc hết hạn mức. Chờ một chút rồi thử lại nhé.", "rate");
    if (typeof e.status === "number") throw new ReadingError(`Gemini trả về lỗi (${e.status}). Thử lại sau nhé.`, "other");
    throw new ReadingError("Không kết nối được tới Gemini. Kiểm tra mạng rồi thử lại.", "network");
  }
}

// ---- offline reading -----------------------------------------------------

/**
 * @param library  the long-form card meanings, when they could be loaded; the
 *                 reading then quotes the section that matches the question.
 */
export function offlineReading(question: string, drawn: Drawn[], library?: Map<string, CardContent> | null): string {
  const topic = topicOf(question);
  const topicName = SECTIONS.find(([k]) => k === topic)![1].toLowerCase();
  const out: string[] = [];
  out.push(
    question.trim()
      ? `Với câu hỏi *“${question.trim()}”*, đây là những gì các lá bài gợi ra.`
      : "Bạn không hỏi điều gì cụ thể, nên hãy xem đây là lời nhắn chung cho lúc này.",
  );
  for (const d of drawn) {
    const c = d.card;
    out.push(`### ${d.position.label} — ${c.vi}${d.reversed ? " (ngược)" : ""}`);
    const frame = d.reversed
      ? `Ở vị trí nói về ${d.position.hint}, ${c.vi} xuất hiện ngược: năng lượng của lá đang bị nghẽn hoặc quay vào trong.`
      : `Ở vị trí nói về ${d.position.hint}, ${c.vi} xuất hiện xuôi.`;
    out.push(`${frame} Lá này nói về **${d.reversed ? c.rev : c.up}**.`);
    const side = library?.get(c.id)?.[d.reversed ? "reversed" : "upright"];
    if (side) out.push(topic === "overview" ? side.overview : `${side.overview} Về ${topicName}: ${side[topic].charAt(0).toLowerCase()}${side[topic].slice(1)}`);
  }

  if (drawn.length > 1) {
    const notes: string[] = [];
    const majors = drawn.filter((d) => d.card.arcana === "major").length;
    if (majors >= Math.ceil(drawn.length / 2)) {
      notes.push(`Có ${majors}/${drawn.length} lá Ẩn Chính — đây là chuyện chạm tới những chủ đề lớn của đời bạn, không chỉ là việc thường ngày.`);
    } else if (majors === 0) {
      notes.push("Không có lá Ẩn Chính nào: mọi thứ nằm trong tầm tay và những lựa chọn hằng ngày của bạn.");
    }
    const bySuit = new Map<Suit, number>();
    for (const d of drawn) if (d.card.suit) bySuit.set(d.card.suit, (bySuit.get(d.card.suit) ?? 0) + 1);
    const top = [...bySuit.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] >= 2) {
      notes.push(`Chất ${SUIT_THEME[top[0]].vi} lặp lại ${top[1]} lần, nên trọng tâm nằm ở ${SUIT_THEME[top[0]].theme}.`);
    }
    const rev = drawn.filter((d) => d.reversed).length;
    if (rev > drawn.length / 2) notes.push("Phần lớn các lá nằm ngược: nhiều thứ đang diễn ra bên trong bạn hơn là ở bề mặt.");
    if (notes.length) {
      out.push("### Sợi chỉ xuyên suốt");
      out.push(notes.join(" "));
    }
  }
  const last = drawn[drawn.length - 1];
  out.push(`*Thử tự hỏi: trong “${(last.reversed ? last.card.rev : last.card.up).split(",")[0]}”, điều gì đang đúng với bạn nhất hôm nay?*`);
  return out.join("\n\n");
}
