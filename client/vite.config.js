import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Permit phones on the same private Wi-Fi network to open local development.
    host: '0.0.0.0',
  },
})
