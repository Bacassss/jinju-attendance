// api/[...path].ts 프록시 함수 점검: 가짜 백엔드(로컬 Node 서버)로 핸들러를 직접 호출한다.
// 실행: node scripts/test-api-proxy.mjs   (Node 22.18+ / 24)
import http from 'node:http'
import assert from 'node:assert/strict'

const mod = await import('../api/[...path].ts')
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
  } else if (u.pathname === '/api/upload') {
    res.writeHead(201, { 'content-type': 'application/json' })
    res.end(JSON.stringify({ size: body.length, ctype: req.headers['content-type'] }))
  } else if (u.pathname === '/api/file') {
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

const call = (path, init) => handler(new Request('https://app.example.test' + path, init))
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

// 멀티파트
const fd = new FormData()
fd.append('code', '123456')
fd.append('file', new Blob([new Uint8Array(200000).fill(7)], { type: 'image/png' }), 's.png')
r = await call('/api/upload', { method: 'POST', body: fd })
j = await r.json()
assert.equal(r.status, 201)
assert.ok(j.size > 200000)
assert.match(j.ctype, /^multipart\/form-data; boundary=/)
ok('멀티파트 업로드')

// 파일 다운로드 + 스트리밍
r = await call('/api/file')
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
  '/other',
  '/apix',
]) {
  r = await call(p)
  assert.equal(r.status, 400, p)
}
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
