import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

// One Custom UI resource with three entry points, one per Forge module.
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: 'build',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        cockpit: resolve(__dirname, 'cockpit.html'),
        panel: resolve(__dirname, 'panel.html'),
        setup: resolve(__dirname, 'setup.html'),
      },
    },
  },
});
