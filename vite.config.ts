import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, loadEnv } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  return {
    plugins: [react(), tailwindcss()],
    // NOTE: AI provider keys are intentionally NOT exposed to the client bundle.
    // All AI calls go through the backend gateway at /api/* (see server/).
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      proxy: {
        // Backend gateway (all AI generation). Keep elevenlabs proxy below it.
        '/api/generate': {
          target: `http://localhost:${env.PORT || 8787}`,
          changeOrigin: true,
        },
        '/api/health': {
          target: `http://localhost:${env.PORT || 8787}`,
          changeOrigin: true,
        },
        '/api/data': {
          target: `http://localhost:${env.PORT || 8787}`,
          changeOrigin: true,
        },
        '/api/embed': {
          target: `http://localhost:${env.PORT || 8787}`,
          changeOrigin: true,
        },
        '/api/tts': {
          target: `http://localhost:${env.PORT || 8787}`,
          changeOrigin: true,
        },
        '/api/elevenlabs': {
          target: 'https://api.elevenlabs.io',
          changeOrigin: true,
          rewrite: (path) => path.replace(/^\/api\/elevenlabs/, ''),
          headers: {
            'xi-api-key': env.VITE_ELEVENLABS_API_KEY ?? '',
            'origin': 'https://api.elevenlabs.io',
          },
        },
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks: {
            vendor: ['react', 'react-dom'],
            ui: ['lucide-react', 'motion', 'sonner'],
            db: ['dexie', 'dexie-react-hooks']
          }
        }
      }
    }
  };
});
