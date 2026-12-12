<div align="center">

<img src="docs/media/icon.png" width="112" alt="Huyền Ảnh icon" />

# Huyền Ảnh · Tarot AR

**A tarot deck that floats in your room. Shuffle it with a wave, draw with a pinch, reveal with an open palm — then let Claude read the cards.**

[![Live demo](https://img.shields.io/badge/▶_Live_demo-open_in_browser-e3c27a?style=for-the-badge&labelColor=141033)](https://doanhien1205.github.io/tarot-ar/)
[![Release](https://img.shields.io/github/v/release/doanhien1205/tarot-ar?style=for-the-badge&color=e3c27a&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/releases)
[![License](https://img.shields.io/github/license/doanhien1205/tarot-ar?style=for-the-badge&color=e3c27a&labelColor=141033)](LICENSE)
[![CI](https://img.shields.io/github/actions/workflow/status/doanhien1205/tarot-ar/ci.yml?branch=main&style=for-the-badge&label=build&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/actions/workflows/ci.yml)

[![Stars](https://img.shields.io/github/stars/doanhien1205/tarot-ar?style=for-the-badge&logo=github&color=e3c27a&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/stargazers)
[![Forks](https://img.shields.io/github/forks/doanhien1205/tarot-ar?style=for-the-badge&logo=github&color=e3c27a&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/network/members)
[![Last commit](https://img.shields.io/github/last-commit/doanhien1205/tarot-ar?style=for-the-badge&color=e3c27a&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/commits/main)
[![Issues](https://img.shields.io/github/issues/doanhien1205/tarot-ar?style=for-the-badge&color=e3c27a&labelColor=141033)](https://github.com/doanhien1205/tarot-ar/issues)

![Three.js](https://img.shields.io/badge/Three.js-0b0920?style=flat-square&logo=threedotjs&logoColor=f6dea0)
![Blender](https://img.shields.io/badge/Blender-0b0920?style=flat-square&logo=blender&logoColor=f6dea0)
![MediaPipe](https://img.shields.io/badge/MediaPipe-0b0920?style=flat-square&logo=mediapipe&logoColor=f6dea0)
![Claude](https://img.shields.io/badge/Claude-0b0920?style=flat-square&logo=anthropic&logoColor=f6dea0)
![TypeScript](https://img.shields.io/badge/TypeScript-0b0920?style=flat-square&logo=typescript&logoColor=f6dea0)
![Vite](https://img.shields.io/badge/Vite-0b0920?style=flat-square&logo=vite&logoColor=f6dea0)
![Capacitor](https://img.shields.io/badge/Capacitor-0b0920?style=flat-square&logo=capacitor&logoColor=f6dea0)

[**Try it live**](https://doanhien1205.github.io/tarot-ar/) · [Demo](#-demo) · [Gestures](#-gestures) · [Quick start](#-quick-start) · [iPhone app](#-native-iphone-app) · [How it works](#-how-it-works) · [Tiếng Việt](README.vi.md)

<br />

<img src="docs/media/demo.gif" width="860" alt="A full reading: the deck orbits a golden armillary sphere, fans out, three cards are drawn and turned over, and the reading appears" />

<sub>A full three-card reading, sped up. Recorded in the browser without a camera; with one, your room is the backdrop.</sub>

</div>

---

## ✨ What is this?

Huyền Ảnh (*"mystic image"*) is a web app — and a native iPhone app — that puts all 78 cards of the Rider–Waite–Smith deck in the air in front of you. The camera is the backdrop, **your hand is the cursor**, and the deck is real 3D: cards orbit a golden armillary sphere while you shuffle, gather into a stack with thickness, fan out, arc into place and turn over in mid-air.

When the last card is face up, **Claude** streams a reading written for your question, and you can keep asking about the spread.

No camera? No API key? Every step also works by touch, mouse or keyboard, and the app writes an offline reading from the cards' own meanings.

## 🖐 Gestures

| Gesture | What it does |
| :-- | :-- |
| 👋 **Wave** in front of the lens | Shuffles. The harder you stir, the faster the deck orbits. Your hand's motion and the camera's sensor noise are mixed into the shuffle seed. |
| 🤏 **Point, then pinch** thumb and index | Draws the card under the cursor. The cursor ring tightens as your fingers close. |
| ✋ **Hold an open palm** | Turns the cards over, one after another. A ring sweeps closed around your palm first. |
| 📱 **Tilt** the phone, or move the mouse | Real parallax: the camera shifts and the cards keep their depth. |

Your hand is drawn as a golden constellation, and it carries a light: the foil on the card backs glints as you move over it.

## 🎬 Demo

<table>
  <tr>
    <td width="50%"><img src="docs/media/shuffle.jpg" alt="The deck orbiting the armillary sphere" /><p align="center"><b>Shuffle</b> · 78 cards orbit the armillary</p></td>
    <td width="50%"><img src="docs/media/fan.jpg" alt="The deck fanned out with one card lifted" /><p align="center"><b>Draw</b> · the card you point at lifts out of the fan</p></td>
  </tr>
  <tr>
    <td><img src="docs/media/reading.jpg" alt="Three revealed cards beside the reading panel" /><p align="center"><b>Read</b> · the interpretation streams in beside the cards</p></td>
    <td><img src="docs/media/focus.jpg" alt="One card enlarged with its keywords" /><p align="center"><b>Look closer</b> · tap any card to study it</p></td>
  </tr>
</table>

<div align="center">
<img src="docs/media/phone.jpg" width="860" alt="Four phone screens: intro, drawing from the fan, the reading, and a card enlarged" />
<br /><sub>On a phone: intro, draw, reading, and a card up close.</sub>
</div>

## 🔮 Features

- **Hands-free ritual** — on-device hand tracking with MediaPipe; no video ever leaves your device.
- **True 3D table** — Three.js scene with PBR gold, soft shadows, drifting dust and a light that follows your hand.
- **AI readings, your choice of model** — Claude, any Amazon Bedrock chat model (GLM, Mistral, …) or Gemini; streamed, grounded in the cards you drew, with follow-up questions.
- **Works without anything** — no camera, no key, no hands: touch, mouse and keyboard (`←` `→` `Enter`) cover every step, with an offline reading as fallback.
- **A 78-card library** — every card with keywords, "in action" lists, a description, related cards, and upright and reversed readings for work, love, money, health and spirit. Original Vietnamese text, bundled with the app.
- **Record and share** — optionally film the whole ritual to a video on your device, then save it or send it through the system share sheet.
- **Journal** — every reading is kept in the browser, with no account and no network.
- **Community** — sign in with Google to keep your journal across devices and post a reading to a public feed.
- **Three spreads** — one card, past · present · future, and a five-card cross. Reversed cards are optional.
- **Blender-built assets** — the card, the armillary and the lighting are generated by one Python script.
- **Runs anywhere** — a static site, plus a Capacitor shell for a native iPhone build.
- **Adapts to the device** — picks the faster of GPU and CPU for hand tracking, and steps render quality down if frames get slow.
- **Vietnamese first** — interface, card names and 156 upright and reversed keyword sets are written in Vietnamese.

## 🚀 Quick start

**Just want to try it?** Open **[doanhien1205.github.io/tarot-ar](https://doanhien1205.github.io/tarot-ar/)** on a phone or laptop and allow the camera. Nothing to install.

To run it yourself:

```bash
git clone https://github.com/doanhien1205/tarot-ar.git
cd tarot-ar
npm install
npm run dev          # http://localhost:5173
```

The camera only works on `localhost` or over HTTPS. `npm run build` type-checks and writes the static site to `dist/`.

### AI readings: bring your own key

Open ⚙︎ in the app, pick who reads the cards, and paste a key. It stays in that browser's `localStorage` and is sent only to the provider you chose.

| Provider | Key | Model |
| :-- | :-- | :-- |
| **Claude · Anthropic API** | Anthropic API key | `claude-opus-5-5`, with server-side refusal fallback |
| **AWS Bedrock** | Bedrock API key | Any chat model your account has: Claude (`anthropic.claude-opus-5-5`), GLM (`zai.glm-5`), Mistral and others. Paste the key and the app finds the models it can really run, then you pick from a list. |
| **Google Gemini** | Gemini API key | The newest Flash model, chosen automatically, or one you name |

No key at all? The app writes an offline reading from the cards' own meanings.

To let visitors use Claude without a key, deploy the Cloudflare Worker in [`worker/`](worker/) and build with `VITE_AI_PROXY_URL=https://<your-worker>.workers.dev`. Tighten `ALLOWED_ORIGINS` and add rate limiting first: anyone who can call the proxy spends your credits. Never put a provider key in this repository or in the built site.

The prompt lives in [`src/reading.ts`](src/reading.ts).

### Accounts and the community feed (Firebase)

Playing, recording and the journal need no account. Sign-in, the cloud journal and the public feed run on Firebase (Auth + Firestore, both within the free plan), configured in [`src/firebase.config.ts`](src/firebase.config.ts). To point the app at your own project:

1. Create a Firebase project and a Web app; paste its config into `src/firebase.config.ts` (set it to `null` to switch these features off).
2. **Authentication → Sign-in method**: enable Google. **Settings → Authorized domains**: add the domain you host on.
3. **Firestore Database**: create a database, then publish the rules in [`firestore.rules`](firestore.rules) (`npx firebase-tools deploy --only firestore:rules`, or paste them in the console).

What the rules allow: anyone can read posts; a signed-in user can post once per reading under their own id and delete their own posts; each user's journal is private to them. Videos are never uploaded.

## 📱 Native iPhone app

The [`ios/`](ios/) folder is an Xcode project (Capacitor, Swift Package Manager) that wraps the web build, with camera and motion permissions declared.

```bash
npm run ios          # build the web app, sync it into ios/, open Xcode
```

In Xcode choose a Team under **App → Signing & Capabilities**, plug in the phone and press ▶. After the first signed build, `npm run ios:run` installs straight from the terminal. Details are in the [Vietnamese guide](README.vi.md#bản-native-cho-iphone-capacitor).

## 🧠 How it works

```mermaid
flowchart LR
  cam([Camera]) --> mp[MediaPipe<br/>Hand Landmarker]
  mp --> g{{Gestures<br/>wave · pinch · palm}}
  touch([Touch · mouse · keys]) --> flow
  g --> flow[Phase machine<br/>shuffle → draw → reveal → read]
  flow --> table[Table<br/>layout in screen pixels]
  table --> stage[Three.js stage<br/>cards · armillary · light]
  blender[(Blender script<br/>GLB + HDR)] -.-> stage
  flow --> read[Reading]
  read --> claude([Claude API<br/>streaming])
  read --> offline([Offline reading])
```

- **Layout stays simple.** The camera is placed so the `z = 0` plane maps one world unit to one CSS pixel. Every formation is computed in screen pixels, which keeps hit-testing and the DOM labels trivial; depth is added on top.
- **Gestures are measured in 3D.** Pinch and palm use MediaPipe's metric world landmarks, so they don't change with the video's aspect ratio or with the hand pointing at the lens.
- **Everything is self-hosted.** The WASM runtime, the hand model, the fonts and the 3D assets ship with the app; there is no CDN at runtime.

| | |
| :-- | :-- |
| [`src/main.ts`](src/main.ts) | Phase machine and input wiring |
| [`src/table.ts`](src/table.ts) | The 78 cards and every formation: orbit, stack, fan, spread |
| [`src/stage3d.ts`](src/stage3d.ts) | Three.js renderer, lighting, armillary, dust, hand light |
| [`src/hands.ts`](src/hands.ts) | Hand tracking → cursor, pinch, palm, speed |
| [`src/reading.ts`](src/reading.ts) | Streaming from Claude, Bedrock or Gemini, and the offline reading |
| [`src/cards.ts`](src/cards.ts) | Card names, keywords and spreads |
| [`src/library.ts`](src/library.ts) · [`src/content/`](src/content/) | The 78-card library and its text (checked by `scripts/validate-content.mjs`) |
| [`src/recorder.ts`](src/recorder.ts) | Composites camera, WebGL and labels into a video |
| [`src/journal.ts`](src/journal.ts) · [`src/cloud.ts`](src/cloud.ts) | Local journal; Firebase accounts, cloud journal and feed |
| [`src/hub.ts`](src/hub.ts) | Journal and community panel, publish dialog |
| [`blender/build_assets.py`](blender/build_assets.py) | Generates the 3D models and the environment map |
| [`worker/`](worker/) | Optional API-key proxy |

## 🎨 Built in Blender, by script

<img align="right" src="docs/media/armillary.jpg" width="380" alt="The armillary sphere rendered in Blender Cycles" />

There is no hand-modelled `.blend` file. [`blender/build_assets.py`](blender/build_assets.py) builds everything from code:

- **`card.glb`** — a rounded, bevelled card with separate face, back and gilt-edge materials.
- **`armillary.glb`** — three engraved gimbal rings, a horizon band with twelve house markers, a polar axis, a faceted crystal, a sun, a moon and a shell of stars.
- **`altar.hdr`** — an environment map rendered in Cycles: warm softbox, violet fill and candle points, so the gold has something to reflect.

The outputs are committed, so the web build never needs Blender. To change them:

```bash
pip install bpy
python blender/build_assets.py
```

<br clear="right" />

## 🗺 Roadmap

- [ ] Tune gesture thresholds across more hands, lighting and devices
- [ ] Measure and optimise frame rate on mid-range Android phones
- [ ] Google sign-in inside the native iPhone app (it works on the web today)
- [ ] Reporting and moderation tools for the community feed
- [ ] Attach the recorded video to a community post
- [ ] English interface and card text
- [ ] Place the spread on a real surface with WebXR hit-testing

## ⭐ Star history

If the cards spoke to you, a star helps other people find the project.

<div align="center">

[![Star history](https://api.star-history.com/svg?repos=doanhien1205/tarot-ar&type=Date)](https://star-history.com/#doanhien1205/tarot-ar&Date)

</div>

## 🙏 Credits

- Card scans: [metabismuth/tarot-json](https://github.com/metabismuth/tarot-json) (MIT). The Rider–Waite–Smith deck is in the public domain in the US, though not yet everywhere in the EU.
- Hand tracking: [MediaPipe](https://developers.google.com/mediapipe) Hand Landmarker (Apache-2.0).
- Rendering: [Three.js](https://threejs.org). Assets: [Blender](https://www.blender.org).
- Readings: [Claude](https://www.anthropic.com/claude) by Anthropic.
- Fonts: Cormorant Garamond and Be Vietnam Pro (OFL).

## 📄 License

[MIT](LICENSE) for the code and the generated 3D assets. The card scans and the hand-tracking model keep their own terms, listed above. Changes are tracked in the [changelog](CHANGELOG.md).

Tarot here is a mirror for reflection, not a prediction. Decisions about health, law or money belong with people qualified to advise on them.
