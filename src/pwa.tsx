// PWA: 서비스 워커 등록, 새 버전 안내, 오프라인 안내
import { useEffect, useState, useSyncExternalStore } from 'react'

let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** 운영 빌드에서만 등록한다(개발 서버는 캐시가 개발을 방해한다). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        const track = (sw: ServiceWorker | null) => {
          sw?.addEventListener('statechange', () => {
            // 이미 제어 중인 페이지에서 새 워커가 설치되면 새 버전이 있다는 뜻
            if (sw.state === 'installed' && navigator.serviceWorker.controller) {
              waiting = sw
              emit()
            }
          })
        }
        if (reg.waiting && navigator.serviceWorker.controller) {
          waiting = reg.waiting
          emit()
        }
        reg.addEventListener('updatefound', () => track(reg.installing))
        // 열어 둔 채로도 새 버전을 찾는다
        setInterval(() => void reg.update().catch(() => {}), 60 * 60 * 1000)
      })
      .catch(() => {})
    let reloading = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (reloading) return
      reloading = true
      location.reload()
    })
  })
}

function applyUpdate() {
  waiting?.postMessage({ type: 'SKIP_WAITING' })
}

export function PwaBanner() {
  const hasUpdate = useSyncExternalStore(subscribe, () => waiting !== null)
  const [online, setOnline] = useState(() => navigator.onLine)
  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  return (
    <>
      {!online && (
        <div className="pwa-banner" role="status">
          오프라인입니다. 화면은 열리지만 출결 저장과 불러오기는 인터넷이 연결된 뒤에 할 수 있습니다.
        </div>
      )}
      {hasUpdate && (
        <div className="pwa-banner update" role="status">
          새 버전이 있습니다.
          <button className="btn sm" onClick={applyUpdate}>업데이트</button>
        </div>
      )}
    </>
  )
}
