import "@fontsource/cormorant-garamond/vietnamese-500.css";
import "@fontsource/cormorant-garamond/latin-500.css";
import "@fontsource/cormorant-garamond/vietnamese-600.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "./style.css";

import { Camera } from "./camera";
import { CARDS, SPREADS, type Drawn, type Spread } from "./cards";
import { Fx } from "./fx";
import { HandTracker, type HandState } from "./hands";
import { cloudConfigured, currentAccount, ensureWatching, googleButton, initHub, onAccountChange, openCard, openHub, openPublish, signInAvailable } from "./hub";
import { loadLibrary } from "./library";
import { journal, newId, type SavedReading } from "./journal";
import { renderTranscript } from "./md";
import { saveReading as saveToCloud } from "./cloud";
import { ai, aiAvailable, bedrockVendorOf, describeDraw, findBedrockModels, offlineReading, readerLabel, readerSource, ReadingError, streamTurn, usingProxy, type Turn } from "./reading";
import { Recorder, shareVideo } from "./recorder";
import { Entropy, mulberry32, shuffled } from "./rng";
import { setSoundEnabled, sfx, unlockSound } from "./sound";
import { Stage, type Anchor } from "./stage3d";
import { Table } from "./table";

type Phase = "intro" | "shuffle" | "draw" | "reveal" | "reading";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const camera = new Camera($<HTMLVideoElement>("cam"));
const hands = new HandTracker(camera);
const stage = new Stage($<HTMLCanvasElement>("three"));
const table = new Table($("table"), stage);
const fxCanvas = $<HTMLCanvasElement>("fx");
const fx = new Fx(fxCanvas);

const prefs = {
  get reversed() { return localStorage.getItem("huyen-anh.reversed") !== "0"; },
  set reversed(v: boolean) { localStorage.setItem("huyen-anh.reversed", v ? "1" : "0"); },
  get record() { return localStorage.getItem("huyen-anh.record") === "1"; },
  set record(v: boolean) { localStorage.setItem("huyen-anh.record", v ? "1" : "0"); },
  get sound() { return localStorage.getItem("huyen-anh.sound") !== "0"; },
  set sound(v: boolean) { localStorage.setItem("huyen-anh.sound", v ? "1" : "0"); },
};
setSoundEnabled(prefs.sound);

let phase: Phase = "intro";
let spread: Spread = SPREADS[1];
let question = "";
let entropy = new Entropy();
let progress = 0; // shuffle meter, 0..1
let energy = 0; // current shuffle energy, 0..1
let pointerEnergy = 0;
let lastSwirl = 0;
let lastSample = 0;
let handSeen = false;
let history: Turn[] = [];
let transcript = ""; // markdown shown in the sheet
let abort: AbortController | null = null;
let busy = false;
let current: SavedReading | null = null; // the reading on screen, once it exists
let videoBlob: Blob | null = null;
const recorder = new Recorder();
let lastFlipAt = 0;
let revealAt = 0;
let run = 0; // bumped on every new reading, so stale timers and awaits can bail out

// ---- small UI helpers ------------------------------------------------------

function setPhase(p: Phase) {
  phase = p;
  document.body.dataset.phase = p;
  $("btn-restart").hidden = p === "intro";
  $("meter").hidden = p !== "shuffle";
  updateHint();
}

let toastTimer = 0;
function toast(msg: string, ms = 4200) {
  const t = $("toast");
  t.textContent = msg;
  // Re-open the popover each time so it lands on top of whatever dialog is showing.
  if (t.matches(":popover-open")) t.hidePopover();
  t.showPopover();
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.matches(":popover-open") && t.hidePopover(), ms);
}

function setStatus(text: string, live = false) {
  const s = $("status");
  s.hidden = !text;
  s.textContent = text;
  s.classList.toggle("live", live);
}

function updateHint() {
  const h = hands.ready && camera.active;
  const left = spread.positions.length - table.picked;
  const text: Record<Phase, string> = {
    intro: "",
    shuffle: h ? "Khua bàn tay trước ống kính để <b>xào bài</b>" : "Vuốt qua lại trên màn hình để <b>xào bài</b>",
    draw: h
      ? `Chỉ vào lá bài gọi bạn rồi <b>chụm hai ngón</b> để rút · còn ${left} lá`
      : `<b>Chạm</b> vào lá bài gọi bạn · còn ${left} lá`,
    reveal: h ? "<b>Xoè bàn tay</b> để lật từng lá" : "<b>Chạm</b> vào từng lá để lật",
    reading: "",
  };
  $("hint").innerHTML = text[phase];
}

// ---- intro -----------------------------------------------------------------

const spreadsEl = $("spreads");
SPREADS.forEach((s) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "spread-opt";
  b.setAttribute("role", "radio");
  b.setAttribute("aria-checked", String(s === spread));
  b.innerHTML = `<b></b><small></small>`;
  b.querySelector("b")!.textContent = s.name;
  b.querySelector("small")!.textContent = s.blurb;
  b.onclick = () => {
    spread = s;
    spreadsEl.querySelectorAll(".spread-opt").forEach((o) => o.setAttribute("aria-checked", String(o === b)));
  };
  spreadsEl.append(b);
});

async function startCamera() {
  try {
    await camera.start();
    document.body.classList.add("cam");
    $("btn-flipcam").hidden = false;
  } catch {
    toast("Không mở được camera — bạn vẫn có thể chạm để chơi.");
    setStatus("Camera tắt · chạm để chơi");
    return;
  }
  if (!hands.ready) {
    setStatus("Đang đánh thức thị giác…");
    try {
      await hands.load();
      setStatus("Đưa bàn tay vào khung hình");
    } catch {
      setStatus("Không tải được nhận diện tay · chạm để chơi");
    }
    updateHint();
  }
}

async function begin(withCamera: boolean) {
  unlockSound();
  $<HTMLButtonElement>("btn-start").disabled = true;
  try {
    await stage.ready;
  } catch {
    toast("Không tải được cảnh 3D. Hãy tải lại trang.");
    return;
  } finally {
    $<HTMLButtonElement>("btn-start").disabled = false;
  }
  question = $<HTMLTextAreaElement>("question").value;
  // iOS only hands out motion data after an explicit, gesture-initiated request.
  const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
  DOE?.requestPermission?.().catch(() => {});
  if (withCamera && !camera.active) void startCamera();
  else if (!camera.active) setStatus("Camera tắt · chạm để chơi");

  run++;
  prefs.record = Recorder.supported && $<HTMLInputElement>("opt-record").checked;
  videoBlob = null;
  $("btn-video").hidden = true;
  if (prefs.record) $("rec").hidden = !recorder.start();

  entropy = new Entropy();
  progress = 0;
  energy = 0;
  table.build(CARDS.map((card) => ({ card, reversed: false })), spread);
  setPhase("shuffle");
}

$("btn-start").onclick = () => void begin(true);
$("btn-start-nocam").onclick = () => void begin(false);
$("btn-skip").onclick = () => finishShuffle();
$("btn-flipcam").onclick = () => camera.flip().catch(() => toast("Không đổi được camera."));

// ---- shuffle → draw --------------------------------------------------------

const sampler = document.createElement("canvas");
sampler.width = sampler.height = 8;
const samplerCtx = sampler.getContext("2d", { willReadFrequently: true })!;

/** Fold a little sensor noise from the camera into the shuffle seed. */
function sampleCamera() {
  if (!camera.active || camera.video.readyState < 2) return;
  samplerCtx.drawImage(camera.video, 0, 0, 8, 8);
  const px = samplerCtx.getImageData(0, 0, 8, 8).data;
  for (let i = 0; i < px.length; i += 4) entropy.mix((px[i] << 16) | (px[i + 1] << 8) | px[i + 2]);
}

let settling = false;
async function finishShuffle() {
  if (phase !== "shuffle" || settling) return;
  const mine = run;
  settling = true;
  $("meter").hidden = true;
  $("hint").innerHTML = "";
  const forced = new URLSearchParams(location.search).get("seed");
  const seed = forced !== null ? Number(forced) >>> 0 : entropy.seed();
  const rand = mulberry32(seed);
  const reversals = prefs.reversed;
  table.assign(shuffled(CARDS, rand).map((card) => ({ card, reversed: reversals && rand() < 0.33 })));
  table.pile();
  await sleep(750);
  if (mine !== run) return void (settling = false);
  table.layoutSpread("draw");
  table.fan();
  sfx.spread();
  await sleep(900);
  settling = false;
  if (mine === run) setPhase("draw");
}

function pick() {
  const at = table.pickHovered();
  if (!at) return;
  sfx.pick();
  stage.kick(0.35);
  fx.burst(at.x, at.y, 22, 0.6);
  updateHint();
  if (table.picked === spread.positions.length) {
    const mine = run;
    setTimeout(() => {
      if (mine !== run) return;
      table.dismissDeck();
      table.layoutSpread("reveal");
      revealAt = performance.now();
      setPhase("reveal");
    }, 700);
  }
}

// ---- reveal → reading ------------------------------------------------------

/** Turn a chosen card face-up. Returns false if it already was. */
function flip(slot: number): boolean {
  const r = table.flip(slot);
  if (!r) return false;
  lastFlipAt = performance.now();
  sfx.flip();
  stage.kick(1);
  fx.burst(r.x, r.y, 60, 1);
  const mine = run;
  if (table.allFlipped) setTimeout(() => mine === run && void startReading(), 1700);
  return true;
}

function showFocus(slot: number) {
  const cap = $("focus-caption");
  table.setFocus(slot);
  document.body.classList.toggle("focusing", slot >= 0);
  if (slot < 0) {
    cap.hidden = true;
    return;
  }
  const d: Drawn = table.drawn[slot];
  cap.innerHTML = `<div class="en"></div><h3></h3><p></p>`;
  cap.querySelector(".en")!.textContent = `${d.position.label} · ${d.card.en}`;
  cap.querySelector("h3")!.textContent = d.card.vi + (d.reversed ? " · ngược" : "");
  cap.querySelector("p")!.textContent = d.reversed ? d.card.rev : d.card.up;
  const more = document.createElement("button");
  more.className = "link-btn";
  more.textContent = "Đọc ý nghĩa đầy đủ";
  more.onclick = () => openCard(d.card.id, d.reversed);
  cap.append(more);
  cap.style.top = `${table.focusBox().bottom + 16}px`;
  cap.hidden = false;
}

const readingEl = $("reading");

function renderReading(pending = false) {
  readingEl.innerHTML =
    renderTranscript(transcript) +
    (pending ? `<p class="pending">Đang chiêm nghiệm các lá bài…</p>` : "");
}

async function typeOut(text: string, signal: AbortSignal) {
  const words = text.split(/(?<=\s)/);
  const base = transcript;
  for (let i = 0; i < words.length && !signal.aborted; i += 3) {
    transcript = base + words.slice(0, i + 3).join("");
    renderReading();
    await sleep(40);
  }
  transcript = base + text;
  renderReading();
}

async function runOffline(reason?: string) {
  $("source").textContent = "Ngoại tuyến";
  $("followup").hidden = true;
  const notice = $("notice");
  notice.innerHTML = `<span></span> <button type="button">Mở cài đặt</button>`;
  notice.querySelector("span")!.textContent =
    reason ?? "Đây là bản luận giải ngoại tuyến từ ý nghĩa gốc của các lá. Thêm API key (Claude, Bedrock hoặc Gemini) để AI đọc riêng cho câu hỏi của bạn.";
  notice.querySelector("button")!.onclick = openSettings;
  notice.hidden = false;
  abort = new AbortController();
  const mine = run;
  const library = await loadLibrary().catch(() => null);
  if (mine !== run) return;
  await typeOut(offlineReading(question, table.drawn, library), abort.signal);
  if (mine === run) persist("offline");
}

/** Keep the reading on screen in the journal (and in the account, when signed in). */
function persist(source: SavedReading["source"]) {
  if (!current || !transcript.trim()) return;
  current.reading = transcript.trim();
  current.source = source;
  journal.upsert(current);
  void syncCurrent();
}

// ---- where the reading was saved, and the way into an account ---------------

let cloudState: "none" | "saving" | "saved" | "failed" = "none";

async function syncCurrent() {
  if (!current?.reading || !currentAccount()) {
    cloudState = "none";
    return renderSaveBar();
  }
  cloudState = "saving";
  renderSaveBar();
  cloudState = await saveToCloud(current).then(() => "saved" as const, () => "failed" as const);
  renderSaveBar();
}

function renderSaveBar() {
  const bar = $("save-bar");
  bar.hidden = !current?.reading;
  if (bar.hidden) return;
  const span = (cls: string, text: string) => Object.assign(document.createElement("span"), { className: cls, textContent: text });
  const button = (text: string, onClick: () => void, cls = "ghost-btn small") => Object.assign(document.createElement("button"), { type: "button", className: cls, textContent: text, onclick: onClick });
  const journalLink = button("Mở nhật ký", () => openHub("journal"), "link-btn");
  const account = currentAccount();
  bar.replaceChildren();
  if (!cloudConfigured || !account) {
    bar.append(span("tick", "✓"), span("grow", cloudConfigured && signInAvailable
      ? "Đã lưu trên máy này. Đăng nhập để giữ theo tài khoản và chia sẻ lên cộng đồng."
      : "Đã lưu vào nhật ký trên máy này."));
    bar.append(cloudConfigured && signInAvailable ? googleButton("Đăng nhập") : journalLink);
  } else if (cloudState === "failed") {
    bar.append(span("grow", "Đã lưu trên máy này, nhưng chưa lưu được lên tài khoản."), button("Thử lại", () => void syncCurrent()));
  } else if (cloudState === "saving") {
    bar.append(span("grow", "Đang lưu vào tài khoản…"));
  } else {
    bar.append(span("tick", "✓"), span("grow", `Đã lưu vào tài khoản của ${account.name}.`), button("Đăng lên cộng đồng", () => current && openPublish(current), "ghost-btn small accent"));
  }
}
onAccountChange(() => void syncCurrent());

async function runAI(userText: string) {
  busy = true;
  $("source").textContent = readerLabel();
  $("notice").hidden = true;
  $("followup").hidden = false;
  $("followup").querySelector<HTMLButtonElement>(".send")!.disabled = true;
  history.push({ role: "user", content: userText });
  const base = transcript;
  renderReading(true);
  abort = new AbortController();
  try {
    await streamTurn(history, (full) => {
      transcript = base + full;
      renderReading();
    }, abort.signal);
    transcript += "\n\n";
    persist(readerSource());
  } catch (err) {
    history.pop(); // the user turn that got no answer
    transcript = base;
    if (err instanceof ReadingError) {
      if (history.length === 0) {
        await runOffline(`${err.message} Tạm thời đây là bản luận giải ngoại tuyến.`);
      } else {
        renderReading();
        toast(err.message);
      }
    } else {
      renderReading(); // aborted: user moved on
    }
  } finally {
    busy = false;
    $("followup").querySelector<HTMLButtonElement>(".send")!.disabled = false;
  }
}

async function startReading() {
  if (phase !== "reveal") return;
  showFocus(-1);
  setPhase("reading");
  history = [];
  transcript = "";
  readingEl.innerHTML = "";
  current = {
    id: newId(), createdAt: Date.now(), question: question.trim(), spreadId: spread.id,
    cards: table.drawn.map((d) => ({ id: d.card.id, reversed: d.reversed })), reading: "", source: "offline",
  };
  $("save-bar").hidden = true;
  ensureWatching(); // fetch the sign-in SDK now, so the button is ready when the reading ends
  // Let the video run on a moment so it ends on the finished spread, then wrap it up.
  if (recorder.recording) {
    const mine = run;
    setTimeout(async () => {
      if (mine !== run) return;
      videoBlob = await recorder.stop();
      $("rec").hidden = true;
      $("btn-video").hidden = !videoBlob;
    }, 2600);
  }
  const sheet = $("sheet");
  sheet.classList.remove("collapsed");
  sheet.hidden = false;
  table.layoutSpread("reading");
  if (aiAvailable()) await runAI(describeDraw(question, spread, table.drawn));
  else await runOffline();
}

$("followup").onsubmit = (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>("followup-input");
  const q = input.value.trim();
  if (!q || busy) return;
  input.value = "";
  transcript += `>> ${q}\n\n`;
  void runAI(q);
  // Bring the question to the top; the answer streams in beneath it and the
  // reader scrolls at their own pace.
  const asked = readingEl.querySelectorAll<HTMLElement>(".you");
  const lastAsked = asked[asked.length - 1];
  if (lastAsked) readingEl.scrollTo({ top: lastAsked.offsetTop - readingEl.offsetTop - 8, behavior: "smooth" });
};

$("sheet-handle").onclick = () => {
  const collapsed = $("sheet").classList.toggle("collapsed");
  table.layoutSpread(collapsed ? "reveal" : "reading");
};

$("btn-copy").onclick = async () => {
  const cards = table.drawn.map((d) => `${d.position.label}: ${d.card.vi}${d.reversed ? " (ngược)" : ""}`).join(" · ");
  try {
    await navigator.clipboard.writeText(`${cards}\n\n${readingEl.innerText}`);
    toast("Đã sao chép luận giải.", 1800);
  } catch {
    toast("Không sao chép được.");
  }
};

$("btn-video").onclick = async () => {
  if (!videoBlob) return;
  const cards = table.drawn.map((d) => d.card.vi + (d.reversed ? " (ngược)" : "")).join(" · ");
  const outcome = await shareVideo(videoBlob, `Trải bài Tarot của mình trên Huyền Ảnh: ${cards}`);
  if (outcome === "downloaded") toast("Đã lưu video về máy.", 2200);
};
$("btn-hub").onclick = () => openHub();
$("btn-learn").onclick = () => openHub("library");
initHub({ toast });
$("record-row").hidden = !Recorder.supported;
$<HTMLInputElement>("opt-record").checked = prefs.record;

function restart() {
  run++;
  recorder.discard();
  $("rec").hidden = true;
  $("btn-video").hidden = true;
  $("save-bar").hidden = true;
  videoBlob = null;
  current = null;
  settling = false;
  abort?.abort();
  showFocus(-1);
  $("sheet").hidden = true;
  table.clear();
  setPhase("intro");
}
$("btn-again").onclick = restart;
$("btn-restart").onclick = restart;

// ---- settings --------------------------------------------------------------

const settings = $<HTMLDialogElement>("settings");
const settingFields: [string, { get: () => string; set: (v: string) => void }][] = [
  ["ai-provider", ai.provider], ["api-key", ai.anthropicKey],
  ["bedrock-key", ai.bedrockKey], ["bedrock-region", ai.bedrockRegion], ["bedrock-model", ai.bedrockModel],
  ["gemini-key", ai.geminiKey], ["gemini-model", ai.geminiModel],
];
function showProvider() {
  const chosen = $<HTMLSelectElement>("ai-provider").value;
  document.querySelectorAll<HTMLElement>("#settings .provider").forEach((el) => (el.hidden = el.dataset.provider !== chosen));
}
$("ai-provider").onchange = showProvider;
// ---- Bedrock model picker: paste a key, get the models that key can really run ----

const MODEL_CACHE = "huyen-anh.bedrock-models";
const bedrockSelect = $<HTMLSelectElement>("bedrock-model");
// A fingerprint of key + region for the cache; the key itself is not stored a second time.
const sigOf = (key: string, region: string) => {
  let h = 5381;
  for (const ch of key + "|" + region) h = ((h << 5) + h + ch.charCodeAt(0)) | 0;
  return String(h);
};

function fillModels(models: string[], selected: string) {
  bedrockSelect.replaceChildren();
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const id of models) {
    const vendor = bedrockVendorOf(id);
    let g = groups.get(vendor);
    if (!g) {
      g = Object.assign(document.createElement("optgroup"), { label: vendor });
      groups.set(vendor, g);
      bedrockSelect.append(g);
    }
    g.append(Object.assign(document.createElement("option"), { value: id, textContent: id.slice(id.indexOf(".") + 1) }));
  }
  // Keep the saved choice if it still works; otherwise fall to the best available one.
  bedrockSelect.value = models.includes(selected) ? selected : (models[0] ?? "");
}

let scanning = 0;
async function scanBedrock(force = false) {
  const key = $<HTMLInputElement>("bedrock-key").value.trim();
  const region = $<HTMLInputElement>("bedrock-region").value.trim() || "us-east-1";
  const hint = $("bedrock-hint");
  const rescan = $("bedrock-rescan");
  const wanted = bedrockSelect.value || ai.bedrockModel.get();
  if (!key) {
    fillModels([ai.bedrockModel.get()], ai.bedrockModel.get());
    hint.textContent = "Dán key vào, app sẽ tự dò các model tài khoản của bạn chạy được rồi bạn chọn trong danh sách.";
    rescan.hidden = true;
    return;
  }
  const sig = sigOf(key, region);
  const done = (models: string[]) => {
    fillModels(models, wanted);
    rescan.hidden = false;
    hint.textContent = models.length
      ? `${models.length} model chạy được với key này ở vùng ${region}. Chọn một cái rồi bấm Lưu.`
      : `Key này chưa chạy được model nào ở vùng ${region}. Kiểm tra quyền truy cập model trong AWS hoặc thử vùng khác.`;
  };
  if (!force) {
    try {
      const cached = JSON.parse(localStorage.getItem(MODEL_CACHE) ?? "null") as { sig: string; at: number; models: string[] } | null;
      if (cached?.sig === sig && Date.now() - cached.at < 24 * 3600 * 1000) return done(cached.models);
    } catch {
      // unreadable cache: scan again
    }
  }
  const mine = ++scanning;
  rescan.hidden = true;
  hint.textContent = "Đang dò các model chạy được…";
  try {
    const models = await findBedrockModels(key, region, (n, total) => {
      if (mine === scanning) hint.textContent = `Đang dò các model chạy được… ${n}/${total}`;
    });
    if (mine !== scanning) return;
    localStorage.setItem(MODEL_CACHE, JSON.stringify({ sig, at: Date.now(), models }));
    done(models);
  } catch (err) {
    if (mine !== scanning) return;
    const status = (err as { status?: number }).status;
    hint.textContent = status === 401 || status === 403
      ? "Key không hợp lệ hoặc không có quyền ở vùng này."
      : "Không dò được danh sách model. Kiểm tra key, vùng AWS và kết nối mạng.";
    rescan.hidden = false;
  }
}
let scanTimer = 0;
const scanSoon = () => {
  clearTimeout(scanTimer);
  scanTimer = window.setTimeout(() => void scanBedrock(), 500);
};
$("bedrock-key").oninput = scanSoon;
$("bedrock-region").oninput = scanSoon;
$("bedrock-rescan").onclick = () => void scanBedrock(true);
$("ai-provider").addEventListener("change", () => $<HTMLSelectElement>("ai-provider").value === "bedrock" && void scanBedrock());

function openSettings() {
  fillModels([ai.bedrockModel.get()], ai.bedrockModel.get()); // so the saved model shows before any scan
  for (const [id, field] of settingFields) $<HTMLInputElement>(id).value = field.get();
  showProvider();
  if (ai.provider.get() === "bedrock") void scanBedrock();
  $<HTMLInputElement>("opt-reversed").checked = prefs.reversed;
  $<HTMLInputElement>("opt-sound").checked = prefs.sound;
  if (usingProxy()) $("key-help").textContent = "Ứng dụng này đã có sẵn kết nối tới Claude. Bạn có thể nhập key riêng nếu muốn dùng tài khoản của mình.";
  settings.showModal();
}
$("btn-settings").onclick = openSettings;
settings.addEventListener("close", () => {
  if (settings.returnValue !== "save") return;
  const hadAI = aiAvailable();
  for (const [id, field] of settingFields) field.set($<HTMLInputElement>(id).value.trim());
  prefs.reversed = $<HTMLInputElement>("opt-reversed").checked;
  prefs.sound = $<HTMLInputElement>("opt-sound").checked;
  setSoundEnabled(prefs.sound);
  // A key added while an offline reading is on screen: let Claude read the same cards.
  if (!hadAI && aiAvailable() && phase === "reading" && history.length === 0) {
    abort?.abort();
    transcript = "";
    void runAI(describeDraw(question, spread, table.drawn));
  }
});

// ---- pointer input (works everywhere; the hand is an addition, not a requirement)

const tableEl = $("table");
let mouse: { x: number; y: number; pinch: boolean } | null = null; // doubles as the lantern when no hand is tracked
let lastPointer: { x: number; y: number; t: number } | null = null;

addEventListener("pointermove", (e) => {
  if (phase === "shuffle") {
    if (lastPointer && (e.pointerType !== "mouse" || e.buttons)) {
      const dt = Math.max(1, e.timeStamp - lastPointer.t) / 1000;
      const v = Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y) / innerHeight / dt;
      pointerEnergy = Math.max(pointerEnergy, Math.min(1, v / 2.5));
      entropy.mixFloat(e.clientX + e.clientY * 1.37 + e.timeStamp);
    }
    lastPointer = { x: e.clientX, y: e.clientY, t: e.timeStamp };
  } else if (phase === "draw" && e.pointerType === "mouse" && !hands.state.present) {
    table.hoverAt(e.clientX, e.clientY);
  }
  if (e.pointerType === "mouse") {
    mouse = { x: e.clientX, y: e.clientY, pinch: e.buttons > 0 };
    tilt.tx = (e.clientX / innerWidth - 0.5) * 2;
    tilt.ty = (e.clientY / innerHeight - 0.5) * 2;
  }
});
addEventListener("pointerup", () => (lastPointer = null));

// A click only counts if it began in the current phase and didn't travel: the
// tail end of a shuffle swipe must never pick a card.
let press: { x: number; y: number; phase: Phase } | null = null;
tableEl.addEventListener("pointerdown", (e) => (press = { x: e.clientX, y: e.clientY, phase }));

tableEl.addEventListener("click", (e) => {
  if (!press || press.phase !== phase || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 14) return;
  if (phase === "draw") {
    if (table.hoverAt(e.clientX, e.clientY)) pick();
  } else if (phase === "reveal" || phase === "reading") {
    if (table.focused >= 0) return showFocus(-1);
    const slot = table.slotAt(e.clientX, e.clientY);
    if (slot < 0) return;
    if (!flip(slot)) showFocus(slot);
  }
});

// Keyboard: arrows walk the fan, Enter/Space picks or reveals.
addEventListener("keydown", (e) => {
  if ((e.target as HTMLElement).closest("input, textarea, button, dialog")) return;
  const act = e.key === "Enter" || e.key === " ";
  if (phase === "draw") {
    if (e.key === "ArrowLeft") table.hoverStep(-1);
    else if (e.key === "ArrowRight") table.hoverStep(1);
    else if (act) pick();
  } else if (phase === "reveal" && act) {
    const next = table.nextUnflipped();
    if (next >= 0) flip(next);
  } else if (phase === "shuffle" && act) void finishShuffle();
  else if (e.key === "Escape" && table.focused >= 0) showFocus(-1);
});

function onHand(h: HandState) {
  if (!h.present) return;
  if (!handSeen) {
    handSeen = true;
    setStatus("Đã thấy bàn tay ✦", true);
  }
  if (phase === "draw") {
    table.hoverAt(h.x, h.y);
    if (h.pinchStart) pick();
  } else if (phase === "reveal") {
    // An open palm held up turns the cards over one after another. This reads
    // the pose itself (not a one-off event), so a hand that was already open
    // when the cards landed still works.
    const t = performance.now();
    if (h.palmMs > 280 && t - lastFlipAt > 1000 && t - revealAt > 600) {
      const next = table.nextUnflipped();
      if (next >= 0) flip(next);
    } else if (h.pinchStart) {
      const slot = table.slotAt(h.x, h.y);
      if (slot >= 0) flip(slot);
    }
  }
}

// ---- parallax: cards hang in space while the phone (or mouse) moves ---------

const tilt = { tx: 0, ty: 0, x: 0, y: 0, base: null as { b: number; g: number } | null };
addEventListener("deviceorientation", (e) => {
  if (e.beta == null || e.gamma == null) return;
  tilt.base ??= { b: e.beta, g: e.gamma };
  tilt.tx = Math.max(-1, Math.min(1, (e.gamma - tilt.base.g) / 25));
  tilt.ty = Math.max(-1, Math.min(1, (e.beta - tilt.base.b) / 25));
});

// ---- main loop -------------------------------------------------------------

/** Where the armillary hangs in each phase. */
function armillaryAnchor(): Anchor {
  const W = innerWidth;
  const H = innerHeight;
  const m = Math.min(W, H);
  if (phase === "intro") return { x: W / 2, y: H / 2, z: -260, r: Math.max(m * 0.5, Math.min(W * 0.36, H * 0.6)) };
  if (phase === "shuffle" && !settling) return { x: W / 2, y: H / 2, z: 0, r: m * 0.17 };
  return table.backdrop();
}

let lastFrame = 0;
function frame(now: number) {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  const h = hands.update(now);
  onHand(h);

  if (phase === "shuffle" && !settling) {
    const handEnergy = h.present ? Math.min(1, h.speed / 1.6) : 0;
    const target = Math.max(handEnergy, pointerEnergy);
    // All rates are per second, so slow devices shuffle just as fast.
    energy += (target - energy) * Math.min(1, dt * 11);
    pointerEnergy *= Math.pow(0.002, dt);
    if (h.present) entropy.mixFloat(h.x * 3.1 + h.y * 7.7 + now);
    progress = Math.min(1, progress + energy * dt * 0.4);
    $("meter-arc").style.strokeDashoffset = String(326.7 * (1 - progress));
    table.swirl(energy);
    if (now - lastSwirl > 130) {
      lastSwirl = now;
      if (energy > 0.25) sfx.rustle();
    }
    if (now - lastSample > 300) {
      lastSample = now;
      sampleCamera();
    }
    if (progress >= 1) void finishShuffle();
  }

  tilt.x += (tilt.tx - tilt.x) * Math.min(1, dt * 4);
  tilt.y += (tilt.ty - tilt.y) * Math.min(1, dt * 4);
  table.update(dt);
  stage.setArmillary(armillaryAnchor(), phase === "shuffle" ? 1 + energy * 9 : phase === "intro" ? 0.6 : 0.8);
  stage.render(now, dt, tilt, h.present ? h : mouse);

  fx.frame(now, camera.active ? h : null);
  if (recorder.recording) {
    recorder.capture({
      video: camera.active ? camera.video : null,
      mirrored: camera.mirrored,
      canvases: [stage.renderer.domElement, fxCanvas],
      labels: table.labelInfo(),
      caption: question.trim(),
    });
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

let resizeTimer = 0;
addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    fx.resize();
    stage.resize();
    if (phase !== "intro") table.relayout();
  }, 120);
});

// `?debug` exposes internals for automated tests (e.g. scripting the hand).
if (new URLSearchParams(location.search).has("debug")) {
  Object.assign(window, { __dbg: { hands, table, stage, recorder, get videoBlob() { return videoBlob; }, get progress() { return progress; }, get energy() { return energy; } } });
}
