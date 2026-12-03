// PWA: 서비스 워커 등록, 새 버전 안내, 오프라인 안내
import { useEffect, useState, useSyncExternalStore } from 'react'

let waiting: ServiceWorker | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** 화면에 입력 중인 내용(열린 시트·대화상자, 적고 있는 사유)이 없으면 새로 고쳐도 잃는 것이 없다. 출결·서명은 누를 때 바로 서버에 저장된다. */
function safeToReload() {
  if (document.querySelector('.sheet-mask, .confirm-mask')) return false
  return ![...document.querySelectorAll<HTMLTextAreaElement | HTMLInputElement>('textarea, input[type=text], input[type=password]')].some((el) => el.value.trim())
}

/** 기다리는 새 버전을 적용한다. 입력 중이면 미루고 안내만 남긴다. */
function applyIfSafe() {
  if (waiting && safeToReload()) waiting.postMessage({ type: 'SKIP_WAITING' })
}

/** 운영 빌드에서만 등록한다(개발 서버는 캐시가 개발을 방해한다). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  // 처음 설치할 때(clients.claim)도 controllerchange가 오므로, 원래 제어하던 워커가 있을 때만 새로 고친다
  let controlled = !!navigator.serviceWorker.controller
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { scope: '/' })
      .then((reg) => {
        const found = (sw: ServiceWorker) => {
          waiting = sw
          emit()
          // 앱을 내려 둔 사이에 새 버전이 오면 바로 적용해, 다시 열 때 새 화면이 뜨게 한다
          if (document.visibilityState === 'hidden') applyIfSafe()
        }
        const track = (sw: ServiceWorker | null) => {
          sw?.addEventListener('statechange', () => {
            // 이미 제어 중인 페이지에서 새 워커가 설치되면 새 버전이 있다는 뜻
            if (sw.state === 'installed' && navigator.serviceWorker.controller) found(sw)
          })
        }
        if (reg.waiting && navigator.serviceWorker.controller) found(reg.waiting)
        reg.addEventListener('updatefound', () => track(reg.installing))
        // 설치한 앱은 몇 날이고 열린 채 백그라운드에 머문다: 다시 화면에 나올 때와 30분마다 새 버전을 찾는다
        const check = () => void reg.update().catch(() => {})
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') check()
          else applyIfSafe()
        })
        setInterval(check, 30 * 60 * 1000)
      })
      .catch(() => {})
    let reloading = false
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!controlled) {
        controlled = true
        return
      }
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
          새 버전이 있습니다. 저장한 출결은 그대로 남습니다.
          <button className="btn sm" onClick={applyUpdate}>지금 업데이트</button>
        </div>
      )}
    </>
  )
}
