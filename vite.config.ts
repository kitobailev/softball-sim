import { defineConfig } from 'vite';

// A relative base lets the same build work locally and under /softball-sim/ on GitHub Pages.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 2000 } });
