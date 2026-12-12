// The reading itself. Claude streams an interpretation when a key (or a proxy)
// is configured; otherwise a local reading is composed from the card keywords
// so the app is never a dead end.

import Anthropic from "@anthropic-ai/sdk";
import { SUIT_THEME, type Drawn, type Spread, type Suit } from "./cards";

const MODEL = "claude-opus-5-5";
const KEY_STORAGE = "huyen-anh.api-key";
// Optional: a server-side proxy that holds the key (see worker/). When set at
// build time, visitors don't need their own key.
const PROXY_URL: string | undefined = import.meta.env.VITE_AI_PROXY_URL || undefined;

export type Turn = Anthropic.Beta.BetaMessageParam;

export const aiKey = {
  get: () => localStorage.getItem(KEY_STORAGE) ?? "",
  set: (k: string) => (k ? localStorage.setItem(KEY_STORAGE, k) : localStorage.removeItem(KEY_STORAGE)),
};

export const aiAvailable = () => !!PROXY_URL || !!aiKey.get();
export const usingProxy = () => !!PROXY_URL && !aiKey.get();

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

/** Stream one assistant turn. Appends the reply to `history` on success. */
export async function streamTurn(history: Turn[], onText: (full: string) => void, signal: AbortSignal): Promise<string> {
  const client = new Anthropic({
    apiKey: aiKey.get() || "via-proxy",
    baseURL: usingProxy() ? PROXY_URL : undefined,
    // Deliberate: this is a static app. The key is the visitor's own, kept in
    // their browser's localStorage and sent only to the Anthropic API.
    dangerouslyAllowBrowser: true,
  });
  let text = "";
  try {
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
    stream.on("text", (delta) => {
      text += delta;
      onText(text);
    });
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      throw new ReadingError("Claude đã từ chối luận giải yêu cầu này.", "refusal");
    }
    // Keep the full content (including thinking blocks) so follow-ups replay it unchanged.
    history.push({ role: "assistant", content: final.content as Anthropic.Beta.BetaContentBlockParam[] });
    return text;
  } catch (err) {
    if (err instanceof ReadingError) throw err;
    if (err instanceof Anthropic.APIUserAbortError) throw err;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      throw new ReadingError("API key không hợp lệ hoặc không có quyền. Kiểm tra lại trong phần Cài đặt.", "auth");
    }
    if (err instanceof Anthropic.RateLimitError) {
      throw new ReadingError("Đang có quá nhiều yêu cầu. Chờ một chút rồi thử lại nhé.", "rate");
    }
    if (err instanceof Anthropic.APIConnectionError) {
      throw new ReadingError("Không kết nối được tới Claude. Kiểm tra mạng rồi thử lại.", "network");
    }
    if (err instanceof Anthropic.APIError) {
      throw new ReadingError(`Claude trả về lỗi (${err.status ?? "?"}). Thử lại sau nhé.`, "other");
    }
    throw new ReadingError("Có lỗi không mong muốn khi luận giải.", "other");
  }
}

// ---- offline reading -----------------------------------------------------

export function offlineReading(question: string, drawn: Drawn[]): string {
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
