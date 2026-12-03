// 화면 전체를 돌며 부서코드(P01-D01 형태)가 보이는 글자·접근성 속성에 없는지 확인한다.
// 사용: 미리 `npx vite preview --port 5600`을 켜고 agent-browser 세션에 로그인해 둔 뒤
//   node scripts/check-no-dept-code.mjs <agent-browser-세션> [주소]
import { execFileSync, execSync } from 'node:child_process'
import { join } from 'node:path'

const session = process.argv[2]
const url = process.argv[3] ?? 'http://localhost:5600/'
if (!session) throw new Error('agent-browser 세션 이름을 넘겨 주세요.')
const CODE = /P\d+-D\d+/

// Windows의 .cmd 래퍼는 인자 따옴표를 깨뜨리므로 전역 패키지의 JS 진입점을 node로 직접 실행한다
const entry = join(execSync('npm root -g', { encoding: 'utf8' }).trim(), 'agent-browser', 'bin', 'agent-browser.js')
const ab = (...args) => execFileSync(process.execPath, [entry, '--session', session, ...args], { encoding: 'utf8' })
const js = (code) => {
  const out = ab('eval', code).trim()
  try { return JSON.parse(out) } catch { return out }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// 보이는 글자 + 접근성 속성(aria-label/title/placeholder/alt) + option 표시 글자 + 문서 제목
const SNAPSHOT = `JSON.stringify({
  title: document.title,
  text: document.body.innerText,
  attrs: [...document.querySelectorAll('[aria-label],[title],[placeholder],[alt]')].flatMap(e => ['aria-label','title','placeholder','alt'].map(a => e.getAttribute(a)).filter(Boolean)),
  options: [...document.querySelectorAll('option')].map(o => o.textContent)
})`

let failures = 0
async function scan(label) {
  await wait(900)
  const snap = JSON.parse(js(SNAPSHOT))
  const hay = [snap.title, snap.text, ...snap.attrs, ...snap.options].join('\n')
  const hit = hay.match(CODE)
  console.log(`${hit ? 'FAIL' : 'ok  '}  ${label}${hit ? `  -> ${hit[0]}` : ''}`)
  if (hit) failures++
}
const click = (selector, index = 0) => js(`(()=>{const e=document.querySelectorAll(${JSON.stringify(selector)})[${index}];if(e){e.click();return 'clicked'}return 'missing'})()`)

ab('set', 'viewport', '390', '844')
ab('open', url)
await scan('일별 출결')
click('.opt.oE'); await scan('조퇴 시트'); click('.sheet .btn.lg')
await wait(400)
click('.tabs button', 1); await scan('월 출석부')
click('.ledger .lc:not(:disabled)'); await scan('칸 수정 시트'); click('.sheet .btn.lg')
await wait(400)
click('.tabs button', 2); await scan('확인서 서명')
click('.sign-row:not(:disabled)'); await scan('서명 시트'); click('.sheet .btn.lg')
await wait(400)
click('.page-head .btn'); await scan('서명본·스캔본 관리'); click('.sheet .btn.lg')
await wait(400)
click('.tabs button', 0)
click('.hd-ico[href]'); await scan('홈')
click('.home-account .btn'); await scan('로그아웃 확인'); click('.confirm .btn')
ab('open', url + '#/')
js(`localStorage.setItem('pj-theme','dark');location.reload()`); await scan('다크 모드')
js(`localStorage.removeItem('pj-theme');location.reload()`)
console.log(failures ? `\n${failures}개 화면에서 부서코드가 보입니다.` : '\n모든 화면에서 부서코드가 보이지 않습니다.')
process.exit(failures ? 1 : 0)
