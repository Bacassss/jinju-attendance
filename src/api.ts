// 백엔드(행정 구조대 API) 호출 모듈: Bearer 토큰, 오류 구분. 주소는 VITE_API_BASE(없으면 같은 출처 /api → 개발 프록시)

import { clean } from './dept'

export type Role = 'system_admin' | 'payroll_officer' | 'department_head' | 'department_staff' | 'viewer'

export interface Scope {
  project_code: string | null
  department_code: string | null
}

export interface User {
  id: string
  username: string
  name: string
  role: Role
  scopes: Scope[]
}

export interface Session {
  token: string
  user: User
}

export type AttendanceKind = 'present' | 'early_leave' | 'annual_leave' | 'absent'

export interface Participant {
  participation_id: string
  name: string
  project_code: string
  department_code: string
  start_date: string
  end_date: string | null
  contract_hours: number
  unit_wage: string
}

export interface Attendance {
  id: string
  participation_id: string
  name: string
  work_date: string
  kind: AttendanceKind
  early_leave_hours: string | null
  recognized_hours: string
  work_days: number
}

export interface MonthlyAttendance {
  participation_id: string
  name: string
  work_days: number
  recognized_hours: string
  early_leave_hours: string
  annual_leave_days: number
  absent_days: number
}

export interface AttendanceScope {
  project_code?: string
  department_code?: string
}

export type ApiErrorKind = 'unauthorized' | 'forbidden' | 'network' | 'request'

export class ApiError extends Error {
  kind: ApiErrorKind
  status: number

  constructor(kind: ApiErrorKind, status: number, message: string) {
    super(message)
    this.kind = kind
    this.status = status
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')
const SESSION_KEY = 'e-attendance.session'
const NETWORK_MESSAGE = '서버에 연결할 수 없습니다. 네트워크와 서버 실행 상태를 확인한 뒤 다시 시도하세요.'

let current: Session | null | undefined

export function loadSession(): Session | null {
  if (current !== undefined) return current
  try {
    const saved = sessionStorage.getItem(SESSION_KEY)
    const parsed = saved ? (JSON.parse(saved) as Partial<Session>) : null
    current = parsed && typeof parsed.token === 'string' && parsed.user ? (parsed as Session) : null
  } catch {
    current = null
  }
  return current
}

function saveSession(session: Session | null) {
  current = session
  try {
    if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session))
    else sessionStorage.removeItem(SESSION_KEY)
  } catch {
    // 저장소를 못 써도 메모리 세션으로 계속 쓴다
  }
}

let onExpired: (message: string) => void = () => {}
export function setSessionExpiredHandler(handler: (message: string) => void) {
  onExpired = handler
}

function detailMessage(body: unknown, fallback: string): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return clean(detail)
  if (Array.isArray(detail)) return clean(detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join(' / ') || fallback)
  return fallback
}

async function request<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers = new Headers(init.headers)
  const used = auth ? loadSession() : null
  if (used) headers.set('Authorization', `Bearer ${used.token}`)
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json')

  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, { ...init, headers })
  } catch {
    throw new ApiError('network', 0, NETWORK_MESSAGE)
  }
  const isJson = response.headers.get('content-type')?.includes('application/json')
  const body: unknown = isJson ? await response.json().catch(() => null) : null
  if (response.ok) return body as T

  if (response.status >= 500 && !isJson) throw new ApiError('network', response.status, NETWORK_MESSAGE)
  const message = detailMessage(body, `요청을 처리하지 못했습니다 (${response.status})`)
  if (response.status === 401) {
    if (used && used === loadSession()) {
      saveSession(null)
      onExpired(message)
    }
    throw new ApiError('unauthorized', 401, message)
  }
  if (response.status === 403) {
    throw new ApiError('forbidden', 403, `${message}. 담당 부서·사업 범위의 계정인지 확인하세요.`)
  }
  throw new ApiError('request', response.status, message)
}

export async function login(username: string, password: string): Promise<Session> {
  const session = await request<Session>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }, false)
  saveSession(session)
  return session
}

export async function logout() {
  const was = loadSession()
  try {
    await request<void>('/auth/logout', { method: 'POST' })
  } catch {
    // 서버 정리에 실패해도 화면에서는 로그아웃한다
  } finally {
    if (was === loadSession()) saveSession(null)
  }
}

function query(params: Record<string, string | undefined>) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value)
  const text = search.toString()
  return text ? `?${text}` : ''
}

export const listParticipants = (scope: AttendanceScope, workMonth: string) =>
  request<Participant[]>(`/participants${query({ ...scope, work_month: workMonth })}`)

export const getDailyAttendance = (scope: AttendanceScope, workDate: string) =>
  request<Attendance[]>(`/attendance/daily${query({ ...scope, work_date: workDate })}`)

export const getMonthlyAttendance = (scope: AttendanceScope, workMonth: string) =>
  request<MonthlyAttendance[]>(`/attendance/monthly${query({ ...scope, work_month: workMonth })}`)

export interface AttendanceInput {
  kind: AttendanceKind
  earlyLeaveHours: string | null
  reason: string | null
}

/** 그날 기록이 있으면 PATCH(정정), 없으면 POST(신규). */
export function saveAttendance(
  target: { participationId: string; workDate: string; existingId: string | null },
  input: AttendanceInput,
) {
  const early = input.kind === 'early_leave' ? input.earlyLeaveHours : null
  if (target.existingId) {
    return request<Attendance>(`/attendance/${target.existingId}`, {
      method: 'PATCH',
      body: JSON.stringify({ kind: input.kind, early_leave_hours: early, reason: input.reason }),
    })
  }
  return request<Attendance>('/attendance', {
    method: 'POST',
    body: JSON.stringify({
      participation_id: target.participationId,
      work_date: target.workDate,
      kind: input.kind,
      early_leave_hours: early,
    }),
  })
}


// ---- FN-09/FN-13 부서 제출본과 확인서 서명 ----

export interface SubmissionVersion {
  id: string
  version: number
  status: 'draft' | 'submitted' | 'approved' | 'rejected'
  locked: boolean
}

export interface SubmissionSummary {
  id: string
  work_month: string
  latest: SubmissionVersion
  rows: number
  open_issues?: number
}

export type DocType = 'attendance_confirmation' | 'payment_claim'

export interface DocumentStatus {
  row_id: string
  name: string | null
  doc_type: DocType
  status: 'unsigned' | 'signed' | 'resign_required' | 'unmatched'
  doc_version: number | null
  content_code: string | null
  signed_document_id: string | null
}

export const listSubmissions = (scope: AttendanceScope, workMonth: string) =>
  request<SubmissionSummary[]>(`/submissions${query({ ...scope, work_month: workMonth })}`)

export const listSignatureDocuments = (versionId: string) =>
  request<DocumentStatus[]>(`/signatures/versions/${versionId}/documents`)

export interface SignedDocument {
  id: string
  doc_type: DocType
  doc_version: number
  sign_method: 'electronic' | 'scan'
  is_void: boolean
  created_at: string | null
}

/** 서명한 문서(전자서명 이미지 또는 스캔본)를 확인 코드와 함께 올린다. 최신 문서 버전과 맞지 않으면 서버가 거절한다. */
export function uploadSignedScan(versionId: string, rowId: string, docType: DocType, contentCode: string, file: Blob, filename: string) {
  const form = new FormData()
  form.set('content_code', contentCode)
  form.set('file', file, filename)
  return request<SignedDocument>(`/signatures/versions/${versionId}/rows/${rowId}/${docType}/scan`, { method: 'POST', body: form })
}

async function requestBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const headers = new Headers(init.headers)
  const used = loadSession()
  if (used) headers.set('Authorization', `Bearer ${used.token}`)
  if (typeof init.body === 'string') headers.set('Content-Type', 'application/json')
  let response: Response
  try {
    response = await fetch(`${API_BASE}/api${path}`, { ...init, headers })
  } catch {
    throw new ApiError('network', 0, NETWORK_MESSAGE)
  }
  if (response.ok) return response.blob()
  const body: unknown = await response.json().catch(() => null)
  if (response.status === 401 && used && used === loadSession()) {
    saveSession(null)
    onExpired(detailMessage(body, '로그인이 만료되었습니다'))
  }
  throw new ApiError(response.status === 403 ? 'forbidden' : 'request', response.status, detailMessage(body, `요청을 처리하지 못했습니다 (${response.status})`))
}

export const downloadDocumentPdf = (versionId: string, rowId: string, docType: DocType) =>
  requestBlob(`/signatures/versions/${versionId}/rows/${rowId}/${docType}/pdf`)

export const downloadSignedFile = (signedId: string, reason: string) =>
  requestBlob(`/signatures/documents/${signedId}/file`, { method: 'POST', body: JSON.stringify({ reason }) })

// ---- FN-15 마감 일정 (읽기 전용). 출결 정정에 사유가 필요한지는 이 마감일로 정해진다 ----

export interface DeadlineSchedule {
  project_code: string
  work_month: string
  due_date: string
}

/** 사업·업무월의 마감 일정. 일정이 없으면 빈 목록(마감 없음 → 정정에 사유가 필요 없다). */
export const listDeadlines = (projectCode: string, workMonth: string) =>
  request<DeadlineSchedule[]>(`/deadlines${query({ project_code: projectCode, work_month: workMonth })}`)

// ---- 부서명 (읽기 전용. PUT /api/departments/... 는 관리자 쓰기라 호출하지 않는다) ----

export interface Department {
  project_code: string
  department_code: string
  department_name: string
}

export const listDepartments = (projectCode?: string) => request<Department[]>(`/departments${query({ project_code: projectCode })}`)

export interface Project {
  project_code: string
  project_name: string
}

/** 사업 이름(같은 이름의 부서가 여러 사업에 있을 때 구분용). 실패하면 빈 목록으로 본다. */
export const listProjects = () => request<Project[]>('/projects')

// ---- 제출본 한 버전의 내용·검증 오류 (서명 대상 행의 금액·근무내역과 막힌 이유를 보여 주는 데 쓴다) ----

export interface SubmittedRow {
  id: string | null
  name: string | null
  participation_id: string | null
  full_days: string | null
  early_leave_hours: string | null
  paid_holidays: string | null
  paid_leave_days: string | null
  claim_total: string | null
  contract_hours: string | null
}

export interface ValidationIssue {
  row_id: string | null
  person_name: string | null
  title: string
  message: string | null
  field_label: string | null
  blocking: boolean
  is_resolved: boolean
}

export interface VersionDetail {
  rows: SubmittedRow[]
  issues: ValidationIssue[]
  blocking_issues: number
}

export const getSubmissionVersion = (submissionId: string, version: number) =>
  request<VersionDetail>(`/submissions/${submissionId}/versions/${version}`)
