// Firebase web configuration for accounts, the cloud journal and the community feed.
//
// Paste the object from Firebase console → Project settings → Your apps → Web app.
// These values identify the project; they are not secrets (access is governed
// by firestore.rules and by the authorised domains of Firebase Auth).
//
// Set this to null to run fully offline: readings are then kept in this
// browser only and the sign-in and community features stay hidden.

import type { FirebaseOptions } from "firebase/app";

export const firebaseConfig: FirebaseOptions | null = {
  apiKey: "AIzaSyCGNf6BNuSSqJnq6Rn3vWrLsu5-COdqUzM",
  authDomain: "cogiaohoccode-tarotar.firebaseapp.com",
  projectId: "cogiaohoccode-tarotar",
  storageBucket: "cogiaohoccode-tarotar.firebasestorage.app",
  messagingSenderId: "349784315655",
  appId: "1:349784315655:web:46626d37d84b24de7657a2",
};
