import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
// base "./" is REQUIRED: packaged Electron loads dist/index.html via file://,
// so absolute /assets/... URLs resolve to the drive root and the window is blank.
export default defineConfig({ plugins: [react()], clearScreen: false, base: "./" });
