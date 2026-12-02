/**
 * Vercel 서버 함수: /api/* 요청을 백엔드로 그대로 전달한다(백엔드에 CORS가 없어 같은 출처로 우회).
 * Next.js 가 아닌 프로젝트에서는 파일명 캐치올이 한 단계만 잡으므로, vercel.json rewrite 가
 * 모든 /api/ 하위 요청을 /api/proxy?__path=<나머지 경로> 로 보낸다.
 * 대상은 환경변수 BACKEND_ORIGIN(예: https://your-backend.example.com, 경로 없이 origin)으로만 정해진다.
 * 백엔드 주소는 코드·응답·오류 메시지 어디에도 드러내지 않는다.
 */

export const config = { maxDuration: 60 }

// 요청·응답에서 전달하지 않는 hop-by-hop 헤더와 프록시가 다시 정해야 하는 헤더
const HOP_BY_HOP = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'proxy-connection',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]
const DROP_REQUEST = ['host', 'content-length', 'forwarded', 'x-real-ip', 'x-forwarded-host', 'x-forwarded-port', 'x-forwarded-proto']
const DROP_RESPONSE = ['content-length', 'content-encoding', 'set-cookie']

function json(status: number, error: string): Response {
  return new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/** BACKEND_ORIGIN 을 검증해 origin 문자열로 돌려준다. 잘못되면 null. */
function readOrigin(): string | null {
  const raw = process.env.BACKEND_ORIGIN?.trim()
  if (!raw) return null
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null
    return u.origin
  } catch {
    return null
  }
}

/** 요청 경로가 /api/... 형태의 안전한 경로인지 확인한다('..'·'//'·역슬래시·제어문자·절대 URL 차단). */
function safePath(rawUrl: string): { path: string; search: string } | null {
  const m = /^[^?#]*/.exec(rawUrl)
  let raw = m ? m[0] : ''
  // 절대 URL 형태(https://...)로 들어오면 경로만 취한다 → 호스트는 무시되지만 형태 자체를 거부한다
  if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) {
    try {
      raw = new URL(raw).pathname
    } catch {
      return null
    }
  }
  if (!raw.startsWith('/api/') && raw !== '/api') return null
  let decoded = raw
  // 이중 인코딩까지 풀어 본 뒤 검사한다
  for (let i = 0; i < 3; i++) {
    try {
      const next = decodeURIComponent(decoded)
      if (next === decoded) break
      decoded = next
    } catch {
      return null
    }
  }
  // eslint-disable-next-line no-control-regex
  if (decoded.includes('\\') || /[\x00-\x1f\x7f]/.test(decoded)) return null
  if (decoded.includes('//')) return null
  if (decoded.split('/').some((s) => s === '..' || s === '.')) return null
  const q = rawUrl.indexOf('?')
  let search = ''
  if (q >= 0) search = '?' + rawUrl.slice(q + 1).split('#')[0]
  return { path: raw, search }
}

/**
 * rewrite 가 넘긴 __path(원래 경로의 /api/ 뒷부분)와 원래 쿼리를 복원한다. __path 는 백엔드로 넘기지 않는다.
 * __path 가 없으면 요청 URL 의 경로를 그대로 쓴다. 클라이언트가 __path 를 덧붙여 둘 이상이면 거부한다.
 */
function originalUrl(afterHost: string): string | null {
  const noHash = afterHost.split('#')[0]
  const q = noHash.indexOf('?')
  const pathname = q >= 0 ? noHash.slice(0, q) : noHash
  const paths: string[] = []
  const rest: string[] = []
  for (const pair of q >= 0 ? noHash.slice(q + 1).split('&') : []) {
    const entry = [...new URLSearchParams(pair)][0]
    if (entry?.[0] === '__path') paths.push(entry[1])
    else rest.push(pair)
  }
  if (paths.length > 1) return null
  const path = paths.length ? '/api/' + paths[0].replace(/\?/g, '%3F').replace(/#/g, '%23') : pathname
  return rest.length ? `${path}?${rest.join('&')}` : path
}

async function handle(request: Request): Promise<Response> {
  const origin = readOrigin()
  if (!origin) {
    return json(503, '서버 설정이 아직 끝나지 않았습니다. 관리자에게 문의해 주세요. (BACKEND_ORIGIN 환경변수가 필요합니다)')
  }

  // 요청 URL 에서 경로·쿼리를 그대로 뽑는다(URL 정규화로 '..' 가 사라지기 전의 원문을 검사)
  const reqUrl = request.url
  const afterHost = reqUrl.replace(/^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i, '')
  const original = originalUrl(afterHost)
  const parsed = original === null ? null : safePath(original)
  if (!parsed) return json(400, '잘못된 요청 경로입니다.')
  // 함수 자기 경로는 전달하지 않는다
  if (/^\/api\/proxy(\/|$)/i.test(parsed.path)) return json(404, '없는 경로입니다.')
  // BACKEND_ORIGIN 을 이 사이트 주소로 잘못 넣으면 자기 자신을 끝없이 부르게 된다
  if (new URL(origin).host === (request.headers.get('x-forwarded-host') ?? request.headers.get('host'))) {
    return json(503, '서버 설정이 잘못되었습니다. 관리자에게 문의해 주세요. (BACKEND_ORIGIN 확인 필요)')
  }

  const target = new URL(origin + parsed.path + parsed.search)
  if (target.origin !== origin) return json(400, '잘못된 요청 경로입니다.')

  const headers = new Headers()
  request.headers.forEach((value, key) => {
    const k = key.toLowerCase()
    if (HOP_BY_HOP.includes(k) || DROP_REQUEST.includes(k) || k.startsWith('x-vercel-')) return
    headers.set(key, value)
  })

  const method = request.method.toUpperCase()
  const hasBody = method !== 'GET' && method !== 'HEAD' && request.body !== null

  let upstream: Response
  try {
    // duplex: Node(undici)가 스트리밍 요청 본문(멀티파트 업로드)을 보내는 데 필요한 옵션
    const init: RequestInit & { duplex?: 'half' } = { method, headers, redirect: 'manual' }
    if (hasBody) {
      init.body = request.body
      init.duplex = 'half'
    }
    upstream = await fetch(target, init)
  } catch {
    return json(502, '서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  }

  const out = new Headers()
  upstream.headers.forEach((value, key) => {
    const k = key.toLowerCase()
    if (HOP_BY_HOP.includes(k) || DROP_RESPONSE.includes(k)) return
    // 리다이렉트 위치에 백엔드 주소가 담겨 있으면 숨긴다
    if (k === 'location') {
      if (value.startsWith(origin)) value = value.slice(origin.length) || '/'
      else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return
    }
    out.set(key, value)
  })
  // 인증된 API 응답은 공유 캐시에 남기지 않는다
  if (!out.has('cache-control')) out.set('cache-control', 'no-store')

  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: out })
}

export default { fetch: handle }
