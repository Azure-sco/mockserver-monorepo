import { renderWithTheme } from './build-constants';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Keep anonymous assets separate. The login page must not import a dashboard chunk.
export default defineConfig({
  plugins: [react(), renderWithTheme],
  base: '/mockserver/',
  publicDir: false,
  build: {
    outDir: 'build',
    emptyOutDir: false,
    rolldownOptions: {
      input: 'login.html',
      output: { entryFileNames: 'login.js', assetFileNames: 'login.[ext]' },
    },
  },
});
