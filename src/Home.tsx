// 홈: 부서 담당자가 하루를 시작할 때 보는 요약. 숫자는 모두 이미 쓰는 Back API 응답으로만 계산한다.
// 오늘 입력 진행(참여자 + 일별 출결), 이번 달 요약(월별 출결 합계), 확인서 서명 현황(제출본 문서 상태), 화면 바로가기.
import { useEffect, useMemo, useState } from 'react'
import {
  ApiError,
  getDailyAttendance,
  getMonthlyAttendance,
  listParticipants,
  listSignatureDocuments,
  listSubmissions,
  type Attendance,
  type DocumentStatus,
  type MonthlyAttendance,
  type Participant,
  type Session,
  type SubmissionSummary,
} from './api'
import { clean, deptName } from './dept'
import { useDeptScope } from './departments'
import { DOW, ROLE_LABEL, attendanceError, defaultWorkday, dowOf, localDate, md } from './rules'
import { STATE_LABEL } from './Signatures'
import { PwaBanner } from './pwa'
import { CountUp, Icon, Toasts, currentTheme, toggleTheme, useRipple, useStyles } from './ui'
import commonCss from './uiux/common.css?inline'
import uiCss from './uiux/ui-components.css?inline'
import wfCss from './uiux/workflow-ui.css?inline'
import refineCss from './uiux/ux-refine.css?inline'
import attendanceCss from './uiux/attendance.css?inline'
import tasteCss from './uiux/taste.css?inline'
import homeCss from './uiux/home.css?inline'

const SUBMISSION_LABEL: Record<string, string> = { draft: '임시저장', submitted: '제출됨', approved: '승인됨', rejected: '반려됨' }
const errText = (e: unknown) => (e instanceof ApiError ? e.message : '요청을 처리하지 못했습니다. 다시 시도해 주세요.')
const sum = (list: MonthlyAttendance[], pick: (m: MonthlyAttendance) => number) => list.reduce((a, m) => a + (Number(pick(m)) || 0), 0)
const round1 = (n: number) => Math.round(n * 10) / 10

interface HomeData {
  key: string
  people: Participant[]
  daily: Attendance[]
  monthly: MonthlyAttendance[] | null
  submission: SubmissionSummary | null
  docs: DocumentStatus[] | null
  errors: { today?: string; month?: string; sign?: string }
}

export default function Home({ session, onLogout }: { session: Session; onLogout: () => void }) {
  useStyles([uiCss, commonCss, wfCss, refineCss, attendanceCss, tasteCss, homeCss])
  useRipple()
  const today = useMemo(() => localDate(new Date()), [])
  const month = today.slice(0, 7)
  const day = defaultWorkday(today)
  const [theme, setTheme] = useState(currentTheme)
  const [tick, setTick] = useState(0)
  const [data, setData] = useState<HomeData | null>(null)
  const { options, picked, setPick, scope, dept, project, ready } = useDeptScope(session)
  const key = `${scope.project_code ?? ''}|${scope.department_code ?? ''}|${tick}`

  useEffect(() => {
    if (!ready) return
    let alive = true
    ;(async () => {
      const [people, daily, monthly, subs] = await Promise.allSettled([
        listParticipants(scope, month),
        getDailyAttendance(scope, day),
        getMonthlyAttendance(scope, month),
        listSubmissions(scope, month),
      ])
      const submission = subs.status === 'fulfilled' ? (subs.value[0] ?? null) : null
      let docs: DocumentStatus[] | null = submission ? null : []
      let signError = subs.status === 'rejected' ? errText(subs.reason) : undefined
      if (submission) {
        try {
          docs = await listSignatureDocuments(submission.latest.id)
        } catch (e) {
          signError = errText(e)
        }
      }
      if (!alive) return
      setData({
        key,
        people: people.status === 'fulfilled' ? people.value : [],
        daily: daily.status === 'fulfilled' ? daily.value : [],
        monthly: monthly.status === 'fulfilled' ? monthly.value : null,
        submission,
        docs,
        errors: {
          today: people.status === 'rejected' ? errText(people.reason) : daily.status === 'rejected' ? errText(daily.reason) : undefined,
          month: monthly.status === 'rejected' ? errText(monthly.reason) : undefined,
          sign: signError,
        },
      })
    })()
    return () => {
      alive = false
    }
    // key가 scope·tick을 담는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])

  const cur = data?.key === key ? data : null
  const name = clean(session.user.name)
  const roleLabel = ROLE_LABEL[session.user.role] ?? session.user.role

  // 오늘(주말이면 지난 평일) 입력 대상: 출결 화면과 같은 규칙(참여기간·계약정보)
  const eligible = (cur?.people ?? []).filter(
    (p) => !attendanceError({ hours: p.contract_hours, rate: Number(p.unit_wage), start: p.start_date, end: p.end_date }, day, today, month),
  )
  const enteredIds = new Set((cur?.daily ?? []).map((a) => a.participation_id))
  const entered = eligible.filter((p) => enteredIds.has(p.participation_id)).length
  const missing = eligible.filter((p) => !enteredIds.has(p.participation_id)).map((p) => clean(p.name))
  const monthly = cur?.monthly ?? []
  const confirmations = (cur?.docs ?? []).filter((d) => d.doc_type === 'attendance_confirmation')
  const countOf = (s: DocumentStatus['status']) => confirmations.filter((d) => d.status === s).length
  const dayLabel = `${md(day)} (${DOW[dowOf(day)]})`

  return (
    <>
      <div className="app" id="app">
        <header className="hd">
          <div className="hd-top">
            <span className="hd-brand">
              <img src="/assets/jinju-logo.png" alt="진주시 로고" width={409} height={300} />
            </span>
            <div className="hd-title">
              <b>홈</b>
              <span>{name} · {roleLabel}</span>
            </div>
            <button className="hd-ico" aria-label="새로 불러오기" onClick={() => setTick((t) => t + 1)}><Icon name="refresh" /></button>
            <button className="hd-ico mobile-theme" aria-label="밝은/어두운 화면 전환" onClick={() => setTheme(toggleTheme())}>
              <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
            </button>
          </div>
          <div className="hd-row" style={{ marginTop: 10 }}>
            <a className="hd-ico" href="#/today" aria-label="일별 출결로 이동"><Icon name="check" /></a>
            <select aria-label="부서 선택" value={picked?.key ?? ''} onChange={(e) => setPick(e.target.value)}>
              {options.length ? options.map((x) => <option key={x.key} value={x.key}>{x.label}</option>) : <option value="">{ready ? deptName(null) : '부서 불러오는 중…'}</option>}
            </select>
          </div>
        </header>
        <PwaBanner />

        <div className="scroll" id="view">
          {!cur ? (
            <p className="muted" role="status" style={{ textAlign: 'center', padding: 24 }}>오늘 현황을 불러오는 중입니다…</p>
          ) : (
            <div className="enter">
              <section className="home-sec" aria-labelledby="h-today">
                <h2 id="h-today">
                  {day === today ? '오늘' : '최근 근무일'} 출결 입력 <small>{dayLabel}</small>
                </h2>
                <div className="home-card">
                  {cur.errors.today ? (
                    <div className="notice bad" role="alert">
                      {cur.errors.today}
                      <button className="btn sm" onClick={() => setTick((t) => t + 1)}>다시 시도</button>
                    </div>
                  ) : eligible.length === 0 ? (
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                      {cur.people.length ? '이 날짜에 입력할 대상이 없습니다(참여기간·계약정보 확인).' : '등록된 참여자가 없습니다. 인건비 담당자에게 참여자 명단 등록을 요청해 주세요.'}
                    </p>
                  ) : (
                    <>
                      <div className="home-big">
                        <span className="muted" style={{ fontSize: 13 }}>입력 / 입력 대상</span>
                        <b className="num"><CountUp id="home-entered" value={entered} /><small>/ {eligible.length}명</small></b>
                      </div>
                      <div className="bar" aria-hidden="true"><i style={{ ['--p' as string]: entered / eligible.length }} /></div>
                      {missing.length ? (
                        <>
                          <p style={{ margin: '8px 0 0', fontSize: 13 }}>미입력 {missing.length}명</p>
                          <ul className="home-missing" aria-label="미입력 참여자">
                            {missing.slice(0, 8).map((n, i) => <li key={i}>{n}</li>)}
                            {missing.length > 8 && <li>외 {missing.length - 8}명</li>}
                          </ul>
                          <a className="btn primary lg" href="#/today"><Icon name="users" />미입력 {missing.length}명 입력하러 가기</a>
                        </>
                      ) : (
                        <div className="notice good" style={{ marginTop: 10 }}><Icon name="check" />{dayLabel} 출결 입력을 마쳤습니다.</div>
                      )}
                    </>
                  )}
                </div>
              </section>

              <section className="home-sec" aria-labelledby="h-month">
                <h2 id="h-month">
                  {Number(month.slice(5))}월 출결 요약 <small>{picked?.label ?? deptName(dept, project)}</small>
                </h2>
                {cur.errors.month ? (
                  <div className="notice bad" role="alert">{cur.errors.month}</div>
                ) : (
                  <div className="home-stats">
                    <div className="home-stat"><span>출결 기록 참여자</span><b className="num">{monthly.length}<small>명</small></b></div>
                    <div className="home-stat"><span>근무일 합계</span><b className="num">{sum(monthly, (m) => m.work_days)}<small>일</small></b></div>
                    <div className="home-stat"><span>인정시간 합계</span><b className="num">{round1(sum(monthly, (m) => Number(m.recognized_hours)))}<small>시간</small></b></div>
                    <div className="home-stat"><span>조퇴시간 합계</span><b className="num">{round1(sum(monthly, (m) => Number(m.early_leave_hours)))}<small>시간</small></b></div>
                    <div className="home-stat"><span>연차</span><b className="num">{sum(monthly, (m) => m.annual_leave_days)}<small>일</small></b></div>
                    <div className="home-stat"><span>결근</span><b className="num">{sum(monthly, (m) => m.absent_days)}<small>일</small></b></div>
                  </div>
                )}
                <p className="home-note">월 출석부 기준(입력한 출결만 합산). 금액은 확인서 서명 화면에서 확인합니다.</p>
              </section>

              <section className="home-sec" aria-labelledby="h-sign">
                <h2 id="h-sign">
                  {Number(month.slice(5))}월 확인서 서명 {cur.submission && <small>제출본 {cur.submission.latest.version}차 · {SUBMISSION_LABEL[cur.submission.latest.status] ?? cur.submission.latest.status}</small>}
                </h2>
                <div className="home-card">
                  {cur.errors.sign ? (
                    <div className="notice bad" role="alert">{cur.errors.sign}</div>
                  ) : !cur.submission ? (
                    <p className="muted" style={{ margin: 0, fontSize: 14 }}>
                      이 달 부서 제출본이 아직 없습니다. e-portal에서 이 달 자료를 제출하면 서명 대상이 나타납니다.
                    </p>
                  ) : (
                    <>
                      <div className="home-big">
                        <span className="muted" style={{ fontSize: 13 }}>서명 완료</span>
                        <b className="num">{countOf('signed')}<small>/ {confirmations.length}명</small></b>
                      </div>
                      <div className="home-chips">
                        {(['unsigned', 'resign_required', 'unmatched'] as const).map((s) => (
                          <span key={s} className={`badge ${STATE_LABEL[s].cls}`}>{STATE_LABEL[s].text} {countOf(s)}</span>
                        ))}
                      </div>
                      {countOf('signed') < confirmations.length && (
                        <a className="btn lg" href="#/sign"><Icon name="pen" />확인서 서명하러 가기</a>
                      )}
                    </>
                  )}
                </div>
              </section>

              <section className="home-sec" aria-labelledby="h-links">
                <h2 id="h-links">바로가기</h2>
                <nav className="home-links" aria-labelledby="h-links">
                  <a className="home-link" href="#/today"><Icon name="check" />일별 출결</a>
                  <a className="home-link" href="#/month"><Icon name="sheet" />월 출석부</a>
                  <a className="home-link" href="#/sign"><Icon name="pen" />확인서 서명</a>
                </nav>
              </section>

              <section className="home-sec" aria-label="계정">
                <div className="home-card home-account">
                  <span style={{ fontSize: 14 }}><b>{name}</b> · {roleLabel}</span>
                  <button className="btn" onClick={onLogout} aria-haspopup="dialog"><Icon name="out" />로그아웃</button>
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
      <Toasts />
    </>
  )
}
