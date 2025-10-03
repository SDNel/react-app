import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

// Note: engine scripts are loaded via <script> tags in index.html from parent repo paths.
// If you serve with `vite` from react-app/, ensure server.fs.allow includes project root (optional for local dev).

export default defineConfig({
  plugins: [react(), tsconfigPaths()],
  server: {
    fs: {
      // allow serving files from one level up to load engine assets
      allow: ['..']
    }
  }
})
