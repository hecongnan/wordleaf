import { defineConfig } from 'vite'
import { copyFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { books } from './web/src/data/catalog.ts'

const output = resolve('build/web')
const dependencies = [
  'preact',
  '@preact/signals',
  '@preact/signals-core',
  'ts-fsrs',
  '@open-spaced-repetition/srs-kit',
  'lucide-preact',
  'motion',
  'motion-dom',
  'motion-utils',
  'framer-motion',
  'dexie',
  'zod',
  '@fontsource/spectral',
  '@fontsource/stix-two-text',
]

function licenses() {
  return dependencies
    .map((name) => {
      const root = 'node_modules/' + name
      const license = readdirSync(root).find((f) => /^(license|licence)(\.(md|txt))?$/i.test(f))
      if (!license) throw new Error('Missing license for ' + name)
      return name + '\n' + readFileSync(resolve(root, license), 'utf8')
    })
    .join('\n\n')
}

export default defineConfig({
  root: 'web',
  publicDir: 'art',
  base: './',
  build: {
    outDir: output,
    emptyOutDir: true,
    target: 'chrome87',
    cssTarget: 'chrome87',
    lib: {
      entry: resolve('web/src/main.tsx'),
      formats: ['iife'],
      name: 'WordleafUI',
      fileName: () => 'app.js',
      cssFileName: 'style',
    },
    rolldownOptions: { output: { codeSplitting: false } },
  },
  plugins: [
    {
      name: 'offline-assets',
      apply: 'build',
      writeBundle(options) {
        const target = options.dir ?? output
        // Library mode writes the stylesheet next to index.html, not under assets/.
        const styles = resolve(target, 'style.css')
        const css = readFileSync(styles, 'utf8').replace(/url\(\.\.\/([a-zA-Z]+\.webp)\)/g, 'url(./$1)')
        writeFileSync(styles, css)
        // Both clients use a classic script so a downloaded HTML file works over file://.
        const html = readFileSync('web/index.html', 'utf8')
          .replace('</head>', '  <link rel="stylesheet" href="style.css">\n</head>')
          .replace('type="module" src="/src/main.tsx"', 'src="app.js"')
        writeFileSync(resolve(target, 'index.html'), html)
        writeFileSync(resolve(target, 'licenses.txt'), licenses())
        for (const name of [...books.map((b) => b.id + '.json'), 'examples-LICENSE.txt']) {
          copyFileSync(resolve('web', name), resolve(target, name))
        }
      },
    },
  ],
})
