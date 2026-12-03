import { useEffect, useState } from 'react'
import AttendanceApp from './Attendance'
import Home from './Home'
import LoginPage from './LoginPage'
import { loadSession, logout, setSessionExpiredHandler, type Session } from './api'
import { tabFromHash } from './rules'
import { ConfirmDialog, applyTheme } from './ui'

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
  const [askLogout, setAskLogout] = useState(false)

  useEffect(() => {
    applyTheme()
    setSessionExpiredHandler((message) => {
      setNotice(`${message}. 다시 로그인해 주세요.`)
      setAskLogout(false)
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

  // 로그아웃은 바로 하지 않고 확인 대화상자를 거친다(실수로 눌러 입력 흐름이 끊기지 않게)
  const requestLogout = () => setAskLogout(true)
  const dialog = askLogout && (
    <ConfirmDialog
      title="로그아웃할까요?"
      body="저장한 출결과 서명은 그대로 남습니다. 다시 쓰려면 아이디와 비밀번호로 로그인해야 합니다."
      confirmLabel="로그아웃"
      busyLabel="로그아웃 중…"
      onCancel={() => setAskLogout(false)}
      onConfirm={async () => {
        await logout()
        setAskLogout(false)
        setNotice('로그아웃했습니다.')
        setSession((cur) => (cur === session ? null : cur))
      }}
    />
  )

  return (
    <>
      {hash === '#/home' ? (
        <Home session={session} onLogout={requestLogout} />
      ) : (
        // 홈의 바로가기(#/today·#/month·#/sign)로 들어오면 그 탭부터 연다
        <AttendanceApp key={hash} session={session} initialTab={tabFromHash(hash)} onLogout={requestLogout} />
      )}
      {dialog}
    </>
  )
}
