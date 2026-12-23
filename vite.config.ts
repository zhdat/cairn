import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { bra } from './server/bra'

export default defineConfig({ plugins: [react(), bra()] })
