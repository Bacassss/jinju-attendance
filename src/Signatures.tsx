// UI-UX attendance.html 의 '확인서 서명' 탭, 서명 시트, 서명본·스캔본 관리를 Back 서명 API(FN-13)에 연결한 조각.
// Back은 제출본(version)의 행(row)별 문서와 확인 코드를 기준으로 서명본(전자서명 이미지·스캔)을 받는다.
// 서명 대상은 제출본의 행이다(GET /signatures/versions/{id}/documents). 출결 화면의 참여자 목록과 이름으로 맞추지 않는다.
// 서명할 내용(근무일수·금액 등)은 제출본 행 값(GET /submissions/{id}/versions/{n})을 보여 준다. 서버가 해시하는 값이 이것이다.
import { useEffect, useRef, useState } from 'react'
import {
  ApiError,
  downloadDocumentPdf,
  downloadSignedFile,
  getSubmissionVersion,
  listSignatureDocuments,
  listSubmissions,
  uploadSignedScan,
  type AttendanceScope,
  type DocumentStatus,
  type Role,
  type SubmittedRow,
  type ValidationIssue,
} from './api'
import { clean } from './dept'
import { Icon, toast } from './ui'

/** 출결 화면이 계산한 참여자별 월 합계(인쇄용, 제출본 행을 못 읽을 때의 예비 값) */
export interface SignRow {
  id: string
  name: string
  hours: number
  days: number
  recog: number
  weekly: number
  early: number
  leave: number
  amount: number
}

/** 서명 대상 한 명(제출본의 한 행) */
export interface SignItem {
  doc: DocumentStatus
  name: string
  /** 제출본 행 값. 못 읽으면 출결 계산값(같은 이름) → 없으면 null */
  values: { days: number | null; weekly: number | null; early: number | null; leave: number | null; amount: number | null; hours: number | null }
  fromSubmission: boolean
  issues: ValidationIssue[]
}

export interface SignData {
  versionId: string | null
  status: string | null
  items: SignItem[]
  /** 출결 참여자 id → 확인서 상태(인쇄 서명란 표시용, 이름으로 맞춤) */
  docs: Map<string, DocumentStatus>
  /** 출결 화면에는 있는데 제출본에 없는 참여자 이름 */
  missing: string[]
  openIssues: number
}

const won = (n: number) => Number(n || 0).toLocaleString('ko-KR')
const num = (v: string | null | undefined) => (v == null || v === '' || Number.isNaN(Number(v)) ? null : Number(v))
const errText = (e: unknown) => (e instanceof ApiError ? e.message : '요청을 처리하지 못했습니다. 다시 시도해 주세요.')

export const STATE_LABEL: Record<DocumentStatus['status'], { text: string; cls: string }> = {
  signed: { text: '서명 완료', cls: 'success' },
  resign_required: { text: '재서명 필요', cls: 'danger' },
  unsigned: { text: '서명 대기', cls: 'warning' },
  unmatched: { text: '명단 확인 필요', cls: 'warning' },
}

/** 서버가 서명을 막는 경우(행이 참여자 기준 명단과 연결되지 않음)에 할 일 */
export const UNMATCHED_HELP =
  '제출본의 이 행이 참여자 기준 명단과 연결되지 않아 서버가 서명을 받지 않습니다. 부서 공통 제출 플랫폼(e-portal)에서 이 행의 성명·주민등록번호를 참여자 명단과 같게 고쳐 다시 제출하세요. 명단에 없는 사람이면 인건비 담당자에게 참여자 등록을 요청하세요.'

/** 서명본을 올릴 수 있는 역할(Back uploader). 시스템 관리자는 서버 시연 설정(ADMIN_ALL_ROLES)이 켜졌을 때만 통과한다 */
export const canUpload = (role: Role) => role === 'department_staff' || role === 'payroll_officer' || role === 'system_admin'

function uploadError(e: unknown, role: Role): string {
  if (e instanceof ApiError && e.status === 403 && role === 'system_admin')
    return '서버의 시연 설정(ADMIN_ALL_ROLES)이 꺼져 있어 시스템 관리자는 서명본을 올릴 수 없습니다. 부서 담당자 계정으로 저장하세요.'
  if (e instanceof ApiError && e.status === 409) return `${e.message}. [새로 불러오기]로 최신 문서를 받은 뒤 다시 서명하세요.`
  if (e instanceof ApiError && e.status === 422 && /기준 명단/.test(e.message)) return UNMATCHED_HELP
  return errText(e)
}

function build(
  docs: DocumentStatus[],
  rows: SubmittedRow[] | null,
  issues: ValidationIssue[],
  workers: SignRow[],
): Pick<SignData, 'items' | 'docs' | 'missing'> {
  const confirmations = docs.filter((d) => d.doc_type === 'attendance_confirmation')
  const byName = new Map<string, SignRow[]>()
  for (const w of workers) byName.set(w.name, [...(byName.get(w.name) ?? []), w])
  const docsByWorker = new Map<string, DocumentStatus>()
  const items = confirmations.map((doc) => {
    const row = rows?.find((r) => r.id === doc.row_id)
    const worker = byName.get(doc.name ?? '')?.shift()
    if (worker) docsByWorker.set(worker.id, doc)
    const values = row
      ? { days: num(row.full_days), weekly: num(row.paid_holidays), early: num(row.early_leave_hours), leave: num(row.paid_leave_days), amount: num(row.claim_total), hours: num(row.contract_hours) }
      : worker
        ? { days: worker.days, weekly: worker.weekly, early: worker.early, leave: worker.leave, amount: worker.amount, hours: worker.hours }
        : { days: null, weekly: null, early: null, leave: null, amount: null, hours: null }
    return {
      doc,
      name: clean(doc.name ?? row?.name ?? '이름 없음'),
      values,
      fromSubmission: !!row,
      issues: issues.filter((i) => i.row_id === doc.row_id && !i.is_resolved),
    }
  })
  const listed = new Set(confirmations.map((d) => d.name ?? ''))
  const missing = workers.filter((w) => !listed.has(w.name)).map((w) => w.name)
  return { items, docs: docsByWorker, missing }
}

export function useSignData(scope: AttendanceScope, month: string, enabled: boolean, rows: SignRow[], tick: number) {
  const [state, setState] = useState<{ key: string; error: string | null } | null>(null)
  const key = `${scope.department_code ?? ''}|${scope.project_code ?? ''}|${month}|${tick}`
  const [raw, setRaw] = useState<{
    key: string
    versionId: string | null
    status: string | null
    docs: DocumentStatus[]
    rows: SubmittedRow[] | null
    issues: ValidationIssue[]
    openIssues: number
  } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    ;(async () => {
      try {
        const subs = await listSubmissions(scope, month)
        const sub = subs[0]
        const latest = sub?.latest
        const [docs, detail] = latest
          ? await Promise.all([listSignatureDocuments(latest.id), getSubmissionVersion(sub.id, latest.version).catch(() => null)])
          : [[], null]
        if (alive) {
          setRaw({
            key,
            versionId: latest?.id ?? null,
            status: latest?.status ?? null,
            docs,
            rows: detail?.rows ?? null,
            issues: detail?.issues ?? [],
            openIssues: sub?.open_issues ?? 0,
          })
          setState(null)
        }
      } catch (e) {
        if (alive) setState({ key, error: errText(e) })
      }
    })()
    return () => {
      alive = false
    }
    // scope는 key가 대신한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])

  const cur = raw?.key === key ? raw : null
  let data: SignData | null = null
  if (cur) data = { versionId: cur.versionId, status: cur.status, openIssues: cur.openIssues, ...build(cur.docs, cur.rows, cur.issues, rows) }
  return { data, error: state?.key === key ? state.error : null, loading: enabled && !cur && state?.key !== key }
}

function Badge({ doc }: { doc: DocumentStatus | undefined }) {
  const s = doc ? STATE_LABEL[doc.status] : { text: '제출본 없음', cls: 'warning' }
  return <span className={`badge ${s.cls}`}>{s.text}</span>
}

const fmt = (v: number | null, unit: string) => (v == null ? '—' : `${v}${unit}`)

export function SignList({
  data,
  loading,
  error,
  monthNumber,
  onOpen,
  onManage,
  onPrint,
  onRetry,
}: {
  data: SignData | null
  loading: boolean
  error: string | null
  monthNumber: number
  onOpen: (item: SignItem) => void
  onManage: () => void
  onPrint: () => void
  onRetry: () => void
}) {
  if (error)
    return (
      <div className="notice bad" role="alert">
        {error}
        <button className="btn sm" onClick={onRetry}>다시 시도</button>
      </div>
    )
  if (loading || !data) return <p className="muted" role="status" style={{ textAlign: 'center', padding: 24 }}>확인서 대상을 불러오는 중입니다…</p>
  const done = data.items.filter((x) => x.doc.status === 'signed').length
  const blocked = data.items.filter((x) => x.doc.status === 'unmatched').length
  return (
    <>
      <div className="page-head">
        <div>
          <span className="tag">확인서 서명</span>
          <h2>월말 출석 확인서</h2>
        </div>
        <button className="btn" onClick={onManage} disabled={!data.items.length}>서명본·스캔본 관리</button>
      </div>
      <p className="wf-help">기관 제출용 청구서는 인건비 담당자가 제출 양식에서 생성합니다.</p>
      {!data.versionId ? (
        <div className="notice" style={{ margin: '10px 0' }}>
          이 업무월의 부서 제출본이 아직 없습니다. 서명은 부서가 제출한 자료(제출본)를 기준으로 받으므로, 부서 공통 제출 플랫폼(e-portal)에서 이 달 자료를 임시저장·제출하면 확인서 서명 대상이 나타납니다.
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 13, margin: '2px 2px 10px' }}>
          서명 {done}/{data.items.length}명 완료. 금액이 바뀌면 재서명이 필요합니다.
        </p>
      )}
      {blocked > 0 && (
        <div className="notice warn" role="status" style={{ margin: '0 0 10px' }}>
          <span><b>{blocked}명은 서명할 수 없습니다.</b> 이름을 누르면 막힌 이유와 해결할 곳을 볼 수 있습니다.</span>
        </div>
      )}
      {data.versionId && data.missing.length > 0 && (
        <div className="notice" style={{ margin: '0 0 10px' }}>
          <span>제출본에 없는 참여자 {data.missing.length}명({data.missing.join(', ')})은 서명 대상이 아닙니다. 이 달 출결을 반영하려면 e-portal에서 다시 제출하세요.</span>
        </div>
      )}
      <div className="stagger">
        {data.items.map((x, i) => (
          <button key={x.doc.row_id} className="sign-row tap" style={{ ['--i' as string]: i }} onClick={() => onOpen(x)} aria-label={`${x.name} ${STATE_LABEL[x.doc.status].text}`}>
            <div className="av">{x.name[0]}</div>
            <div>
              <b style={{ fontSize: 16 }}>{x.name}</b>
              <br />
              <span className="muted num" style={{ fontSize: 13 }}>
                {[x.values.days != null && `근무 ${x.values.days}일`, x.values.amount != null && `${won(x.values.amount)}원`].filter(Boolean).join(' · ') || '제출본 금액 없음'}
              </span>
              <br />
              <Badge doc={x.doc} />
            </div>
            <Icon name={x.doc.status === 'signed' ? 'check' : x.doc.status === 'unmatched' ? 'alert' : 'arrow'} />
          </button>
        ))}
      </div>
      <button className="btn lg" style={{ width: '100%' }} onClick={onPrint}>
        <Icon name="print" />확인서 인쇄 · PDF 저장
      </button>
      <span className="sr">{monthNumber}월</span>
    </>
  )
}

function openBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.target = '_blank'
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/** 근로자 본인 서명 시트(원본의 canvas 서명). 서명 이미지에 확인서 요약과 확인 코드를 합쳐 서명본으로 올린다. */
export function SignSheet({
  item,
  versionId,
  monthNumber,
  role,
  onClose,
  onSaved,
  onRefresh,
}: {
  item: SignItem
  versionId: string
  monthNumber: number
  role: Role
  onClose: () => void
  onSaved: () => void
  onRefresh: () => void
}) {
  const { doc, name, values: v } = item
  const cv = useRef<HTMLCanvasElement>(null)
  const drawn = useRef(false)
  const [warn, setWarn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // 서명 완료·명단 미연결은 서명 칸 없이 상태와 할 일만 보인다
  const signable = doc.status === 'unsigned' || doc.status === 'resign_required'
  const allowed = canUpload(role)
  useEffect(() => {
    const c = cv.current
    if (!c) return
    const r = c.getBoundingClientRect()
    const dpr = devicePixelRatio || 1
    c.width = r.width * dpr
    c.height = r.height * dpr
    const x = c.getContext('2d')!
    x.scale(dpr, dpr)
    x.lineWidth = 2.6
    x.lineCap = x.lineJoin = 'round'
    x.strokeStyle = '#14253e'
    let on = false
    const pt = (e: PointerEvent) => {
      const b = c.getBoundingClientRect()
      return [e.clientX - b.left, e.clientY - b.top] as const
    }
    const down = (e: PointerEvent) => {
      on = true
      c.setPointerCapture(e.pointerId)
      x.beginPath()
      x.moveTo(...pt(e))
    }
    const move = (e: PointerEvent) => {
      if (!on) return
      x.lineTo(...pt(e))
      x.stroke()
      drawn.current = true
    }
    const up = () => (on = false)
    c.addEventListener('pointerdown', down)
    c.addEventListener('pointermove', move)
    c.addEventListener('pointerup', up)
    c.addEventListener('pointercancel', up)
    return () => {
      c.removeEventListener('pointerdown', down)
      c.removeEventListener('pointermove', move)
      c.removeEventListener('pointerup', up)
      c.removeEventListener('pointercancel', up)
    }
  }, [signable])

  const ready = signable && !!doc.content_code

  async function save() {
    const c = cv.current
    if (!c || busy) return
    if (!drawn.current) {
      setWarn(true)
      return
    }
    if (!ready) {
      setError(UNMATCHED_HELP)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const out = document.createElement('canvas')
      out.width = 720
      out.height = 520
      const g = out.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, 720, 520)
      g.fillStyle = '#14253e'
      g.font = '700 28px sans-serif'
      g.fillText(`${monthNumber}월 출석 확인서`, 32, 54)
      g.font = '20px sans-serif'
      g.fillText(`${name} · 근무 ${fmt(v.days, '일')} · 주휴 ${fmt(v.weekly, '회')} · 조퇴 ${fmt(v.early, '시간')} · 연차 ${fmt(v.leave, '일')}`, 32, 98)
      g.fillText(`청구 금액 ${v.amount == null ? '—' : `${won(v.amount)}원`}`, 32, 132)
      g.strokeStyle = '#b9c8dc'
      g.setLineDash([6, 6])
      g.strokeRect(32, 160, 656, 270)
      g.setLineDash([])
      g.drawImage(c, 40, 168, 640, 254)
      g.fillStyle = '#5d6b7e'
      g.font = '15px sans-serif'
      g.fillText(`확인 코드 ${doc.content_code}`, 32, 470)
      g.fillText(`본인 서명 · ${new Date().toLocaleString('ko-KR')}`, 32, 496)
      const blob: Blob = await new Promise((res, rej) => out.toBlob((b) => (b ? res(b) : rej(new Error('서명 이미지를 만들지 못했습니다.'))), 'image/png'))
      await uploadSignedScan(versionId, doc.row_id, 'attendance_confirmation', doc.content_code!, blob, 'signature.png')
      toast(`${name} 서명을 저장했습니다.`, 'good')
      onSaved()
    } catch (e) {
      setError(uploadError(e, role))
      setBusy(false)
    }
  }

  async function viewPdf() {
    try {
      openBlob(await downloadDocumentPdf(versionId, doc.row_id, 'attendance_confirmation'), `${name}-출석확인서.pdf`)
    } catch (e) {
      setError(errText(e))
    }
  }

  const pdfButton = (
    <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={viewPdf}>
      <Icon name="file" />확인서 PDF 받기
    </button>
  )
  return (
    <>
      <h2>{monthNumber}월 출석 확인서</h2>
      <p className="muted" style={{ fontSize: 13 }}>
        {name}
        {v.hours != null ? ` · 계약 ${v.hours}시간` : ''} · <Badge doc={doc} />
      </p>
      {doc.status === 'resign_required' && (
        <div className="closed" style={{ margin: '12px 0 0' }}>
          <Icon name="alert" />출결·금액이 바뀌어 이전 서명본은 무효 처리되었습니다. 다시 서명해 주세요.
        </div>
      )}
      {doc.status !== 'unmatched' && (
        <div className="sum">
          <div>근무일수<b className="num">{fmt(v.days, '일')}</b></div>
          <div>주휴<b className="num">{fmt(v.weekly, '회')}</b></div>
          <div>조퇴<b className="num">{fmt(v.early, '시간')}</b></div>
          <div>연차<b className="num">{fmt(v.leave, '일')}</b></div>
          <div>청구 금액<b className="num">{v.amount == null ? '—' : won(v.amount)}</b></div>
          <div>문서 버전<b className="num">{doc.doc_version ?? '—'}</b></div>
        </div>
      )}
      {!item.fromSubmission && doc.status !== 'unmatched' && (
        <p className="wf-help">제출본 내용을 읽지 못해 출결 화면 계산값을 보여 줍니다. 서명할 정확한 내용은 확인서 PDF로 확인하세요.</p>
      )}
      {doc.status === 'signed' ? (
        <>
          <div className="notice good" role="status" style={{ marginTop: 12 }}>
            <Icon name="check" />
            <span>이 문서는 서명본이 이미 등록되어 있어 다시 서명할 필요가 없습니다. 출결·금액이 바뀌어 다시 제출되면 재서명 대상으로 바뀝니다.</span>
          </div>
          {pdfButton}
          <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
            <button className="btn lg" onClick={onClose}>닫기</button>
          </div>
        </>
      ) : doc.status === 'unmatched' ? (
        <>
          <div className="notice warn" role="alert" style={{ marginTop: 12, display: 'block' }}>
            <b>서명할 수 없습니다: 참여자 명단과 연결되지 않은 행</b>
            <p style={{ margin: '4px 0 0' }}>{UNMATCHED_HELP}</p>
            {item.issues.length > 0 && (
              <>
                <p style={{ margin: '8px 0 0' }}>이 행의 미해결 검증 오류 {item.issues.length}건:</p>
                <ul className="sign-issues">
                  {item.issues.map((i, k) => (
                    <li key={k}>{clean(i.title)}{i.field_label ? ` (${clean(i.field_label)})` : ''}{i.message ? `: ${clean(i.message)}` : ''}</li>
                  ))}
                </ul>
              </>
            )}
          </div>
          <div className="acts" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn lg" onClick={onClose}>닫기</button>
            <button className="btn lg" onClick={onRefresh}><Icon name="refresh" />새로 불러오기</button>
          </div>
        </>
      ) : (
        <>
          {!allowed && (
            <div className="notice warn" role="status" style={{ marginTop: 12 }}>
              서명본은 부서 담당자·인건비 담당자 계정만 올릴 수 있습니다. 확인서 PDF로 내용만 확인할 수 있습니다.
            </div>
          )}
          <label className="label" htmlFor="sig-canvas">근로자 본인 서명 (담당자 휴대폰 화면에 직접)</label>
          <canvas className="sig" id="sig-canvas" ref={cv} aria-label="서명 입력 영역" />
          <div className={`field-err${warn ? ' on' : ''}`} role="alert">서명을 입력해 주세요.</div>
          {error && (
            <div className="notice bad" role="alert" style={{ marginTop: 8 }}>
              <span>{error}</span>
              {/409|새로 불러오기/.test(error) && <button className="btn sm" onClick={onRefresh}>새로 불러오기</button>}
            </div>
          )}
          <div className="acts" style={{ gridTemplateColumns: '1fr 1fr 2fr' }}>
            <button className="btn lg" onClick={onClose}>닫기</button>
            <button
              className="btn lg"
              onClick={() => {
                const c = cv.current
                c?.getContext('2d')?.clearRect(0, 0, c.width, c.height)
                drawn.current = false
              }}
            >
              지우기
            </button>
            <button className="btn primary lg" onClick={save} disabled={busy || !allowed}>
              <Icon name="pen" />{busy ? '저장 중…' : '서명 저장'}
            </button>
          </div>
          {pdfButton}
        </>
      )}
    </>
  )
}

/** 서명본·스캔본 관리: 스캔본 등록, 서명본 원본 내려받기(사유 기록), 부서 청구서는 제출 담당자 범위라 제외 */
export function ManageSheet({
  data,
  role,
  onClose,
  onSaved,
}: {
  data: SignData
  role: Role
  onClose: () => void
  onSaved: () => void
}) {
  const [person, setPerson] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reason, setReason] = useState<{ id: string; name: string; value: string } | null>(null)

  async function upload(e: React.FormEvent) {
    e.preventDefault()
    if (busy) return
    const item = data.items.find((x) => x.doc.row_id === person)
    if (!item || !file || !confirmed) return setError('참여자·파일을 선택하고 문서 일치 여부를 확인해 주세요.')
    if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 10 * 1024 * 1024 || !file.size) return setError('10MB 이하의 PDF·PNG·JPG 파일을 선택해 주세요.')
    if (!item.doc.content_code || item.doc.status === 'unmatched') return setError(`${item.name}: ${UNMATCHED_HELP}`)
    if (item.doc.status === 'signed') return setError(`${item.name}님의 확인서는 서명본이 이미 등록되어 있습니다.`)
    setBusy(true)
    setError('')
    try {
      await uploadSignedScan(data.versionId!, item.doc.row_id, 'attendance_confirmation', item.doc.content_code, file, file.name)
      toast('서명한 스캔본을 버전으로 보관했습니다.', 'good')
      onSaved()
    } catch (err) {
      setError(uploadError(err, role))
      setBusy(false)
    }
  }

  async function download() {
    if (!reason || reason.value.trim().length < 5) return setError('내려받는 사유를 5자 이상 적어 주세요.')
    try {
      openBlob(await downloadSignedFile(reason.id, reason.value.trim()), `${reason.name}-서명본`)
      setReason(null)
      setError('')
    } catch (err) {
      setError(errText(err))
    }
  }

  const signed = data.items.filter((x) => x.doc.signed_document_id)
  return (
    <div className="wf-stack">
      <h2>서명본·스캔본 관리</h2>
      <p className="wf-help">전자서명과 출력 후 서명한 스캔본을 함께 보관합니다. 출결·금액이 바뀐 이전 버전은 재서명 대상으로 표시됩니다.</p>
      <form className="wf-stack" onSubmit={upload}>
        <h3>서명한 스캔본 등록</h3>
        <label className="wf-field">
          참여자
          <select className="select" value={person} onChange={(e) => setPerson(e.target.value)} required>
            <option value="">참여자 선택</option>
            {data.items.map(({ name, doc }) => (
              <option key={doc.row_id} value={doc.row_id} disabled={doc.status === 'signed' || doc.status === 'unmatched'}>
                {name} · {STATE_LABEL[doc.status].text}
              </option>
            ))}
          </select>
        </label>
        <label className="wf-field">
          PDF·이미지 파일 (10MB 이하)
          <input className="input" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} required />
        </label>
        <label className="wf-check">
          <input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          현재 출석·청구 금액과 서명한 문서가 일치함을 확인했습니다.
        </label>
        <button className="btn primary" disabled={busy}>스캔본 보관</button>
      </form>
      <h3>보관한 서명본</h3>
      {signed.length === 0 ? (
        <p className="wf-help">보관한 서명본이 없습니다.</p>
      ) : (
        <div className="wf-scroll">
          <table className="wf-table">
            <thead>
              <tr><th>참여자</th><th>상태</th><th></th></tr>
            </thead>
            <tbody>
              {signed.map(({ name, doc }) => (
                <tr key={doc.row_id}>
                  <td>{name}{doc.doc_version ? ` · v${doc.doc_version}` : ''}</td>
                  <td><Badge doc={doc} /></td>
                  <td><button className="btn sm" onClick={() => setReason({ id: doc.signed_document_id!, name, value: '' })}>원본 받기</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reason && (
        <div className="wf-stack">
          <label className="label" htmlFor="dl-reason">{reason.name} 서명본을 내려받는 사유 (필수, 열람 기록에 남습니다)</label>
          <textarea id="dl-reason" className="input" maxLength={500} value={reason.value} onChange={(e) => setReason({ ...reason, value: e.target.value })} />
          <div className="acts" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <button className="btn" onClick={() => setReason(null)}>취소</button>
            <button className="btn primary" onClick={download}>내려받기</button>
          </div>
        </div>
      )}
      {error && <p className="wf-error" role="alert">{error}</p>}
      <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
        <button className="btn lg" onClick={onClose}>닫기</button>
      </div>
    </div>
  )
}
