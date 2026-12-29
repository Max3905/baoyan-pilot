import { defineConfig } from 'vite'
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { createRequire } from 'node:module'

// Relative URLs allow dist/ to run under a GitHub Pages project path.
const pdfDir = resolve('node_modules/pdfjs-dist')
const fromReactDom = createRequire(resolve('node_modules/react-dom/package.json'))
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rolldownOptions: {
      onwarn(warning, forward) {
        // A client-only site has no React Server Components boundary.
        if (
          warning.code === 'MODULE_LEVEL_DIRECTIVE' &&
          warning.message.includes('use client') &&
          warning.message.includes('lucide-react')
        )
          return
        forward(warning)
      },
    },
  },
  plugins: [
    {
      name: 'local-pdf-fonts',
      configureServer(server) {
        server.middlewares.use('/pdf', (req, res, next) => {
          const path = req.url?.slice(1) ?? ''
          if (!/^(cmaps|standard_fonts)\/[\w-]+\.[\w]+$/.test(path)) return next()
          const file = resolve(pdfDir, path)
          if (!existsSync(file)) return next()
          res.end(readFileSync(file))
        })
      },
      writeBundle({ dir }) {
        if (!dir) return
        for (const item of ['cmaps', 'standard_fonts', 'LICENSE']) {
          cpSync(resolve(pdfDir, item), resolve(dir, 'pdf', item), { recursive: true })
        }
        const deps = ['react', 'react-dom', 'lucide-react', 'fflate', 'pdfjs-dist', 'scheduler']
        const licenses = deps.map((name) => {
          const folder =
            name === 'scheduler' ? dirname(fromReactDom.resolve(name)) : resolve('node_modules', name)
          return name + '\n\n' + readFileSync(resolve(folder, 'LICENSE'), 'utf8')
        })
        writeFileSync(
          resolve(dir, 'licenses.txt'),
          [readFileSync('LICENSE', 'utf8'), ...licenses].join('\n\n-----\n\n'),
        )
      },
    },
  ],
})
