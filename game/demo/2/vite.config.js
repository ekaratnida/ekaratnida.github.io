import { defineConfig } from 'vite';

// Relative base lets the built game work both at a custom domain / user site
// root and under a GitHub Pages project path such as /tni-game2/.
export default defineConfig({
  base: './',
});
