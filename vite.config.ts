import { defineConfig } from "vite";

// base "./" keeps the build relocatable (GitHub Pages project sites, subfolders).
export default defineConfig({
  base: "./",
  build: { target: "es2022" },
});
