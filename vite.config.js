export default {
  base: './',
  build: { target: 'esnext', rollupOptions: { input: ['lens.html', 'stage.html', 'setup.html', 'ear.html'] }, chunkSizeWarningLimit: 2000 },
};
