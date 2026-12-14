import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const usePollingWatch = process.platform === 'win32';

// Each build gets an id. It is baked into the game and written to
// version.json, so a running copy can tell when a newer one is on its site.
const BUILD_ID = (process.env.GITHUB_SHA || process.env.CF_PAGES_COMMIT_SHA || '').slice(0, 12)
  || `local-${Date.now().toString(36)}`;

const versionFile = () => ({
  name: 'bv-version-file',
  apply: 'build',
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD_ID }) });
  }
});

export default defineConfig({
  plugins: [react(), versionFile()],
  define: {
    __APP_BUILD__: JSON.stringify(BUILD_ID)
  },
  publicDir: 'public',
  base: './', // Use relative paths for Electron compatibility
  server: {
    port: 5174,
    watch: usePollingWatch
      ? {
          usePolling: true,
          interval: 150
        }
      : undefined
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, 'index.html')
      }
    }
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './')
    }
  }
});
