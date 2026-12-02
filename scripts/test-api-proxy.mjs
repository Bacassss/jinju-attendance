// vercel.json rewrite + api/proxy.ts 프록시 함수 점검: 가짜 백엔드(로컬 Node 서버)로 핸들러를 직접 호출한다.
// 실행: node scripts/test-api-proxy.mjs   (Node 22.18+ / 24)
import http from 'node:http'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const mod = await import('../api/proxy.ts')
const handler = mod.default.fetch

const seen = []
const backend = http.createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const body = Buffer.concat(chunks)
  seen.push({ method: req.method, url: req.url, headers: req.headers, body })
  const u = new URL(req.url, 'http://x')
  if (u.pathname === '/api/echo') {
    res.writeHead(200, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ method: req.method, query: u.search, auth: req.headers.authorization ?? null, body: body.toString('utf8') }))
  } else if (u.pathname === '/api/signatures/versions/1/upload') {
    res.writeHead(201, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ size: body.length, ctype: req.headers['content-type'] }))
  } else if (u.pathname === '/api/signatures/documents/7/file') {
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="a.pdf"' })
    res.write(Buffer.from([1, 2, 3]))
    setTimeout(() => res.end(Buffer.from([4, 5, 6])), 30)
  } else if (u.pathname === '/api/401') {
    res.writeHead(401, { 'content-type': 'application/json' })
    res.end('{"detail":"unauthorized"}')
  } else if (u.pathname === '/api/422') {
    res.writeHead(422, { 'content-type': 'application/json' })
    res.end('{"detail":[{"msg":"bad"}]}')
  } else if (u.pathname === '/api/redirect') {
    res.writeHead(302, { location: `http://127.0.0.1:${backend.address().port}/api/echo` })
    res.end()
  } else {
    res.writeHead(404, { 'content-type': 'application/json' })
    res.end('{"detail":"nf"}')
  }
})
await new Promise((r) => backend.listen(0, '127.0.0.1', r))
const origin = `http://127.0.0.1:${backend.address().port}`
process.env.BACKEND_ORIGIN = origin

// Vercel rewrite 흉내: 첫 번째로 맞는 규칙의 destination 에 $1 을 넣고 원래 쿼리를 이어 붙인다.
// 원래 경로가 URL 에 남는지는 플랫폼에 달려 있어 함수는 두 형태를 모두 받는다. 최종 판정은 배포 후 curl.
const { rewrites } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'))
function rewrite(url) {
  const [pathname, query] = url.split(/\?(.*)/s)
  if (pathname === '/api/proxy') return url // 함수 파일은 rewrite 보다 먼저 응답한다
  for (const { source, destination } of rewrites) {
    const m = new RegExp(`^${source}$`).exec(pathname)
    if (!m) continue
    const dest = destination.replace('$1', m[1] ?? '')
    return query ? `${dest}${dest.includes('?') ? '&' : '?'}${query}` : dest
  }
  return null
}
const call = (path, init) => {
  const u = new URL(path, 'https://app.example.test')
  const asked = u.pathname + u.search
  return handler(new Request(u.origin + (rewrite(asked) ?? asked), init))
}
let pass = 0
const ok = (name) => console.log('ok  -', name, ++pass && '')

// GET + 쿼리 + Authorization
let r = await call('/api/echo?a=1&b=%ED%95%9C', { headers: { authorization: 'Bearer tok', host: 'evil.test' } })
let j = await r.json()
assert.equal(r.status, 200)
assert.equal(j.query, '?a=1&b=%ED%95%9C')
assert.equal(j.auth, 'Bearer tok')
assert.notEqual(seen.at(-1).headers.host, 'evil.test')
ok('GET 쿼리·Authorization 전달, host 정리')

// POST JSON
r = await call('/api/echo', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"x":1}' })
j = await r.json()
assert.equal(j.method, 'POST')
assert.equal(j.body, '{"x":1}')
ok('POST JSON 본문')

// PATCH
r = await call('/api/echo', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: '{"y":2}' })
assert.equal((await r.json()).body, '{"y":2}')
ok('PATCH 본문')

// rewrite 규칙
assert.equal(rewrite('/api/auth/login'), '/api/proxy?__path=auth/login')
assert.equal(rewrite('/api/x/y/z?a=1'), '/api/proxy?__path=x/y/z&a=1')
for (const p of ['/login', '/home', '/a/b', '/apix']) assert.equal(rewrite(p), '/index.html', p)
for (const p of ['/assets/x.js', '/sw.js', '/manifest.webmanifest', '/icons/a.png', '/fonts/a.woff2', '/api']) {
  assert.equal(rewrite(p), null, p)
}
ok('rewrite: 다단계 /api, SPA 폴백, 정적 파일 제외')

// 다단계 경로 + 쿼리 보존, __path 비전달
await call('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"u":"x"}' })
assert.equal(seen.at(-1).url, '/api/auth/login')
assert.equal(seen.at(-1).method, 'POST')
assert.equal(seen.at(-1).body.toString(), '{"u":"x"}')
await call('/api/attendance/daily?work_date=2026-12-03&q=%ED%95%9C+a&q=2')
assert.equal(seen.at(-1).url, '/api/attendance/daily?work_date=2026-12-03&q=%ED%95%9C+a&q=2')
await call('/api/submissions/1/rows/2/%ED%95%9C/pdf')
assert.equal(seen.at(-1).url, '/api/submissions/1/rows/2/%ED%95%9C/pdf')
// 플랫폼이 __path 를 인코딩해 넘기거나 원래 경로를 URL 에 남기는 경우
for (const u of ['/api/proxy?__path=auth%2Fme&a=1', '/api/auth/me?a=1&__path=auth/me', '/api/auth/me?a=1']) {
  await handler(new Request('https://app.example.test' + u))
  assert.equal(seen.at(-1).url, '/api/auth/me?a=1', u)
}
ok('다단계 경로·쿼리 보존, __path 비전달')

// 멀티파트
const fd = new FormData()
fd.append('code', '123456')
fd.append('file', new Blob([new Uint8Array(200000).fill(7)], { type: 'image/png' }), 's.png')
r = await call('/api/signatures/versions/1/upload', { method: 'POST', body: fd })
j = await r.json()
assert.equal(r.status, 201)
assert.ok(j.size > 200000)
assert.match(j.ctype, /^multipart\/form-data; boundary=/)
ok('멀티파트 업로드')

// 파일 다운로드 + 스트리밍
r = await call('/api/signatures/documents/7/file')
assert.equal(r.headers.get('content-type'), 'application/pdf')
assert.equal(r.headers.get('content-disposition'), 'attachment; filename="a.pdf"')
const buf = Buffer.from(await r.arrayBuffer())
assert.deepEqual([...buf], [1, 2, 3, 4, 5, 6])
ok('파일 다운로드(Content-Type·Content-Disposition·스트림)')

// 401 / 422 / 404
r = await call('/api/401')
assert.equal(r.status, 401)
assert.deepEqual(await r.json(), { detail: 'unauthorized' })
r = await call('/api/422')
assert.equal(r.status, 422)
r = await call('/api/nothing')
assert.equal(r.status, 404)
ok('401·422·404 그대로 전달')

// 리다이렉트 Location 에서 백엔드 주소 제거
r = await call('/api/redirect')
assert.equal(r.status, 302)
assert.ok(!r.headers.get('location').includes('127.0.0.1'))
ok('리다이렉트 Location 에 백엔드 주소 없음')

// 경로 우회 차단
const before = seen.length
for (const p of [
  '/api/../secret',
  '/api/%2e%2e/secret',
  '/api/%252e%252e/secret',
  '/api/a/..%2fb',
  '/api//evil.test/x',
  '/api/a%5cb',
  '/api/a%00b',
]) {
  r = await call(p)
  assert.equal(r.status, 400, p)
}
// __path 직접 조작·자기 경로 호출
const sent = seen.length
for (const [u, status] of [
  ['/api/proxy?__path=../secret', 400],
  ['/api/proxy?__path=%2e%2e%2fsecret', 400],
  ['/api/proxy?__path=%252e%252e/secret', 400],
  ['/api/proxy?__path=/evil.test/x', 400],
  ['/api/proxy?__path=a%5cb', 400],
  ['/api/proxy?__path=a&__path=b', 400],
  ['/api/proxy?__path=proxy', 404],
  ['/api/proxy?__path=proxy/x', 404],
  ['/api/proxy', 404],
  ['/other', 400],
]) {
  r = await handler(new Request('https://app.example.test' + u))
  assert.equal(r.status, status, u)
}
r = await handler(new Request('https://app.example.test/api/echo', { headers: { host: new URL(origin).host } }))
assert.equal(r.status, 503)
assert.equal(seen.length, sent)
// 절대 URL 형태 요청 라인
r = await handler({ url: 'https://app.example.test/https://evil.test/x', headers: new Headers(), method: 'GET', body: null })
assert.equal(r.status, 400)
r = await handler({ url: 'http://evil.test/api/echo', headers: new Headers(), method: 'GET', body: null })
assert.equal(r.status, 200)
assert.equal(seen.at(-1).headers.host, new URL(origin).host)
assert.equal(seen.length, before + 1, '차단된 경로는 백엔드로 가지 않아야 함')
ok('경로 우회·절대 URL 차단, 대상 호스트 고정')

// 오류 메시지에 백엔드 주소 비노출
backend.close()
backend.closeAllConnections?.()
r = await call('/api/echo')
assert.equal(r.status, 502)
assert.ok(!(await r.text()).includes('127.0.0.1'))
ok('연결 실패 502, 주소 비노출')

// BACKEND_ORIGIN 누락·잘못됨
for (const v of [undefined, '', 'not a url', 'ftp://x.test']) {
  if (v === undefined) delete process.env.BACKEND_ORIGIN
  else process.env.BACKEND_ORIGIN = v
  r = await call('/api/echo')
  assert.equal(r.status, 503)
  j = await r.json()
  assert.match(j.error, /서버 설정/)
}
ok('BACKEND_ORIGIN 누락·오류 503')

console.log(`\n${pass} 그룹 통과`)
