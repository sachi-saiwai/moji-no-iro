import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import publicFirebaseConfig from './firebase-web-config.json' with { type: 'json' }

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  const plugins = [react()]
  if (command === 'build' && (mode === 'vercel' || mode === 'firebase')) {
    const env = loadEnv(mode, process.cwd())
    const required = Object.keys(publicFirebaseConfig)
    if (mode === 'vercel' && required.every(key => !env[key]?.trim())) {
      if (process.env.VERCEL_ENV === 'preview') return { plugins }
      const define = Object.fromEntries(Object.entries(publicFirebaseConfig).map(([key, value]) => [
        `import.meta.env.${key}`, JSON.stringify(value),
      ]))
      return { plugins, define }
    }
    const missing = required.filter(key => !env[key]?.trim())
    if (missing.length) throw new Error(`Firebase environment is missing: ${missing.join(', ')}`)
  }
  return { plugins }
})
