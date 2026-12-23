import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { bra } from './server/vite.ts'

export default defineConfig({ plugins: [react(), bra()] })
