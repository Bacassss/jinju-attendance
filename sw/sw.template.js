/* 서비스 워커 원본. 빌드 때 vite.config.ts가 아래 두 자리표시자를 채워 dist/sw.js로 낸다.
   - 앱 셸(HTML·JS·CSS·아이콘·글꼴)만 캐시한다.
   - /api 는 절대 캐시하지 않는다: 항상 네트워크로 보낸다(출결은 최신 서버 값이 기준). */
const VERSION = '__VERSION__'
const CACHE = `e-attendance-${VERSION}`
const SHELL = __PRECACHE__

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('e-attendance-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return // 네트워크 그대로
  if (req.mode === 'navigate') {
    // 화면 이동은 네트워크 우선, 실패(오프라인)하면 캐시된 앱 셸
    event.respondWith(fetch(req).catch(() => caches.match('/index.html')))
    return
  }
  // ignoreVary: 서버의 'Vary: Origin' 때문에 모듈 스크립트(Origin 헤더 있음)가 미리 담은 셸과 어긋나 오프라인에서 빈 화면이 되는 것을 막는다
  event.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req)))
})
