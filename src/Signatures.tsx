// UI-UX attendance.html 의 '확인서 서명' 탭, 서명 시트, 서명본·스캔본 관리를 Back 서명 API(FN-13)에 연결한 조각.
// Back은 제출본(version)의 행(row)별 문서와 확인 코드를 기준으로 서명본(전자서명 이미지·스캔)을 받는다.
import { useEffect, useRef, useState } from 'react'
import {
  ApiError,
  downloadDocumentPdf,
  downloadSignedFile,
  listSignatureDocuments,
  listSubmissions,
  uploadSignedScan,
  type AttendanceScope,
  type DocumentStatus,
} from './api'
import { Icon, toast } from './ui'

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

export interface SignData {
  versionId: string | null
  status: string | null
  docs: Map<string, DocumentStatus> // worker id -> 출석 확인서 문서
  all: { row: SignRow; doc: DocumentStatus }[]
}

const won = (n: number) => Number(n || 0).toLocaleString('ko-KR')
const errText = (e: unknown) => (e instanceof ApiError ? e.message : '요청을 처리하지 못했습니다. 다시 시도해 주세요.')

export const STATE_LABEL: Record<DocumentStatus['status'], { text: string; cls: string }> = {
  signed: { text: '서명 완료', cls: 'success' },
  resign_required: { text: '재서명 필요', cls: 'danger' },
  unsigned: { text: '서명 대기', cls: 'warning' },
  unmatched: { text: '확인 필요', cls: 'warning' },
}

/** 제출본의 행과 참여자를 이름으로 잇는다. 같은 이름은 나온 순서대로 짝짓는다(Back 응답에 참여자 식별자가 없다). */
function pair(rows: SignRow[], docs: DocumentStatus[]): SignData['all'] & { map: Map<string, DocumentStatus> } {
  const queue = new Map<string, DocumentStatus[]>()
  for (const d of docs.filter((x) => x.doc_type === 'attendance_confirmation')) {
    const key = d.name ?? ''
    queue.set(key, [...(queue.get(key) ?? []), d])
  }
  const map = new Map<string, DocumentStatus>()
  const all: SignData['all'] = []
  for (const row of rows) {
    const doc = queue.get(row.name)?.shift()
    if (doc) {
      map.set(row.id, doc)
      all.push({ row, doc })
    }
  }
  return Object.assign(all, { map })
}

export function useSignData(scope: AttendanceScope, month: string, enabled: boolean, rows: SignRow[], tick: number) {
  const [state, setState] = useState<{ key: string; data: SignData | null; error: string | null } | null>(null)
  const key = `${scope.department_code ?? ''}|${scope.project_code ?? ''}|${month}|${tick}`
  const [docsRaw, setDocsRaw] = useState<{ key: string; versionId: string | null; status: string | null; docs: DocumentStatus[] } | null>(null)

  useEffect(() => {
    if (!enabled) return
    let alive = true
    ;(async () => {
      try {
        const subs = await listSubmissions(scope, month)
        const latest = subs[0]?.latest
        const docs = latest ? await listSignatureDocuments(latest.id) : []
        if (alive) {
          setDocsRaw({ key, versionId: latest?.id ?? null, status: latest?.status ?? null, docs })
          setState(null)
        }
      } catch (e) {
        if (alive) setState({ key, data: null, error: errText(e) })
      }
    })()
    return () => {
      alive = false
    }
    // scope는 key가 대신한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled])

  const raw = docsRaw?.key === key ? docsRaw : null
  let data: SignData | null = null
  if (raw) {
    const paired = pair(rows, raw.docs)
    data = { versionId: raw.versionId, status: raw.status, docs: paired.map, all: [...paired] }
  }
  return { data, error: state?.key === key ? state.error : null, loading: enabled && !raw && state?.key !== key }
}

function Badge({ doc }: { doc: DocumentStatus | undefined }) {
  const s = doc ? STATE_LABEL[doc.status] : { text: '제출본 없음', cls: 'warning' }
  return <span className={`badge ${s.cls}`}>{s.text}</span>
}

export function SignList({
  rows,
  data,
  loading,
  error,
  monthNumber,
  onSign,
  onManage,
  onPrint,
  onRetry,
}: {
  rows: SignRow[]
  data: SignData | null
  loading: boolean
  error: string | null
  monthNumber: number
  onSign: (row: SignRow, doc: DocumentStatus) => void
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
  const done = rows.filter((r) => data.docs.get(r.id)?.status === 'signed').length
  return (
    <>
      <div className="page-head">
        <div>
          <span className="tag">확인서 서명</span>
          <h2>월말 출석 확인서</h2>
        </div>
        <button className="btn" onClick={onManage} disabled={!data.all.length}>서명본·스캔본 관리</button>
      </div>
      <p className="wf-help">기관 제출용 청구서는 인건비 담당자가 제출 양식에서 생성합니다.</p>
      {!data.versionId ? (
        <div className="notice" style={{ margin: '10px 0' }}>
          이 업무월의 부서 자료 제출이 아직 시작되지 않았습니다. 부서 제출본이 만들어지면 확인서 서명 대상이 나타납니다.
        </div>
      ) : (
        <p className="muted" style={{ fontSize: 13, margin: '2px 2px 10px' }}>
          서명 {done}/{rows.length}명 완료. 금액이 바뀌면 재서명이 필요합니다.
        </p>
      )}
      <div className="stagger">
        {rows.map((r, i) => {
          const doc = data.docs.get(r.id)
          return (
            <button key={r.id} className="sign-row tap" style={{ ['--i' as string]: i }} onClick={() => doc && onSign(r, doc)} disabled={!doc}>
              <div className="av">{r.name[0]}</div>
              <div>
                <b style={{ fontSize: 16 }}>{r.name}</b>
                <br />
                <span className="muted num" style={{ fontSize: 13 }}>{r.days}일 · {won(r.amount)}원</span>
                <br />
                <Badge doc={doc} />
              </div>
              <Icon name={doc?.status === 'signed' ? 'check' : 'arrow'} />
            </button>
          )
        })}
      </div>
      <button className="btn lg" style={{ width: '100%' }} onClick={onPrint} disabled={!rows.length}>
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
  row,
  doc,
  versionId,
  monthNumber,
  onClose,
  onSaved,
}: {
  row: SignRow
  doc: DocumentStatus
  versionId: string
  monthNumber: number
  onClose: () => void
  onSaved: () => void
}) {
  const cv = useRef<HTMLCanvasElement>(null)
  const drawn = useRef(false)
  const [warn, setWarn] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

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
  }, [])

  const ready = doc.status !== 'unmatched' && !!doc.content_code

  async function save() {
    const c = cv.current
    if (!c || busy) return
    if (!drawn.current) {
      setWarn(true)
      return
    }
    if (!ready) {
      setError('제출 자료의 검증 오류를 먼저 해결해야 서명할 수 있습니다.')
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
      g.fillText(`${row.name} · 근무 ${row.days}일 · 인정 ${row.recog}시간 · 조퇴 ${row.early}시간 · 연차 ${row.leave}일`, 32, 98)
      g.fillText(`청구 금액 ${won(row.amount)}원`, 32, 132)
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
      toast(`${row.name} 서명을 저장했습니다.`, 'good')
      onSaved()
    } catch (e) {
      setError(errText(e))
      setBusy(false)
    }
  }

  async function viewPdf() {
    try {
      openBlob(await downloadDocumentPdf(versionId, doc.row_id, 'attendance_confirmation'), `${row.name}-출석확인서.pdf`)
    } catch (e) {
      setError(errText(e))
    }
  }

  return (
    <>
      <h2>{monthNumber}월 출석 확인서</h2>
      <p className="muted" style={{ fontSize: 13 }}>{row.name} · 계약 {row.hours}시간</p>
      {doc.status === 'resign_required' && (
        <div className="closed" style={{ margin: '12px 0 0' }}>
          <Icon name="alert" />출결·금액이 바뀌어 이전 서명본은 무효 처리되었습니다. 다시 서명해 주세요.
        </div>
      )}
      <div className="sum">
        <div>근무일수<b className="num">{row.days}일</b></div>
        <div>인정시간<b className="num">{row.recog}시간</b></div>
        <div>주휴<b className="num">{row.weekly}회</b></div>
        <div>조퇴<b className="num">{row.early}시간</b></div>
        <div>연차<b className="num">{row.leave}일</b></div>
        <div>청구 금액<b className="num">{won(row.amount)}</b></div>
      </div>
      <label className="label">근로자 본인 서명 (담당자 휴대폰 화면에 직접)</label>
      <canvas className="sig" ref={cv} aria-label="서명 입력 영역" />
      <div className={`field-err${warn ? ' on' : ''}`} role="alert">서명을 입력해 주세요.</div>
      {error && <div className="notice bad" role="alert" style={{ marginTop: 8 }}>{error}</div>}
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
        <button className="btn primary lg" onClick={save} disabled={busy}>
          <Icon name="pen" />서명 저장
        </button>
      </div>
      <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={viewPdf}>
        <Icon name="file" />확인서 PDF 받기
      </button>
    </>
  )
}

/** 서명본·스캔본 관리: 스캔본 등록, 서명본 원본 내려받기(사유 기록), 부서 청구서는 제출 담당자 범위라 제외 */
export function ManageSheet({
  data,
  onClose,
  onSaved,
}: {
  data: SignData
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
    const item = data.all.find((x) => x.doc.row_id === person)
    if (!item || !file || !confirmed) return setError('참여자·파일을 선택하고 문서 일치 여부를 확인해 주세요.')
    if (!/\.(pdf|png|jpe?g)$/i.test(file.name) || file.size > 10 * 1024 * 1024 || !file.size) return setError('10MB 이하의 PDF·PNG·JPG 파일을 선택해 주세요.')
    if (!item.doc.content_code || item.doc.status === 'unmatched') return setError('제출 자료의 검증 오류를 먼저 해결해야 스캔본을 올릴 수 있습니다.')
    setBusy(true)
    setError('')
    try {
      await uploadSignedScan(data.versionId!, item.doc.row_id, 'attendance_confirmation', item.doc.content_code, file, file.name)
      toast('서명한 스캔본을 버전으로 보관했습니다.', 'good')
      onSaved()
    } catch (err) {
      setError(errText(err))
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

  const signed = data.all.filter((x) => x.doc.signed_document_id)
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
            {data.all.map(({ row, doc }) => (
              <option key={doc.row_id} value={doc.row_id}>{row.name}</option>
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
              {signed.map(({ row, doc }) => (
                <tr key={doc.row_id}>
                  <td>{row.name}{doc.doc_version ? ` · v${doc.doc_version}` : ''}</td>
                  <td><Badge doc={doc} /></td>
                  <td><button className="btn sm" onClick={() => setReason({ id: doc.signed_document_id!, name: row.name, value: '' })}>원본 받기</button></td>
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
