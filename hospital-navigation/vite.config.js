const path = require('path');
const { defineConfig } = require('vite');
const react = require('@vitejs/plugin-react');

module.exports = defineConfig({
    root: path.resolve(__dirname, 'frontend'),
    plugins: [react()],
    server: {
        host: '127.0.0.1',
        port: 5173,
        proxy: {
            '/api': {
                target: 'http://127.0.0.1:5000',
                changeOrigin: true
            }
        }
    },
    build: {
        outDir: path.resolve(__dirname, 'frontend/dist'),
        emptyOutDir: true
    }
});
