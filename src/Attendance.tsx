// UI-UX attendance.html(모바일 전자출석)을 React로 옮긴 화면. 클래스·문구·구조는 원본 그대로, 자료만 Back API.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  getDailyAttendance,
  listParticipants,
  saveAttendance,
  type Attendance,
  type AttendanceKind,
  type Participant,
  type Session,
} from './api'
import { PwaBanner } from './pwa'
import { deptName, clean } from './dept'
import { useDepartmentNames, useDepartments } from './departments'
import { ManageSheet, SignList, SignSheet, useSignData, type SignRow } from './Signatures'
import type { DocumentStatus } from './api'
import { Icon, Toasts, currentTheme, toast, toggleTheme, useRipple, useStyles } from './ui'
import commonCss from './uiux/common.css?inline'
import uiCss from './uiux/ui-components.css?inline'
import wfCss from './uiux/workflow-ui.css?inline'
import refineCss from './uiux/ux-refine.css?inline'
import attendanceCss from './uiux/attendance.css?inline'
import tasteCss from './uiux/taste.css?inline'

const DOW = ['일', '월', '화', '수', '목', '금', '토']
const LAB: Record<string, string> = { P: '출근', E: '조퇴', L: '연차', A: '결근' }
const SHORT: Record<string, string> = { P: '출', E: '조', L: '연', A: '결' }
const ROLE_LABEL: Record<string, string> = {
  system_admin: '시스템 관리자',
  payroll_officer: '인건비 담당자',
  department_head: '부서장',
  department_staff: '부서 담당자',
  viewer: '조회 전용',
}
// 근무일로부터 이 일수가 지나면 이미 기록된 출결을 고칠 때 사유가 필요하다(Back: "마감 후에는 사유가 필요하다")
const CLOSE_AFTER_DAYS = 3

const pad = (n: number) => String(n).padStart(2, '0')
const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const dowOf = (d: string) => new Date(`${d}T00:00:00`).getDay()
const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8)}`
const addDays = (d: string, n: number) => localDate(new Date(new Date(`${d}T00:00:00`).getTime() + n * 86_400_000))
const workdaysOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const out: string[] = []
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const s = `${y}-${pad(m)}-${pad(d)}`
    if (dowOf(s) % 6) out.push(s)
  }
  return out
}

/** 월~금이 모두 이 달에 들어 있는 주만 주휴 판정 대상(common.js weeks) */
const weeksOf = (days: string[]) => {
  const map: Record<string, string[]> = {}
  for (const d of days) {
    const dt = new Date(`${d}T00:00:00`)
    dt.setDate(dt.getDate() - dt.getDay())
    ;(map[dt.toISOString()] ??= []).push(d)
  }
  return Object.values(map).filter((w) => w.length === 5)
}

interface Worker {
  id: string
  name: string
  hours: number
  rate: number
  start: string
  end: string | null
  dept: string
}
interface Cell {
  id: string
  code: string
}
type AttMap = Record<string, Record<string, Cell>>

const toCode = (a: Pick<Attendance, 'kind' | 'early_leave_hours'>) =>
  a.kind === 'present' ? 'P' : a.kind === 'annual_leave' ? 'L' : a.kind === 'absent' ? 'A' : `E${Number(a.early_leave_hours ?? 1)}`
const toKind = (code: string): AttendanceKind =>
  code === 'P' ? 'present' : code === 'L' ? 'annual_leave' : code === 'A' ? 'absent' : 'early_leave'
const label = (v: string) => (!v ? '미입력' : v[0] === 'E' ? `조퇴 ${v.slice(1)}시간` : LAB[v])
const recog = (w: Worker, v: string) => (!v || v === 'A' ? 0 : v[0] === 'E' ? Math.max(0, w.hours - +v.slice(1)) : w.hours)
const errText = (e: unknown) => (e instanceof ApiError ? e.message : '요청을 처리하지 못했습니다. 다시 시도해 주세요.')

function attendanceError(w: Worker, d: string, today: string, month: string, v = 'P'): string {
  if (!workdaysOf(month).includes(d)) return '선택한 업무월의 평일에만 출결을 입력할 수 있습니다.'
  if (d > today) return '미래 날짜의 출결은 입력할 수 없습니다.'
  if (d < w.start || (w.end && d > w.end)) return '참여기간 밖의 날짜입니다. 참여 시작일·종료일을 확인해 주세요.'
  if (!(w.hours > 0 && w.rate > 0)) return '참여자 관리에서 계약시간과 시급을 먼저 등록해 주세요.'
  if (v && !['P', 'L', 'A'].includes(v) && !/^E\d+(?:\.\d+)?$/.test(v)) return '출결 구분을 확인해 주세요.'
  if (v.startsWith('E') && !(Number(v.slice(1)) > 0 && Number(v.slice(1)) < w.hours)) return '조퇴시간은 0보다 크고 계약시간보다 작아야 합니다.'
  return ''
}

type Sheet =
  | { type: 'early'; w: Worker; d: string; h: number }
  | { type: 'reason'; w: Worker; d: string; before: string; v: string; error: boolean }
  | { type: 'cell'; w: Worker; d: string }
  | { type: 'sign'; row: SignRow; doc: DocumentStatus }
  | { type: 'manage' }

// 홈(대시보드)은 다른 화면에서 맡는다. 주소를 바꿀 수 있게 VITE_HOME_URL을 받고, 없으면 준비중 안내(#/home)로 간다
const HOME_HREF: string = import.meta.env.VITE_HOME_URL || '#/home'

interface Props {
  session: Session
  onLogout: () => void
}

export default function AttendanceApp({ session, onLogout }: Props) {
  useStyles([uiCss, commonCss, wfCss, refineCss, attendanceCss, tasteCss])
  useRipple()
  const today = useMemo(() => localDate(new Date()), [])
  const [theme, setTheme] = useState(currentTheme)
  const [tab, setTab] = useState<'today' | 'month' | 'sign'>('today')
  const [month, setMonth] = useState(today.slice(0, 7))
  const days = useMemo(() => workdaysOf(month), [month])
  const [date, setDate] = useState(() => workdaysOf(today.slice(0, 7)).filter((d) => d <= today).at(-1) ?? workdaysOf(today.slice(0, 7))[0])
  const [workers, setWorkers] = useState<Worker[]>([])
  const [att, setAtt] = useState<AttMap>({})
  const [loaded, setLoaded] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [tick, setTick] = useState(0)
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [sheetOut, setSheetOut] = useState(false)
  const [bump, setBump] = useState('')
  const [busy, setBusy] = useState(false)

  const scopes = useMemo(() => session.user.scopes ?? [], [session.user.scopes])
  const departments = useDepartments(session)
  useDepartmentNames()
  // 선택지: 로그인 범위의 (사업, 부서) 쌍. 범위에 부서가 없는 계정(관리자)은 GET /api/departments 목록을 쓴다
  const deptOptions = useMemo(() => {
    const fromScopes = scopes
      .filter((s) => s.department_code)
      .map((s) => ({ project: s.project_code ?? undefined, code: s.department_code! }))
    const list = fromScopes.length ? fromScopes : departments.map((d) => ({ project: d.project_code, code: d.department_code }))
    return list.map((o) => ({ ...o, key: `${o.project ?? ''}|${o.code}` }))
  }, [scopes, departments])
  const [deptPick, setDeptPick] = useState('')
  const picked = deptOptions.find((o) => o.key === deptPick) ?? deptOptions[0]
  const dept = picked?.code ?? ''
  const project = picked?.project ?? scopes.find((s) => s.project_code)?.project_code ?? undefined
  const scope = useMemo(() => ({ department_code: dept || undefined, project_code: project }), [dept, project])
  const key = `${month}|${scope.department_code ?? ''}|${scope.project_code ?? ''}|${tick}`

  useEffect(() => {
    let alive = true
    const fetchDays = days.filter((d) => d <= today)
    Promise.all([listParticipants(scope, month), Promise.all(fetchDays.map((d) => getDailyAttendance(scope, d)))])
      .then(([people, perDay]) => {
        if (!alive) return
        const map: AttMap = {}
        perDay.forEach((list, i) => {
          for (const a of list) (map[a.participation_id] ??= {})[fetchDays[i]] = { id: a.id, code: toCode(a) }
        })
        setWorkers(
          people.map((p: Participant) => ({
            id: p.participation_id,
            name: p.name,
            hours: p.contract_hours,
            rate: Number(p.unit_wage),
            start: p.start_date,
            end: p.end_date,
            dept: p.department_code,
          })),
        )
        setAtt(map)
        setLoadError(null)
        setLoaded(key)
      })
      .catch((e: unknown) => {
        if (!alive) return
        setLoadError(errText(e))
        setLoaded(key)
      })
    return () => {
      alive = false
    }
    // key가 month·scope·tick을 모두 담는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const loading = loaded !== key && workers.length === 0 && !loadError
  const val = useCallback((w: Worker, d = date) => att[w.id]?.[d]?.code ?? '', [att, date])
  const closedDay = (d: string) => d < addDays(today, -CLOSE_AFTER_DAYS)
  const err = (w: Worker, d: string, v = 'P') => attendanceError(w, d, today, month, v)

  const calc = (w: Worker) => {
    let dayN = 0
    let rec = 0
    let early = 0
    let leave = 0
    for (const dt of days) {
      const v = att[w.id]?.[dt]?.code
      if (!v || err(w, dt, v)) continue
      if (v === 'P') {
        dayN++
        rec += w.hours
      } else if (v[0] === 'E') {
        const h = +v.slice(1) || 1
        dayN++
        early += h
        rec += w.hours - h
      } else if (v === 'L') {
        leave++
        rec += w.hours
      }
    }
    let weekly = 0
    for (const wk of weeksOf(days)) {
      if (wk.every((dt) => att[w.id]?.[dt]?.code && att[w.id][dt].code !== 'A' && !err(w, dt, att[w.id][dt].code))) weekly++
    }
    return { days: dayN, recog: rec, early, leave, weekly, amount: (rec + weekly * w.hours) * w.rate }
  }

  const signRows: SignRow[] = workers.map((w) => ({ id: w.id, name: w.name, hours: w.hours, ...calc(w) }))
  const sign = useSignData(scope, month, tab === 'sign' && workers.length > 0, signRows, tick)

  async function printDoc() {
    const el = document.getElementById('print')
    if (!el) return
    const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
    el.innerHTML = `<img class="print-logo" src="/assets/jinju-logo.png" alt="진주시 로고" width="409" height="300"><h1>${periodLabel} 출석 확인서</h1><p style="text-align:center">${esc(deptName(dept, project))} · 담당 ${esc(name)}</p><table><thead><tr><th>성명</th><th>근무일수</th><th>인정시간</th><th>조퇴시간</th><th>연차</th><th>청구 금액(원)</th><th>본인 서명</th></tr></thead><tbody>${signRows
      .map((r) => `<tr><td>${esc(r.name)}</td><td>${r.days}</td><td>${r.recog}</td><td>${r.early}</td><td>${r.leave}</td><td>${r.amount.toLocaleString('ko-KR')}</td><td>${sign.data?.docs.get(r.id)?.status === 'signed' ? '서명 완료' : '(서명·도장)'}</td></tr>`)
      .join('')}</tbody></table>`
    // 로고가 그려지기 전에 인쇄 창이 열리지 않게 한다. 불러오지 못해도 인쇄는 진행한다
    await el.querySelector('img')?.decode().catch(() => {})
    window.print()
  }

  async function write(w: Worker, d: string, v: string, reason?: string): Promise<boolean> {
    const e = err(w, d, v)
    if (e) {
      toast(e, 'bad')
      return false
    }
    const cur = att[w.id]?.[d]
    if (cur?.code === v) return false
    try {
      const saved = await saveAttendance(
        { participationId: w.id, workDate: d, existingId: cur?.id ?? null },
        { kind: toKind(v), earlyLeaveHours: v[0] === 'E' ? v.slice(1) : null, reason: reason?.trim() || null },
      )
      setAtt((m) => ({ ...m, [w.id]: { ...m[w.id], [d]: { id: saved.id, code: toCode(saved) } } }))
      return true
    } catch (e2) {
      toast(errText(e2), 'bad')
      return false
    }
  }

  function closeSheet() {
    setSheetOut(true)
    setTimeout(() => {
      setSheet(null)
      setSheetOut(false)
    }, 210)
  }

  async function commit(w: Worker, d: string, v: string, reason?: string) {
    const before = val(w, d)
    if (before === v) return
    // Back: 마감 후 이미 기록된 출결을 고칠 때만 사유가 필요하다
    if (closedDay(d) && before && reason === undefined) {
      setSheet({ type: 'reason', w, d, before, v, error: false })
      return
    }
    if (!(await write(w, d, v, reason))) return
    setBump(`${w.id}|${d}`)
    setTimeout(() => setBump(''), 600)
    toast(d === today ? `${w.name} · ${label(v)} 저장` : `${w.name} ${md(d)} 수정 · 변경 이력에 기록했습니다.`, 'good')
  }

  function pick(w: Worker, d: string, k: string) {
    const e = err(w, d)
    if (e) return toast(e, 'bad')
    if (k === 'E' && w.hours <= 0.5) return toast('이 계약시간에서는 조퇴를 입력할 수 없습니다.', 'bad')
    if (k === 'E') {
      const cur = val(w, d)
      const max = w.hours - 0.5
      setSheet({ type: 'early', w, d, h: Math.min(max, Math.max(0.5, cur[0] === 'E' ? Number(cur.slice(1)) : 1)) })
      return
    }
    void commit(w, d, k)
  }

  async function allPresent() {
    const todo = workers.filter((w) => !val(w) && !err(w, date))
    setBusy(true)
    const results = await Promise.all(todo.map((w) => write(w, date, 'P')))
    setBusy(false)
    const okCount = results.filter(Boolean).length
    setBump(`all|${date}`)
    setTimeout(() => setBump(''), 800)
    if (okCount === todo.length) toast(`${okCount}명을 출근으로 저장했습니다.`, 'good')
    else toast(`${okCount}명 저장, ${todo.length - okCount}명은 저장하지 못했습니다.`, 'bad')
  }

  const eligible = workers.filter((w) => !err(w, date))
  const entered = eligible.filter((w) => val(w)).length
  const left = eligible.length - entered
  const closed = closedDay(date)
  const periodLabel = `${month.slice(0, 4)}년 ${Number(month.slice(5))}월`
  const name = clean(session.user.name)
  const roleLabel = ROLE_LABEL[session.user.role] ?? session.user.role
  const viewKey = `${tab}${date}${dept}${month}`
  const daysRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    daysRef.current?.querySelector('.day[aria-pressed=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' })
  }, [date, month])

  const ledger = () => (
      <table className="ledger">
        <thead>
          <tr>
            <th className="nm">참여자</th>
            {days.map((d) => (
              <th key={d} className={d === date ? 'sel' : ''}>
                {+d.slice(8)}
                <small>{DOW[dowOf(d)]}</small>
              </th>
            ))}
            <th className="tot">일수</th>
            <th className="tot">인정h</th>
            <th className="tot">조퇴h</th>
            <th className="tot">연차</th>
          </tr>
        </thead>
        <tbody>
          {workers.map((w) => {
            const c = calc(w)
            return (
              <tr key={w.id}>
                <td className="nm">{w.name}</td>
                {days.map((d) => {
                  const v = val(w, d)
                  const k = v ? v[0] : 'N'
                  const e = err(w, d)
                  return (
                    <td key={d} className={d === date ? 'sel' : ''}>
                      <button
                        className={`lc l${k} ${bump === `${w.id}|${d}` ? 'flash' : ''}`}
                        disabled={!!e}
                        title={e}
                        aria-label={`${w.name} ${md(d)} ${label(v)}`}
                        onClick={() => setSheet({ type: 'cell', w, d })}
                      >
                        <span>{e ? '—' : v ? SHORT[k] + (k === 'E' ? v.slice(1) : '') : '·'}</span>
                      </button>
                    </td>
                  )
                })}
                <td className="tot num">{c.days}</td>
                <td className="tot num">{c.recog}</td>
                <td className="tot num">{c.early}</td>
                <td className="tot num">{c.leave}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
  )

  const legend = (
    <div className="legend">
      <span><i style={{ background: 'var(--green)' }} />출 출근</span>
      <span><i style={{ background: 'var(--warn)' }} />조n 조퇴(시간)</span>
      <span><i style={{ background: 'var(--blue)' }} />연 연차</span>
      <span><i style={{ background: 'var(--danger)' }} />결 결근</span>
    </div>
  )

  const sheetBody = () => {
    if (!sheet) return null
    if (sheet.type === 'sign' && sign.data?.versionId)
      return (
        <SignSheet
          row={sheet.row}
          doc={sheet.doc}
          versionId={sign.data.versionId}
          monthNumber={Number(month.slice(5))}
          onClose={closeSheet}
          onSaved={() => {
            closeSheet()
            setTick((t) => t + 1)
          }}
        />
      )
    if (sheet.type === 'manage' && sign.data)
      return (
        <ManageSheet
          data={sign.data}
          onClose={closeSheet}
          onSaved={() => {
            closeSheet()
            setTick((t) => t + 1)
          }}
        />
      )
    if (sheet.type === 'sign' || sheet.type === 'manage') return null
    const { w, d } = sheet
    if (sheet.type === 'early') {
      const max = w.hours - 0.5
      const step = (n: number) => setSheet({ ...sheet, h: Math.min(max, Math.max(0.5, sheet.h + n)) })
      return (
        <>
          <h2>{w.name} · 조퇴 시간</h2>
          <p className="muted" style={{ fontSize: 13 }}>계약 {w.hours}시간 · 조퇴한 날도 근무 1일로 계산합니다.</p>
          <div className="stepper-n">
            <button aria-label="30분 줄이기" onClick={() => step(-0.5)}><Icon name="minus" /></button>
            <b className="num" aria-live="polite">{sheet.h}시간</b>
            <button aria-label="30분 늘리기" onClick={() => step(0.5)}><Icon name="plus" /></button>
          </div>
          <p style={{ textAlign: 'center', fontSize: 15 }}>인정 <b className="num">{w.hours - sheet.h}</b>시간</p>
          <div className="acts">
            <button className="btn lg" onClick={closeSheet}>취소</button>
            <button
              className="btn primary lg"
              onClick={() => {
                const v = `E${sheet.h}`
                closeSheet()
                void commit(w, d, v)
              }}
            >
              <Icon name="check" />저장
            </button>
          </div>
        </>
      )
    }
    if (sheet.type === 'reason') {
      return (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const text = String(new FormData(e.currentTarget).get('reason') ?? '').trim()
            if (text.length < 5) return setSheet({ ...sheet, error: true })
            closeSheet()
            void commit(w, d, sheet.v, text)
          }}
        >
          <h2>마감 후 수정</h2>
          <p className="muted" style={{ fontSize: 13, margin: '4px 0 12px' }}>
            {w.name} · {md(d)} · <b style={{ color: 'var(--text)' }}>{label(sheet.before)} → {label(sheet.v)}</b>
            <br />
            마감된 날짜는 사유를 남겨야 하며 변경 이력이 보존됩니다.
          </p>
          <label className="label" htmlFor="rs">수정 사유 (필수)</label>
          <textarea className="input" id="rs" name="reason" maxLength={500} placeholder="예: 출석부 대조 결과 조퇴 누락 확인" />
          <div className={`field-err${sheet.error ? ' on' : ''}`} role="alert">사유를 5자 이상 적어 주세요.</div>
          <div className="acts">
            <button type="button" className="btn lg" onClick={closeSheet}>취소</button>
            <button type="submit" className="btn primary lg">수정 저장</button>
          </div>
        </form>
      )
    }
    const cur = val(w, d)
    return (
      <>
        <h2>{w.name} · {md(d)} ({DOW[dowOf(d)]})</h2>
        <p className="muted" style={{ fontSize: 13, marginBottom: 14 }}>현재 {label(cur)} · 계약 {w.hours}시간</p>
        <div className="opts">
          {Object.keys(LAB).map((x) => (
            <button
              key={x}
              className={`opt o${x}`}
              aria-pressed={cur[0] === x}
              onClick={() => {
                closeSheet()
                setTimeout(() => pick(w, d, x), 220)
              }}
            >
              {LAB[x]}
            </button>
          ))}
        </div>
        <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
          <button className="btn lg" onClick={closeSheet}>닫기</button>
        </div>
      </>
    )
  }

  const sheetRef = useRef<HTMLDivElement>(null)
  const hasSheet = sheet !== null
  useEffect(() => {
    if (hasSheet) sheetRef.current?.querySelector<HTMLElement>('button,textarea,input')?.focus({ preventScroll: true })
  }, [hasSheet])

  const notReady = workers.some((w) => !(w.hours > 0 && w.rate > 0))

  return (
    <>
      <div className="app" id="app">
            <header className="hd">
              <div className="hd-top">
                <span className="hd-brand">
                  <img src="/assets/jinju-logo.png" alt="진주시 로고" width={409} height={300} />
                </span>
                <div className="hd-title">
                  <b>전자출결</b>
                  <span>{name} · {roleLabel}</span>
                </div>
                <button className="hd-ico" aria-label="새로 불러오기" onClick={() => setTick((t) => t + 1)}><Icon name="refresh" /></button>
                <button className="hd-ico mobile-theme" aria-label="밝은/어두운 화면 전환" onClick={() => setTheme(toggleTheme())}>
                  <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
                </button>
              </div>
              <div className="hd-row">
                <a className="hd-ico" href={HOME_HREF} aria-label="홈"><Icon name="home" /></a>
                <select id="dept" aria-label="부서 선택" value={picked?.key ?? ''} onChange={(e) => setDeptPick(e.target.value)}>
                  {deptOptions.length ? deptOptions.map((x) => <option key={x.key} value={x.key}>{deptName(x.code, x.project)}</option>) : <option value="">{deptName(null)}</option>}
                </select>
              </div>
              <div className="hd-sub">
                <label className="period-picker">
                  업무월
                  <input
                    type="month"
                    id="period"
                    value={month}
                    aria-label="업무월 선택"
                    onChange={(e) => {
                      const m = e.target.value
                      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(m)) return
                      setMonth(m)
                      const wd = workdaysOf(m)
                      setDate(wd.filter((d) => d <= today).at(-1) ?? wd[0])
                    }}
                  />
                </label>
                <button className="hd-logout" onClick={onLogout}><Icon name="out" />로그아웃</button>
              </div>
              <div className="days" role="group" aria-label="날짜 선택" ref={daysRef}>
                {days.map((x) => {
                  const n = workers.filter((w) => val(w, x)).length
                  return (
                    <button
                      key={x}
                      className={`day ${x === today ? 'today' : ''}`}
                      aria-pressed={x === date}
                      disabled={x > today}
                      aria-label={`${md(x)} ${DOW[dowOf(x)]}요일`}
                      onClick={() => setDate(x)}
                    >
                      <small>{x === today ? '오늘' : DOW[dowOf(x)]}</small>
                      <b className="num">{+x.slice(8)}</b>
                      {n ? <i className={n < workers.length ? 'part' : ''} /> : null}
                    </button>
                  )
                })}
              </div>
            </header>

            <PwaBanner />
            {tab === 'today' && (
              <div className="prog">
                <div className="prog-top">
                  <span><b>{md(date)} ({DOW[dowOf(date)]})</b> 출결</span>
                  <span className="num">입력 <b>{entered}</b> / 입력 대상 {eligible.length}명</span>
                </div>
                <div className="bar"><i style={{ ['--p' as string]: eligible.length ? entered / eligible.length : 0 }} /></div>
              </div>
            )}
            {loadError && (
              <div className="notice bad" role="alert" style={{ margin: 14 }}>
                {loadError}
                <button className="btn sm" onClick={() => setTick((t) => t + 1)}>다시 시도</button>
              </div>
            )}
            {!loadError && loaded === key && workers.length === 0 && (
              <div className="notice" role="status" style={{ margin: 14 }}>
                <b>등록된 참여자가 없습니다.</b> 인건비 담당자에게 참여자 명단 등록을 요청해 주세요.
              </div>
            )}
            {notReady && (
              <div className="notice" style={{ margin: '10px 14px' }}>
                계약시간 또는 시급이 없는 참여자는 출결 입력이 제한됩니다. 인건비 담당자에게 계약정보 등록을 요청해 주세요.
              </div>
            )}

            <div className="scroll" id="view">
              <div key={viewKey} className="enter">
                {loading ? (
                  <p className="muted" role="status" style={{ textAlign: 'center', padding: 24 }}>참여자와 출결을 불러오는 중입니다…</p>
                ) : tab === 'today' ? (
                  <>
                    {closed && (
                      <div className="closed">
                        <Icon name="lock" />
                        <span><b>이 날짜는 제출 마감일이 지났습니다.</b> 이미 입력한 출결을 수정하려면 사유를 남겨야 합니다.</span>
                      </div>
                    )}
                    <div className="stagger">
                      {workers.map((w, i) => {
                        const v = val(w)
                        const k = v ? v[0] : ''
                        const e = err(w, date)
                        return (
                          <div key={w.id} className={`card ${v ? 'set' : ''}`} style={{ ['--i' as string]: i }}>
                            <div className="card-top">
                              <div className="av">{w.name[0]}</div>
                              <div><b>{w.name}</b><small>계약 {w.hours}시간</small></div>
                              <div className="rec">{v ? <>인정<b className="num">{recog(w, v)}시간</b></> : '미입력'}</div>
                            </div>
                            {e && <p className="notice warn">{e}</p>}
                            <div className="opts" role="group" aria-label={`${w.name} 출결`}>
                              {Object.keys(LAB).map((x) => (
                                <button
                                  key={x}
                                  className={`opt tap o${x} ${k === x && (bump === `${w.id}|${date}` || bump === `all|${date}`) ? 'bump' : ''}`}
                                  disabled={!!e}
                                  aria-pressed={k === x}
                                  onClick={() => pick(w, date, x)}
                                >
                                  {LAB[x]}
                                  {x === 'E' && k === 'E' ? <small>{v.slice(1)}시간</small> : null}
                                </button>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </>
                ) : tab === 'sign' ? (
                  <SignList
                    rows={signRows}
                    data={sign.data}
                    loading={sign.loading}
                    error={sign.error}
                    monthNumber={Number(month.slice(5))}
                    onSign={(row, doc) => setSheet({ type: 'sign', row, doc })}
                    onManage={() => setSheet({ type: 'manage' })}
                    onPrint={printDoc}
                    onRetry={() => setTick((t) => t + 1)}
                  />
                ) : (
                  <>
                    <div className="page-head">
                      <div>
                        <span className="tag">월 출석부</span>
                        <h2>{periodLabel} 출석 현황</h2>
                      </div>
                      <p>칸을 누르면 그 날짜 출결을 고칠 수 있습니다.</p>
                    </div>
                    <div className="card" style={{ padding: 0, overflow: 'auto' }}>{ledger()}</div>
                    {legend}
                  </>
                )}
              </div>
            </div>

            {tab === 'today' && eligible.length > 0 && (
              <div className="cta">
                {left ? (
                  <>
                    <button className="btn primary lg" disabled={busy || closed} aria-describedby="bulk-attendance-note" onClick={allPresent}>
                      <Icon name="users" />{md(date)} 미입력 {left}명 전원 출근
                    </button>
                    {closed ? (
                      <p className="wf-help" id="bulk-attendance-note">마감된 날짜는 참여자별로 입력해 주세요.</p>
                    ) : (
                      <p className="wf-help bulk-note" id="bulk-attendance-note">
                        이미 입력한 참여자는 바꾸지 않습니다. 휴가·결근은 먼저 한 명씩 입력하세요.
                        {workers.length - eligible.length ? ` 계약정보가 없는 ${workers.length - eligible.length}명은 제외됩니다.` : ''}
                      </p>
                    )}
                  </>
                ) : (
                  <div className="notice good" style={{ justifyContent: 'center', fontSize: 15, fontWeight: 700 }}>
                    <Icon name="check" cls="draw" />{md(date)} 출결 입력 완료
                  </div>
                )}
              </div>
            )}

            <nav className="tabs" aria-label="화면 전환">
              {([['today', 'check', '일별 출결'], ['month', 'sheet', '월 출석부'], ['sign', 'pen', '확인서 서명']] as const).map(([k, ic, t]) => (
                <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>
                  <Icon name={ic} />{t}
                </button>
              ))}
            </nav>

            {sheet && (
              <div
                className={`sheet-mask${sheetOut ? ' out' : ''}`}
                onClick={(e) => e.target === e.currentTarget && closeSheet()}
                onKeyDown={(e) => e.key === 'Escape' && closeSheet()}
              >
                <div className="sheet" role="dialog" aria-modal="true" ref={sheetRef}>
                  <div className="grab" />
                  {sheetBody()}
                </div>
              </div>
            )}
      </div>
      <div className="print" id="print" />
      <Toasts />
    </>
  )
}

