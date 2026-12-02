// 부서코드(P01-D01 형태)는 화면에 보이지 않는다. 표시는 부서명으로 하고, 코드는 내부 value/key로만 쓴다.
// 이름은 GET /api/departments 결과(키 = 사업코드|부서코드)가 우선이고, 마지막 결과는 localStorage에 코드→이름만 남겨
// 오프라인에서도 쓴다. API 결과가 없거나 실패하면 VITE_DEPARTMENT_NAMES, 그것도 없으면 '부서 정보 없음'.
const NEUTRAL = '부서 정보 없음'
const CODE = /P\d+-D\d+/
const STORE = 'e-attendance.department-names'

const keyOf = (project: string | null | undefined, code: string) => `${project ?? ''}|${code}`
const usable = (name: unknown): name is string => typeof name === 'string' && name.trim() !== '' && !CODE.test(name)

function readJson(raw: string | null): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(raw || '{}')
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter(([, v]) => usable(v))) as Record<string, string>
  } catch {
    return {}
  }
}

// 환경변수 폴백: '{"P01-D01":"부서명"}' 또는 '{"P01|P01-D01":"부서명"}'
const envNames = readJson(import.meta.env.VITE_DEPARTMENT_NAMES ?? null)
let cached: Record<string, string> = readJson(localStorage.getItem(STORE))
let version = 0
const listeners = new Set<() => void>()

export const subscribeDepartments = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const departmentsVersion = () => version

export function setDepartments(list: { project_code: string; department_code: string; department_name: string }[]) {
  const next: Record<string, string> = {}
  for (const d of list) if (usable(d.department_name)) next[keyOf(d.project_code, d.department_code)] = d.department_name.trim()
  cached = next
  try {
    localStorage.setItem(STORE, JSON.stringify(next))
  } catch {
    // 저장소를 못 써도 메모리 값으로 계속 쓴다
  }
  version++
  listeners.forEach((l) => l())
}

/** 같은 부서코드가 다른 사업에 있을 수 있어 사업코드까지 맞춘다. 사업을 모르면 이름이 하나로 정해질 때만 쓴다. */
function lookup(code: string, project?: string | null): string | undefined {
  for (const source of [cached, envNames]) {
    if (project != null) {
      const hit = source[keyOf(project, code)] ?? source[code]
      if (hit) return hit
      continue
    }
    const matches = Object.entries(source).filter(([k]) => k === code || k.endsWith(`|${code}`)).map(([, v]) => v)
    if (matches.length && new Set(matches).size === 1) return matches[0]
  }
  return undefined
}

export const deptName = (code: string | null | undefined, project?: string | null): string => (code ? lookup(code, project) : undefined) ?? NEUTRAL

/** 서버가 준 문구(계정 이름·오류 등)에 코드가 섞여 있으면 부서명(없으면 중립 문구)으로 바꾼다. */
export function clean(text: string): string {
  return text.replace(/\s*[(（]\s*P\d+-D\d+\s*[)）]/g, '').replace(/P\d+-D\d+/g, (code) => lookup(code) ?? NEUTRAL)
}
