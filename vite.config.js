import { defineConfig } from 'vite';

// relative paths, so the build runs from any folder or host
export default defineConfig({ base: './', build: { target: 'es2022', assetsInlineLimit: 0 } });
