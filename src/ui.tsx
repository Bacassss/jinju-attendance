// UI-UX common.js / ui-components.js 의 아이콘·토스트·카운트업·리플·테마를 React로 옮긴 공용 조각
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { clean } from './dept'
import { ICONS } from './uiux/icons'

export function Icon({ name, cls = '' }: { name: string; cls?: string }) {
  return <svg className={`ico ${cls}`.trim()} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICONS[name] ?? '' }} />
}

/** 화면별 원본 CSS를 그 화면이 열려 있는 동안만 적용한다(원본은 HTML마다 다른 CSS 묶음을 불러옴). */
export function useStyles(sheets: string[]) {
  useLayoutEffect(() => {
    const nodes = sheets.map((css) => {
      const el = document.createElement('style')
      el.textContent = css
      document.head.appendChild(el)
      return el
    })
    return () => nodes.forEach((n) => n.remove())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

// ---- 테마 (common.js theme(): localStorage 'pj-theme', html[data-theme]) ----
export type Theme = 'light' | 'dark'
export function currentTheme(): Theme {
  return localStorage.getItem('pj-theme') === 'dark' ? 'dark' : 'light'
}
export function applyTheme(t: Theme = currentTheme()) {
  document.documentElement.dataset.theme = t
}
export function toggleTheme(): Theme {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
  localStorage.setItem('pj-theme', next)
  applyTheme(next)
  return next
}

// ---- 토스트 (common.js toast) ----
interface ToastItem {
  id: number
  msg: string
  type: '' | 'good' | 'bad'
  out: boolean
  undo?: () => void
}
let toasts: ToastItem[] = []
let toastId = 0
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function toast(msg: string, type: ToastItem['type'] = '', undo?: () => void) {
  const id = ++toastId
  toasts = [...toasts, { id, msg: clean(msg), type, out: false, undo }]
  emit()
  setTimeout(() => closeToast(id), undo ? 5200 : 3200)
}

function closeToast(id: number) {
  const item = toasts.find((t) => t.id === id)
  if (!item || item.out) return
  toasts = toasts.map((t) => (t.id === id ? { ...t, out: true } : t))
  emit()
  setTimeout(() => {
    toasts = toasts.filter((t) => t.id !== id)
    emit()
  }, 220)
}

export function Toasts() {
  const list = useSyncExternalStore(subscribe, () => toasts)
  return (
    <div id="toasts">
      {list.map((t) => (
        <div key={t.id} className={`toast ${t.type}${t.out ? ' out' : ''}`} role="status">
          {t.type === 'good' ? <Icon name="check" cls="draw" /> : t.type === 'bad' ? <Icon name="alert" /> : null}
          <span>{t.msg}</span>
          {t.undo && (
            <button
              onClick={() => {
                t.undo?.()
                closeToast(t.id)
              }}
            >
              되돌리기
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const won = (n: number) => Number(n || 0).toLocaleString('ko-KR')

/** common.js countUp: 값이 바뀌면 750ms 동안 올라간다. */
const lastCount: Record<string, number> = {}
export function CountUp({ value, id }: { value: number; id: string }) {
  const [text, setText] = useState(won(0))
  useEffect(() => {
    const from = id in lastCount ? lastCount[id] : 0
    lastCount[id] = value
    if (reduced() || from === value) {
      const raf = requestAnimationFrame(() => setText(won(value)))
      return () => cancelAnimationFrame(raf)
    }
    let raf = 0
    const t0 = performance.now()
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / 750)
      const e = 1 - Math.pow(1 - p, 3)
      setText(won(Math.round(from + (value - from) * e)))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value, id])
  return <span>{text}</span>
}

/** .btn / .tap 을 누르면 물결 효과(common.js pointerdown) */
export function useRipple() {
  const done = useRef(false)
  useEffect(() => {
    if (done.current) return
    done.current = true
    const handler = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.btn,.tap')
      if (!b || b.disabled || reduced()) return
      const r = b.getBoundingClientRect()
      const s = Math.max(r.width, r.height) * 2
      const sp = document.createElement('span')
      sp.className = 'ripple'
      sp.style.cssText = `width:${s}px;height:${s}px;left:${e.clientX - r.left - s / 2}px;top:${e.clientY - r.top - s / 2}px`
      b.appendChild(sp)
      setTimeout(() => sp.remove(), 560)
    }
    document.addEventListener('pointerdown', handler)
    return () => document.removeEventListener('pointerdown', handler)
  }, [])
}
