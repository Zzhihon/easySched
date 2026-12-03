import { defineConfig } from "mygo-cli";

export default defineConfig({
  name: "SchedNautix",
  slug: "schednautix",
  identifier: "com.schednautix.app",
  version: "0.2.12",
  // Signed self-updates from GitHub Releases; the matching secret key stays on the release machine (see README).
  updates: {
    publicKey: "jPfUco2hxXkacYAiIbrpisd6zuAkG2lP80rI9PTIxZo=",
    github: "Zzhihon/easySched",
  },
  devUrl: "http://localhost:5173",
  devCommand: "bun run dev:web",
  buildCommand: "bun run build:web",
  frontendDist: "dist",
  bindings: "src/mygo.ts",
  out: "build",
});
