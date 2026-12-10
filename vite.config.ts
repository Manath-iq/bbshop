import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";
export default defineConfig({ plugins: [react(), tailwind(), cloudflare({ configPath: process.env.BB_DEMO_BUILD === "1" ? "wrangler.demo.jsonc" : "wrangler.jsonc" })] });
