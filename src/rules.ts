// 출결 화면과 홈이 함께 쓰는 날짜·입력 대상 규칙. 숫자는 모두 Back API 응답에서만 계산한다.

export const DOW = ['일', '월', '화', '수', '목', '금', '토']

export const pad = (n: number) => String(n).padStart(2, '0')
export const localDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const dowOf = (d: string) => new Date(`${d}T00:00:00`).getDay()
export const md = (d: string) => `${+d.slice(5, 7)}/${+d.slice(8)}`
export const addDays = (d: string, n: number) => localDate(new Date(new Date(`${d}T00:00:00`).getTime() + n * 86_400_000))

/** 업무월의 평일(월~금) */
export const workdaysOf = (month: string) => {
  const [y, m] = month.split('-').map(Number)
  const out: string[] = []
  for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
    const s = `${y}-${pad(m)}-${pad(d)}`
    if (dowOf(s) % 6) out.push(s)
  }
  return out
}

/** 오늘이 주말이면 이 달의 마지막 지난 평일, 그것도 없으면 첫 평일 */
export const defaultWorkday = (today: string, month = today.slice(0, 7)) => {
  const wd = workdaysOf(month)
  return wd.filter((d) => d <= today).at(-1) ?? wd[0]
}

export interface WorkerLike {
  hours: number
  rate: number
  start: string
  end: string | null
}

/** 그 날짜에 출결을 입력할 수 없는 이유(없으면 빈 문자열). Back 검증 규칙을 화면에서 미리 알려 준다. */
export function attendanceError(w: WorkerLike, d: string, today: string, month: string, v = 'P'): string {
  if (!workdaysOf(month).includes(d)) return '선택한 업무월의 평일에만 출결을 입력할 수 있습니다.'
  if (d > today) return '미래 날짜의 출결은 입력할 수 없습니다.'
  if (d < w.start || (w.end && d > w.end)) return '참여기간 밖의 날짜입니다. 참여 시작일·종료일을 확인해 주세요.'
  if (!(w.hours > 0 && w.rate > 0)) return '참여자 관리에서 계약시간과 시급을 먼저 등록해 주세요.'
  if (v && !['P', 'L', 'A'].includes(v) && !/^E\d+(?:\.\d+)?$/.test(v)) return '출결 구분을 확인해 주세요.'
  if (v.startsWith('E') && !(Number(v.slice(1)) > 0 && Number(v.slice(1)) < w.hours)) return '조퇴시간은 0보다 크고 계약시간보다 작아야 합니다.'
  return ''
}

export const ROLE_LABEL: Record<string, string> = {
  system_admin: '시스템 관리자',
  payroll_officer: '인건비 담당자',
  department_head: '부서장',
  department_staff: '부서 담당자',
  viewer: '조회 전용',
}

/** 화면 이동: #/home(홈), #/today·#/month·#/sign(출결 탭). 그 밖은 일별 출결 */
export type Tab = 'today' | 'month' | 'sign'
export const tabFromHash = (hash: string): Tab => (hash === '#/month' ? 'month' : hash === '#/sign' ? 'sign' : 'today')
