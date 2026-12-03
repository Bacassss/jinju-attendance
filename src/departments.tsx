import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { listDepartments, listProjects, type Department, type Project, type Session } from './api'
import { deptName, departmentsVersion, setDepartments, subscribeDepartments } from './dept'

/** 이름이 바뀌면 화면을 다시 그린다. */
export function useDepartmentNames() {
  return useSyncExternalStore(subscribeDepartments, departmentsVersion)
}

interface DeptState {
  list: Department[]
  projects: Project[]
  settled: boolean // 목록 요청이 끝났는지(성공·실패 모두)
}
let state: DeptState = { list: [], projects: [], settled: false }
let loadedFor: string | null = null
const listeners = new Set<() => void>()
const emit = (next: Partial<DeptState>) => {
  state = { ...state, ...next }
  listeners.forEach((l) => l())
}

/** 로그인마다 한 번 부서·사업 목록을 불러와 캐시한다(홈·출결 화면이 함께 쓴다). 실패하면 마지막 캐시를 그대로 쓴다. */
export function useDepartmentList(session: Session | null): DeptState {
  useEffect(() => {
    if (!session || loadedFor === session.token) return
    loadedFor = session.token
    emit({ settled: false })
    Promise.all([listDepartments(), listProjects().catch(() => [] as Project[])])
      .then(([list, projects]) => {
        setDepartments(list)
        emit({ list, projects, settled: true })
      })
      .catch(() => emit({ settled: true }))
  }, [session])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

export interface DeptOption {
  key: string
  project: string | undefined
  code: string
  label: string
}

const PICK_KEY = 'e-attendance.department-pick'
const readPick = () => {
  try {
    return localStorage.getItem(PICK_KEY) ?? ''
  } catch {
    return ''
  }
}

/**
 * 부서 선택. 로그인 범위의 (사업, 부서) 쌍이 우선이고, 범위에 부서가 없는 계정(시스템 관리자 등)은
 * GET /api/departments 전체 목록을 쓴다. 같은 부서명이 여러 사업에 있으면 사업명을 앞에 붙인다.
 * 고른 부서는 기기에 기억해 홈과 출결 화면이 같은 부서를 본다.
 */
export function useDeptScope(session: Session) {
  const { list, projects, settled } = useDepartmentList(session)
  useDepartmentNames()
  const scopes = session.user.scopes ?? []
  const fromScopes = scopes.filter((s) => s.department_code)
  // 목록이 작아 매번 계산한다(부서명 캐시가 바뀌면 바로 반영된다)
  const raw = fromScopes.length
    ? fromScopes.map((s) => ({ project: s.project_code ?? undefined, code: s.department_code! }))
    : list.map((d) => ({ project: d.project_code, code: d.department_code }))
  const names = raw.map((o) => deptName(o.code, o.project))
  const projectName = (code?: string) => projects.find((p) => p.project_code === code)?.project_name?.trim()
  const options: DeptOption[] = raw.map((o, i) => {
    const dup = names.filter((n) => n === names[i]).length > 1
    const pn = dup ? projectName(o.project) : undefined
    return { ...o, key: `${o.project ?? ''}|${o.code}`, label: pn ? `${pn} · ${names[i]}` : names[i] }
  })
  const [pick, setPickState] = useState(readPick)
  const picked = options.find((o) => o.key === pick) ?? options[0]
  const setPick = (key: string) => {
    setPickState(key)
    try {
      localStorage.setItem(PICK_KEY, key)
    } catch {
      // 저장소를 못 써도 이번 화면에서는 고른 부서를 쓴다
    }
  }
  const project = picked?.project ?? scopes.find((s) => s.project_code)?.project_code ?? undefined
  const dept = picked?.code ?? ''
  const scope = useMemo(() => ({ department_code: dept || undefined, project_code: project }), [dept, project])
  // 부서 범위가 없는 계정은 목록이 오기 전에 범위 없이 전체를 불러오지 않도록 기다린다
  const ready = fromScopes.length > 0 || settled
  return { options, picked, setPick, scope, dept, project, ready }
}
