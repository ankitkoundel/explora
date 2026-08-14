import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Admin dev server stays on :3000 so ADMIN_ORIGINS and habits are unchanged.
export default defineConfig({
  plugins: [react()],
  server: { port: 3000 },
});
