// Accounts, the cloud journal and the community feed, on Firebase.
// The SDK is loaded only when one of these features is first used, so people
// who just play offline never download it.

import type { FirebaseApp } from "firebase/app";
import type { Auth, User } from "firebase/auth";
import type { Firestore } from "firebase/firestore/lite";
import { firebaseConfig } from "./firebase.config";
import type { SavedReading } from "./journal";

// `?emulator` points the app at the local Firebase emulators (used by tests).
const EMULATOR = new URLSearchParams(location.search).has("emulator");
// Tests always talk to a throwaway demo project, never the real one.
const config = EMULATOR ? { apiKey: "demo", projectId: "demo-huyen-anh", authDomain: "demo-huyen-anh.firebaseapp.com" } : firebaseConfig;

/** Whether a Firebase project is configured at all. */
export const cloudConfigured = !!config;
/** Google blocks OAuth inside embedded web views, so the native shell cannot use the popup flow. */
export const signInAvailable = cloudConfigured && location.protocol !== "capacitor:";

export interface Account {
  uid: string;
  name: string;
  photo: string;
}

export interface Post extends SavedReading {
  postId: string;
  uid: string;
  author: { name: string; photo: string };
}

interface Sdk {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  a: typeof import("firebase/auth");
  f: typeof import("firebase/firestore/lite");
}

let sdk: Promise<Sdk> | null = null;
function load(): Promise<Sdk> {
  if (!config) return Promise.reject(new Error("cloud-not-configured"));
  sdk ??= (async () => {
    const [{ initializeApp }, a, f] = await Promise.all([import("firebase/app"), import("firebase/auth"), import("firebase/firestore/lite")]);
    const app = initializeApp(config);
    const auth = a.getAuth(app);
    const db = f.getFirestore(app);
    if (EMULATOR) {
      a.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
      f.connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }
    return (ready = { app, auth, db, a, f });
  })();
  return sdk;
}

const toAccount = (u: User | null): Account | null =>
  u ? { uid: u.uid, name: u.displayName || "Người rút bài", photo: u.photoURL || "" } : null;

let account: Account | null = null;
export const currentAccount = () => account;

/** Subscribe to sign-in state. Loads the SDK, so call it only when the hub is opened or a session may exist. */
export async function watchAccount(cb: (a: Account | null) => void) {
  const { auth, a } = await load();
  a.onAuthStateChanged(auth, (u) => {
    account = toAccount(u);
    cb(account);
  });
}

let ready: Sdk | null = null;
/** Start loading the SDK ahead of time, so a later sign-in click can open its popup at once. */
export function preload(): Promise<boolean> {
  return load().then((sdk) => !!(ready = sdk), () => false);
}
export const signInReady = () => !!ready;

export class SignInError extends Error {
  constructor(readonly kind: "not-ready" | "popup-blocked" | "unauthorized-domain" | "network" | "other") {
    super(kind);
  }
}

/**
 * Sign in with Google. Resolves with the account, or null if the user closed
 * the popup. The popup must open synchronously inside the click handler or
 * mobile browsers block it, so this never awaits before opening it: call
 * preload() first (the button stays disabled until signInReady()).
 *
 * There is deliberately no redirect fallback: on a host other than the
 * Firebase auth domain (GitHub Pages here), browsers that partition
 * third-party storage silently drop the redirect result.
 */
export function signIn(): Promise<Account | null> {
  if (!ready) {
    void preload();
    return Promise.reject(new SignInError("not-ready"));
  }
  const { auth, a } = ready;
  return a.signInWithPopup(auth, new a.GoogleAuthProvider()).then(
    () => (account = toAccount(auth.currentUser)),
    async (err) => {
      const code = (err as { code?: string }).code ?? "";
      if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
        // The popup can report "closed" a moment before a successful result lands; give it a beat.
        await new Promise((r) => setTimeout(r, 1500));
        return (account = toAccount(auth.currentUser));
      }
      if (code === "auth/popup-blocked") throw new SignInError("popup-blocked");
      if (code === "auth/unauthorized-domain") throw new SignInError("unauthorized-domain");
      if (code === "auth/network-request-failed") throw new SignInError("network");
      throw new SignInError("other");
    },
  );
}

export async function signOut(): Promise<void> {
  const { auth, a } = await load();
  await a.signOut(auth);
}

// ---- cloud journal (private to the signed-in user) ---------------------------

const fields = (r: SavedReading) => ({
  question: r.question.slice(0, 300),
  spreadId: r.spreadId,
  cards: r.cards.slice(0, 5),
  reading: r.reading.slice(0, 12000),
  source: r.source,
});

export async function saveReading(r: SavedReading): Promise<void> {
  if (!account) return;
  const { db, f } = await load();
  await f.setDoc(f.doc(db, "users", account.uid, "readings", r.id), { ...fields(r), createdAt: r.createdAt });
}

export async function listMyReadings(): Promise<SavedReading[]> {
  if (!account) return [];
  const { db, f } = await load();
  const snap = await f.getDocs(f.query(f.collection(db, "users", account.uid, "readings"), f.orderBy("createdAt", "desc"), f.limit(60)));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavedReading, "id">) }));
}

export async function deleteReading(id: string): Promise<void> {
  if (!account) return;
  const { db, f } = await load();
  await f.deleteDoc(f.doc(db, "users", account.uid, "readings", id));
}

// ---- community feed (public) -------------------------------------------------

export class AlreadyPosted extends Error {}

/** Publish a reading for everyone to see. One post per reading. */
export async function publish(r: SavedReading, includeQuestion: boolean): Promise<void> {
  if (!account) throw new Error("not-signed-in");
  const { db, f } = await load();
  const ref = f.doc(db, "posts", `${account.uid}_${r.id}`);
  if ((await f.getDoc(ref)).exists()) throw new AlreadyPosted();
  await f.setDoc(ref, {
    ...fields(r),
    question: includeQuestion ? r.question.slice(0, 300) : "",
    readingId: r.id,
    uid: account.uid,
    author: { name: account.name.slice(0, 80), photo: account.photo.slice(0, 500) },
    createdAt: f.serverTimestamp(),
  });
}

export async function listPosts(count = 24): Promise<Post[]> {
  const { db, f } = await load();
  const snap = await f.getDocs(f.query(f.collection(db, "posts"), f.orderBy("createdAt", "desc"), f.limit(count)));
  return snap.docs.map((d) => {
    const x = d.data();
    return {
      postId: d.id,
      id: x.readingId,
      uid: x.uid,
      author: x.author ?? { name: "", photo: "" },
      question: x.question ?? "",
      spreadId: x.spreadId,
      cards: x.cards ?? [],
      reading: x.reading ?? "",
      source: x.source,
      createdAt: x.createdAt?.toMillis?.() ?? Date.now(),
    };
  });
}

export async function deletePost(postId: string): Promise<void> {
  const { db, f } = await load();
  await f.deleteDoc(f.doc(db, "posts", postId));
}
