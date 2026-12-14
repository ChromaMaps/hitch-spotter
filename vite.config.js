import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build`        -> dist/ for GitHub Pages (relative paths, so it works under /hitch-spotter/)
// `npm run build:single` -> dist-single/index.html, one offline file to email or copy to a USB stick
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: mode === 'single' ? [viteSingleFile()] : [],
  build: mode === 'single'
    ? { outDir: 'dist-single', assetsInlineLimit: 100000000, chunkSizeWarningLimit: 4000 }
    : { outDir: 'dist', chunkSizeWarningLimit: 1200 },
}));
