import { useEffect, useState } from 'react'
import AttendanceApp from './Attendance'
import Home from './Home'
import LoginPage from './LoginPage'
import { loadSession, logout, setSessionExpiredHandler, type Session } from './api'
import { applyTheme } from './ui'

function useHashRoute() {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const on = () => setHash(location.hash)
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return hash
}

export default function App() {
  const hash = useHashRoute()
  const [session, setSession] = useState<Session | null>(loadSession)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    applyTheme()
    setSessionExpiredHandler((message) => {
      setNotice(`${message}. 다시 로그인해 주세요.`)
      setSession(null)
    })
  }, [])

  if (!session) {
    return (
      <LoginPage
        notice={notice}
        onLogin={(s) => {
          setNotice(null)
          setSession(s)
        }}
      />
    )
  }
  if (hash === '#/home') return <Home />
  return (
    <AttendanceApp
      session={session}
      onLogout={async () => {
        await logout()
        setNotice('로그아웃했습니다.')
        setSession((cur) => (cur === session ? null : cur))
      }}
    />
  )
}
