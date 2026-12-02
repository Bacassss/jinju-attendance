import { useEffect, useSyncExternalStore } from 'react'
import { listDepartments, type Department, type Session } from './api'
import { departmentsVersion, setDepartments, subscribeDepartments } from './dept'

/** 이름이 바뀌면 화면을 다시 그린다. */
export function useDepartmentNames() {
  return useSyncExternalStore(subscribeDepartments, departmentsVersion)
}

let latest: Department[] = []
const listeners = new Set<() => void>()

/** 로그인 직후 한 번 부서 목록을 불러와 캐시한다. 실패하면 마지막 캐시를 그대로 쓴다. */
export function useDepartments(session: Session | null): Department[] {
  useEffect(() => {
    if (!session) return
    let alive = true
    listDepartments()
      .then((list) => {
        if (!alive) return
        latest = list
        setDepartments(list)
        listeners.forEach((l) => l())
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [session])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => latest,
  )
}
