// "Sổ bài": the journal of past readings and the community feed, plus the
// account controls and the publish dialog. The journal works offline; the
// rest appears only when a Firebase project is configured.

import { CARDS, cardImage, SPREADS } from "./cards";
import * as cloud from "./cloud";
import { journal, type SavedReading } from "./journal";
import { loadLibrary, SECTIONS, type CardContent } from "./library";
import { excerpt, renderTranscript } from "./md";

type Tab = "journal" | "community" | "library";

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const SESSION_FLAG = "huyen-anh.signed-in";

let toast: (msg: string, ms?: number) => void = () => {};
let tab: Tab = "journal";
let watching = false;
let token = 0; // discards list results that arrive after the tab changed

const cardById = new Map(CARDS.map((c) => [c.id, c]));
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", text = "") => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

const when = (ms: number) =>
  new Date(ms).toLocaleDateString("vi-VN", { day: "numeric", month: "long", year: "numeric" });

// ---- account ---------------------------------------------------------------

const accountListeners: ((a: cloud.Account | null) => void)[] = [];
/** Be told when someone signs in or out (also fires once the session is first known). */
export const onAccountChange = (cb: (a: cloud.Account | null) => void) => void accountListeners.push(cb);

/** Start the Firebase session watcher (and with it the SDK download). Safe to call repeatedly. */
export function ensureWatching() {
  if (watching || !cloud.cloudConfigured) return;
  watching = true;
  cloud
    .watchAccount((account) => {
      if (account) localStorage.setItem(SESSION_FLAG, "1");
      else localStorage.removeItem(SESSION_FLAG);
      renderAccount();
      for (const cb of accountListeners) cb(account);
      if (account) void syncLocalToCloud();
      if ($<HTMLDialogElement>("hub").open) void renderList();
    })
    .then(renderAccount) // the sign-in button becomes usable once the SDK is in
    .catch(() => {
      watching = false;
    });
}

/** Readings made before signing in follow the user into their account. */
async function syncLocalToCloud() {
  try {
    const mine = new Set((await cloud.listMyReadings()).map((r) => r.id));
    for (const r of journal.list()) if (!mine.has(r.id)) await cloud.saveReading(r);
  } catch {
    // Offline or the database isn't set up yet: the local journal is still intact.
  }
}

const GOOGLE_G = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" stroke="none" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.900a5 5 0 0 1-2.200 3.300v2.700h3.600c2.100-1.900 3.300-4.800 3.300-8z"/><path fill="#34A853" stroke="none" d="M12 23c3 0 5.500-1 7.300-2.700l-3.600-2.700c-1 .7-2.300 1.100-3.700 1.100-2.900 0-5.300-1.900-6.200-4.500H2.100v2.800A11 11 0 0 0 12 23z"/><path fill="#FBBC05" stroke="none" d="M5.800 14.200a6.600 6.600 0 0 1 0-4.400V7H2.100a11 11 0 0 0 0 10z"/><path fill="#EA4335" stroke="none" d="M12 5.300c1.600 0 3.100.6 4.200 1.700l3.200-3.200A11 11 0 0 0 2.100 7l3.700 2.800C6.700 7.200 9.100 5.300 12 5.300z"/></svg>`;

/** A "Sign in with Google" button. It is disabled until the SDK is loaded, so its click can open the popup synchronously. */
export function googleButton(label = "Đăng nhập với Google"): HTMLButtonElement {
  const btn = el("button", "google-btn");
  btn.type = "button";
  btn.innerHTML = `${GOOGLE_G}<span></span>`;
  btn.querySelector("span")!.textContent = cloud.signInReady() ? label : "Đang chuẩn bị…";
  btn.disabled = !cloud.signInReady();
  if (!cloud.signInReady()) {
    void cloud.preload().then((ok) => {
      btn.disabled = !ok;
      btn.querySelector("span")!.textContent = ok ? label : "Không tải được phần đăng nhập";
    });
  }
  btn.onclick = () => void signIn();
  return btn;
}

function renderAccount() {
  const box = $("account");
  box.replaceChildren();
  if (!cloud.cloudConfigured) return;
  const account = cloud.currentAccount();
  if (account) {
    if (account.photo) {
      const img = el("img", "avatar");
      img.src = account.photo;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      box.append(img);
    }
    box.append(el("span", "account-name", account.name));
    const out = el("button", "ghost-btn small", "Đăng xuất");
    out.onclick = () => void cloud.signOut().catch(() => toast("Không đăng xuất được."));
    box.append(out);
  } else if (cloud.signInAvailable) {
    box.append(googleButton());
  } else {
    box.append(el("span", "account-note", "Đăng nhập có trên bản web"));
  }
}

const SIGN_IN_PROBLEMS: Record<cloud.SignInError["kind"], string> = {
  "not-ready": "Phần đăng nhập đang tải. Chờ một giây rồi bấm lại nhé.",
  "popup-blocked": "Trình duyệt đã chặn cửa sổ đăng nhập. Hãy cho phép cửa sổ bật lên (pop-up) cho trang này rồi bấm lại.",
  "unauthorized-domain": "Tên miền này chưa được cho phép đăng nhập trong Firebase (Authentication → Settings → Authorized domains).",
  network: "Không kết nối được tới Google. Kiểm tra mạng rồi thử lại.",
  other: "Không đăng nhập được. Thử lại sau nhé.",
};

/** Run the Google sign-in. Must be called straight from a click handler. */
export async function signIn(): Promise<boolean> {
  try {
    const pending = cloud.signIn(); // opens the popup before anything is awaited
    ensureWatching();
    const account = await pending;
    renderAccount();
    if (account) {
      toast(`Xin chào, ${account.name} ✦`, 2600);
      for (const cb of accountListeners) cb(account);
    }
    return !!account;
  } catch (err) {
    toast(err instanceof cloud.SignInError ? SIGN_IN_PROBLEMS[err.kind] : SIGN_IN_PROBLEMS.other, 7000);
    return false;
  }
}

// ---- lists -----------------------------------------------------------------

function cardsRow(cards: SavedReading["cards"]) {
  const row = el("div", "mini-cards");
  for (const c of cards) {
    const card = cardById.get(c.id);
    if (!card) continue;
    const img = el("img", c.reversed ? "reversed" : "");
    img.src = cardImage(card);
    img.alt = card.vi + (c.reversed ? " (ngược)" : "");
    img.title = img.alt;
    img.loading = "lazy";
    row.append(img);
  }
  return row;
}

function entry(r: SavedReading, extras: { author?: cloud.Post["author"]; actions: HTMLElement[] }) {
  const item = el("article", "entry");
  if (extras.author) {
    const by = el("div", "byline");
    if (extras.author.photo) {
      const img = el("img", "avatar");
      img.src = extras.author.photo;
      img.alt = "";
      img.referrerPolicy = "no-referrer";
      by.append(img);
    }
    by.append(el("b", "", extras.author.name || "Người rút bài"), el("span", "", ` · ${when(r.createdAt)}`));
    item.append(by);
  }
  const spread = SPREADS.find((s) => s.id === r.spreadId);
  const meta = el("div", "entry-meta", [extras.author ? "" : when(r.createdAt), spread?.name, ({ claude: "Claude", gemini: "Gemini", other: "AI", offline: "Ngoại tuyến" })[r.source]].filter(Boolean).join(" · "));
  item.append(cardsRow(r.cards), meta);
  if (r.question) item.append(el("p", "entry-q", `“${r.question}”`));

  const body = el("div", "entry-body");
  body.textContent = excerpt(r.reading);
  const more = el("button", "link-btn", "Đọc đầy đủ");
  more.onclick = () => {
    const open = item.classList.toggle("open");
    if (open) body.innerHTML = renderTranscript(r.reading); // escaped by the renderer
    else body.textContent = excerpt(r.reading);
    more.textContent = open ? "Thu gọn" : "Đọc đầy đủ";
  };
  const actions = el("div", "entry-actions");
  actions.append(more, ...extras.actions);
  item.append(body, actions);
  return item;
}

// ---- the 78-card library ------------------------------------------------------

const GROUPS: [string, string, (id: string) => boolean][] = [
  ["all", "Tất cả", () => true],
  ["m", "Ẩn Chính", (id) => id[0] === "m"],
  ["c", "Cốc", (id) => id[0] === "c"],
  ["s", "Kiếm", (id) => id[0] === "s"],
  ["w", "Gậy", (id) => id[0] === "w"],
  ["p", "Tiền", (id) => id[0] === "p"],
];
let group = "all";
let openCardId: string | null = null;
let openReversed = false;

function cardThumb(id: string, onClick: () => void, caption = true) {
  const card = cardById.get(id)!;
  const b = el("button", "lib-card");
  const img = el("img");
  img.src = cardImage(card);
  img.alt = "";
  img.loading = "lazy";
  b.append(img);
  if (caption) b.append(el("span", "", card.vi));
  b.title = `${card.vi} · ${card.en}`;
  b.onclick = onClick;
  return b;
}

function renderGrid(list: HTMLElement) {
  list.replaceChildren();
  const chips = el("div", "chips");
  for (const [key, label] of GROUPS) {
    const c = el("button", "chip", label);
    c.setAttribute("aria-pressed", String(key === group));
    c.onclick = () => {
      group = key;
      renderGrid(list);
    };
    chips.append(c);
  }
  const grid = el("div", "lib-grid");
  const match = GROUPS.find(([k]) => k === group)![2];
  for (const card of CARDS) if (match(card.id)) grid.append(cardThumb(card.id, () => showCard(card.id, false)));
  list.append(chips, grid);
  list.scrollTop = 0;
}

function renderCard(list: HTMLElement, content: CardContent | undefined) {
  const card = cardById.get(openCardId!)!;
  list.replaceChildren();
  const back = el("button", "link-btn", "← 78 lá bài");
  back.onclick = () => {
    openCardId = null;
    renderGrid(list);
  };

  const head = el("div", "lib-head");
  const img = el("img", openReversed ? "reversed" : "");
  img.src = cardImage(card);
  img.alt = card.vi;
  const info = el("div", "lib-info");
  info.append(el("div", "entry-meta", card.en), el("h3", "", card.vi));
  const kw = el("div", "chips");
  for (const k of content?.keywords ?? []) kw.append(el("span", "chip static", k));
  const toggle = el("div", "seg");
  for (const [rev, label] of [[false, "Xuôi"], [true, "Ngược"]] as const) {
    const b = el("button", "", label);
    b.setAttribute("aria-pressed", String(rev === openReversed));
    b.onclick = () => {
      openReversed = rev;
      renderCard(list, content);
    };
    toggle.append(b);
  }
  info.append(kw, toggle);
  head.append(img, info);
  list.append(back, head);

  if (!content) {
    list.append(el("p", "hub-empty", "Chưa tải được nội dung của lá này. Kiểm tra mạng rồi mở lại nhé."), el("p", "entry-body", `Từ khoá ${openReversed ? "ngược" : "xuôi"}: ${openReversed ? card.rev : card.up}.`));
    return;
  }
  const side = content[openReversed ? "reversed" : "upright"];
  const reading = el("section", "lib-section");
  reading.append(el("h4", "", `Diễn giải ${openReversed ? "ngược" : "xuôi"}`));
  for (const [key, label] of SECTIONS) {
    const p = el("p");
    p.append(el("b", "", `${label}: `), side[key]);
    reading.append(p);
  }

  const action = el("section", "lib-section");
  action.append(el("h4", "", "Trong hành động"));
  const cols = el("div", "lib-actions");
  for (const g of content.inAction) {
    const box = el("div");
    box.append(el("b", "", g.theme));
    const ul = el("ul");
    for (const pt of g.points) ul.append(el("li", "", pt));
    box.append(ul);
    cols.append(box);
  }
  action.append(cols);

  const desc = el("section", "lib-section");
  desc.append(el("h4", "", "Mô tả chi tiết"));
  for (const para of content.description.split(/\n\n/)) desc.append(el("p", "", para));

  const pairs = el("section", "lib-section");
  pairs.append(el("h4", "", "Các lá liên quan"));
  for (const [kind, label] of [["reinforce", "Cùng hướng"], ["oppose", "Đối nghịch"]] as const) {
    const row = el("div", "lib-pairs");
    row.append(el("b", "", label));
    for (const p of content.pairs[kind]) {
      const other = cardById.get(p.id);
      if (!other) continue;
      const item = el("div", "lib-pair");
      const text = el("span");
      text.append(el("b", "", other.vi), `: ${p.why}`);
      item.append(cardThumb(p.id, () => showCard(p.id, false), false), text);
      row.append(item);
    }
    pairs.append(row);
  }
  list.append(reading, action, desc, pairs);
  list.scrollTop = 0;
}

async function showCard(id: string, reversed: boolean) {
  openCardId = id;
  openReversed = reversed;
  const mine = ++token;
  const list = $("hub-list");
  const lib = await loadLibrary().catch(() => null);
  if (mine === token) renderCard(list, lib?.get(id));
}

/** Open the library straight at one card, e.g. from a card the user just drew. */
export function openCard(id: string, reversed: boolean) {
  openHub("library");
  void showCard(id, reversed);
}

async function renderList() {
  const mine = ++token;
  const list = $("hub-list");
  if (tab === "library") {
    if (openCardId) return void showCard(openCardId, openReversed);
    return renderGrid(list);
  }
  list.replaceChildren(el("p", "hub-empty", "Đang mở sổ…"));
  const account = cloud.currentAccount();

  if (tab === "journal") {
    const byId = new Map(journal.list().map((r) => [r.id, r]));
    let cloudFailed = false;
    if (account) {
      try {
        for (const r of await cloud.listMyReadings()) byId.set(r.id, r);
      } catch {
        cloudFailed = true;
      }
    }
    if (mine !== token) return;
    const all = [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
    list.replaceChildren();
    const note = !cloud.cloudConfigured || !account
      ? "Các lần trải bài được lưu trên thiết bị này." + (cloud.signInAvailable ? " Đăng nhập để giữ chúng theo tài khoản và đăng lên cộng đồng." : "")
      : cloudFailed
        ? "Không tải được nhật ký trên tài khoản; đang hiện những gì có trên thiết bị này."
        : "Nhật ký được lưu theo tài khoản của bạn.";
    list.append(el("p", "hub-note", note));
    if (!all.length) list.append(el("p", "hub-empty", "Chưa có lần trải bài nào. Rút vài lá rồi quay lại đây nhé."));
    for (const r of all) {
      const actions: HTMLElement[] = [];
      if (cloud.cloudConfigured && (account || cloud.signInAvailable)) {
        const share = el("button", "link-btn", "Đăng lên cộng đồng");
        share.onclick = () => openPublish(r);
        actions.push(share);
      }
      const del = el("button", "link-btn danger", "Xoá");
      del.onclick = async () => {
        if (!confirm("Xoá lần trải bài này khỏi nhật ký?")) return;
        journal.remove(r.id);
        if (account) await cloud.deleteReading(r.id).catch(() => toast("Chưa xoá được bản trên tài khoản."));
        void renderList();
      };
      actions.push(del);
      list.append(entry(r, { actions }));
    }
    return;
  }

  try {
    const posts = await cloud.listPosts();
    if (mine !== token) return;
    list.replaceChildren();
    if (!posts.length) list.append(el("p", "hub-empty", "Chưa ai đăng gì. Hãy là người đầu tiên chia sẻ một trải bài."));
    for (const p of posts) {
      const actions: HTMLElement[] = [];
      if (account?.uid === p.uid) {
        const del = el("button", "link-btn danger", "Gỡ bài");
        del.onclick = async () => {
          if (!confirm("Gỡ bài đăng này khỏi cộng đồng?")) return;
          await cloud.deletePost(p.postId).then(renderList, () => toast("Chưa gỡ được bài."));
        };
        actions.push(del);
      }
      list.append(entry(p, { author: p.author, actions }));
    }
  } catch {
    if (mine !== token) return;
    list.replaceChildren(el("p", "hub-empty", "Không tải được bảng tin. Kiểm tra mạng rồi thử lại."));
  }
}

function setTab(t: Tab) {
  tab = t;
  document.querySelectorAll<HTMLElement>("#hub .tabs button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === t)));
  void renderList();
}

export function openHub(t: Tab = "journal") {
  ensureWatching();
  renderAccount();
  const hub = $<HTMLDialogElement>("hub");
  if (!hub.open) hub.showModal();
  if (t === "library" && tab !== "library") openCardId = null;
  setTab(t === "community" && !cloud.cloudConfigured ? "journal" : t);
}

// ---- publish ---------------------------------------------------------------

let pending: SavedReading | null = null;

export function openPublish(r: SavedReading) {
  if (!cloud.cloudConfigured) return;
  ensureWatching();
  if (!cloud.currentAccount()) return void toast("Hãy đăng nhập trước khi đăng bài.");
  pending = r;
  const dlg = $<HTMLDialogElement>("publish");
  const preview = $("publish-preview");
  preview.replaceChildren(cardsRow(r.cards), el("p", "entry-body", excerpt(r.reading, 160)));
  const withQ = $<HTMLInputElement>("publish-question");
  withQ.checked = false;
  ($("publish-question-row") as HTMLElement).hidden = !r.question;
  $("publish-q").textContent = r.question ? `“${r.question}”` : "";
  dlg.showModal();
}

async function confirmPublish() {
  const r = pending;
  if (!r) return;
  const btn = $<HTMLButtonElement>("publish-go");
  btn.disabled = true;
  try {
    if (!cloud.currentAccount()) return void toast("Hãy đăng nhập trước khi đăng bài.");
    await cloud.saveReading(r).catch(() => {});
    await cloud.publish(r, $<HTMLInputElement>("publish-question").checked);
    $<HTMLDialogElement>("publish").close();
    openHub("community");
    toast("Đã đăng lên cộng đồng ✦", 2600); // after the hub opens, so it sits on top of it
  } catch (err) {
    if (err instanceof cloud.AlreadyPosted) {
      $<HTMLDialogElement>("publish").close();
      toast("Lần trải bài này đã được đăng rồi.");
    } else toast("Chưa đăng được. Thử lại sau nhé.");
  } finally {
    btn.disabled = false;
  }
}

// ---- wiring ----------------------------------------------------------------

export function initHub(opts: { toast: (msg: string, ms?: number) => void }) {
  toast = opts.toast;
  document.querySelectorAll<HTMLElement>("#hub .tabs button").forEach((b) => (b.onclick = () => setTab(b.dataset.tab as Tab)));
  document.querySelector<HTMLElement>('#hub .tabs [data-tab="community"]')!.hidden = !cloud.cloudConfigured;
  $("hub-close").onclick = () => $<HTMLDialogElement>("hub").close();
  $("publish-cancel").onclick = () => $<HTMLDialogElement>("publish").close();
  $("publish-go").onclick = () => void confirmPublish();
  // Restore a previous session in the background; first-time visitors never load the SDK.
  if (localStorage.getItem(SESSION_FLAG)) ensureWatching();
}

export { cloudConfigured } from "./cloud";
export const currentAccount = () => cloud.currentAccount();
export const signInAvailable = cloud.signInAvailable;
