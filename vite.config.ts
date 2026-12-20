import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  if (command === 'build' && (mode === 'vercel' || mode === 'firebase')) {
    const env = loadEnv(mode, process.cwd())
    const required = [
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_APP_ID',
    ]
    const missing = required.filter(key => !env[key]?.trim())
    if (missing.length) throw new Error(`Firebase environment is missing: ${missing.join(', ')}`)
  }
  return { plugins: [react()] }
})
