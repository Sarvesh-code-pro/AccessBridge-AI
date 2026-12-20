import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: {
    exclude: ['@xenova/transformers'],
  },
  worker: {
    format: 'es',
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom'],
          tesseract: ['tesseract.js'],
          pdfjs: ['pdfjs-dist'],
          mammoth: ['mammoth'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
