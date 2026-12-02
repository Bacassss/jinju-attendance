// scripts/icon.svg, icon-maskable.svg 에서 public/icons 의 PNG와 favicon을 만든다: npm run icons
import { readFile, writeFile, copyFile } from 'node:fs/promises'
import sharp from 'sharp'

const here = new URL('./', import.meta.url)
const out = new URL('../public/icons/', import.meta.url)
const icon = await readFile(new URL('icon.svg', here))
const maskable = await readFile(new URL('icon-maskable.svg', here))

const png = (svg, size, name) => sharp(svg, { density: 384 }).resize(size, size).png().toFile(new URL(name, out).pathname.replace(/^\/([A-Za-z]:)/, '$1'))

await Promise.all([
  png(icon, 192, 'icon-192.png'),
  png(icon, 512, 'icon-512.png'),
  png(maskable, 512, 'maskable-512.png'),
  png(maskable, 180, 'apple-touch-icon.png'), // iOS는 모서리를 직접 둥글게 하므로 꽉 찬 사각형
  png(icon, 32, 'favicon-32.png'),
  copyFile(new URL('icon.svg', here), new URL('favicon.svg', out)),
])
console.log('icons written to public/icons')
