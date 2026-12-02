import { readFileSync, readdirSync } from 'node:fs'
import { join, sep } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** 빌드 결과 파일 목록을 sw/sw.template.js에 채워 dist/sw.js로 낸다(앱 셸 캐시·버전 갱신). */
function serviceWorker(): Plugin {
  return {
    name: 'e-attendance-sw',
    apply: 'build',
    generateBundle(_, bundle) {
      const walk = (dir: string): string[] =>
        readdirSync(join('public', dir), { withFileTypes: true }).flatMap((e) =>
          e.isDirectory() ? walk(join(dir, e.name)) : [`/${join(dir, e.name).split(sep).join('/')}`],
        )
      const publicFiles = walk('').filter((f) => f !== '/sw.js')
      const built = Object.keys(bundle).map((f) => `/${f}`)
      // noto.woff2 는 Pretendard 로 바꾼 뒤 화면에서 쓰지 않아 셸에 담지 않는다
      const shell = ['/', '/index.html', ...built, ...publicFiles.filter((f) => f !== '/assets/noto.woff2')]
      const assets = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f)).sort().join('|')
      let hash = 0
      for (const ch of assets + publicFiles.join('|')) hash = (hash * 31 + ch.charCodeAt(0)) | 0
      const src = readFileSync('sw/sw.template.js', 'utf8')
        .replace('__PRECACHE__', JSON.stringify(shell))
        .replace('__VERSION__', Math.abs(hash).toString(36))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: src })
    },
  }
}

// 백엔드에 CORS가 없어 개발·미리보기 서버가 /api를 백엔드로 넘긴다. 주소는 VITE_API_TARGET(.env.local)
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_API_TARGET || 'http://localhost:8000'
  const proxy = { '/api': { target, changeOrigin: true } }
  return {
    plugins: [react(), serviceWorker()],
    server: { port: 5600, host: true, proxy },
    preview: { port: 5600, host: true, proxy },
  }
})
