import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, login, type Session } from './api'
import { Icon, useStyles } from './ui'
import authCss from './uiux/auth-ui.css?inline'
import tasteCss from './uiux/taste.css?inline'

interface Props {
  notice: string | null
  onLogin: (session: Session) => void
}

export default function LoginPage({ notice, onLogin }: Props) {
  useStyles([authCss, tasteCss])
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)

  // 로그인 화면에서만 body 바탕을 바꾼다
  useEffect(() => {
    document.body.classList.add('auth-page')
    return () => document.body.classList.remove('auth-page')
  }, [])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const data = new FormData(e.currentTarget)
    const id = String(data.get('id') ?? '').trim()
    const password = String(data.get('password') ?? '')
    if (!id || !password) {
      setError('아이디와 비밀번호를 모두 입력해 주세요.')
      return
    }
    setBusy(true)
    setError(null)
    setStatus('계정과 권한을 확인하고 있습니다.')
    try {
      const session = await login(id, password)
      onLogin(session)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '로그인하지 못했습니다. 다시 시도해 주세요.')
      setStatus('')
      setBusy(false)
    }
  }

  return (
    <div className="lg">
      <div className="lg-notice">
        <Icon name="shield" />
        진주시 내부 행정업무 시스템 · 인가된 담당자만 이용할 수 있습니다
      </div>
      <section className="lg-hero" aria-label="서비스 소개">
        <Scape />
        <div className="lg-hero-main">
          <div className="lg-brand">
            <span className="lg-logo">
              <img src="/assets/jinju-logo.png" alt="진주시 로고" width={409} height={300} />
            </span>
            <div>
              <b>전자출결</b>
              <span>진주시 공공일자리 출결·서명</span>
            </div>
          </div>
          <span className="lg-eyebrow">부서 담당자용 모바일 앱</span>
          <h1>
            참여자 출결을
            <br />
            휴대폰에서 바로 기록합니다
          </h1>
          <p>일별 출결을 입력하고, 월말 출석 확인서에 참여자 서명을 받습니다.</p>
          <ol className="lg-steps">
            <li><Icon name="check" />일별 출결</li>
            <li><Icon name="sheet" />월 출석부</li>
            <li><Icon name="pen" />확인서 서명</li>
          </ol>
        </div>
      </section>
      <main className="lg-form">
        <section className="lg-card" aria-labelledby="login-title">
          <p className="lg-slogan"><b className="r">부강한 진주</b> <b className="b">행복한 시민</b></p>
          <h2 id="login-title">전자출결 로그인</h2>
          <p className="lg-lead">
            진주시 부서 담당자 전용입니다.
            <br />
            발급받은 계정으로 로그인하세요.
          </p>
          {notice && <p className="lg-reason" role="status">{notice}</p>}
          <form onSubmit={submit}>
            <label className="lg-field">
              <span>아이디</span>
              <input name="id" required autoComplete="username" autoCapitalize="none" spellCheck={false} maxLength={80} />
            </label>
            <label className="lg-field">
              <span>비밀번호</span>
              <div className="lg-pw">
                <input name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" />
                <button
                  type="button"
                  className="lg-eye"
                  aria-label={show ? '비밀번호 숨기기' : '비밀번호 보기'}
                  aria-pressed={show}
                  onClick={() => setShow(!show)}
                >
                  <Icon name={show ? 'eyeOff' : 'eye'} />
                </button>
              </div>
            </label>
            <p className="lg-error" role="alert" tabIndex={-1}>
              {error}
            </p>
            <button className="lg-submit" type="submit" disabled={busy}>
              로그인
            </button>
            <p role="status" className="lg-status">
              {status}
            </p>
          </form>
          <p className="lg-help">계정이 없거나 잠겼다면 시스템 관리자에게 문의하세요.</p>
          <p className="lg-secure">
            <Icon name="shield" />
            <span>인가된 담당자만 사용할 수 있습니다. 참여자 개인정보를 무단으로 열람·유출하면 관계 법령에 따라 처벌받을 수 있습니다.</span>
          </p>
        </section>
        <p className="lg-copy">© 2026 전자출결 · 진주시 공공일자리 내부 업무용 시스템 · 개인정보 무단 열람·유출 금지</p>
      </main>
    </div>
  )
}

/** 배경 장식: 직접 그린 단순한 정자 윤곽과 등불 점. 외부 그림 파일은 쓰지 않는다. */
function Scape() {
  return (
    <svg className="lg-scape" viewBox="0 0 640 260" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
      <path d="M0 232h640M0 246h640" />
      <path d="M330 232V196h210v36M318 232h234M306 246h258" />
      <path d="M350 196v-60M390 196v-60M430 196v-60M470 196v-60M510 196v-60M350 160h160" />
      <path d="M326 136c34 0 58-12 70-30h28c12 18 36 30 70 30M300 142c40-2 70-16 84-38M556 142c-40-2-70-16-84-38" />
      <path d="M352 106c28-4 46-14 58-30h12c12 16 30 26 58 30M392 76c10-6 16-14 24-26 8 12 14 20 24 26" />
      <g className="lg-lamps">
        <circle cx="70" cy="226" r="3.4" /><circle cx="128" cy="238" r="2.6" /><circle cx="210" cy="224" r="3" />
        <circle cx="262" cy="240" r="2.4" /><circle cx="588" cy="236" r="3.2" /><circle cx="620" cy="224" r="2.4" />
      </g>
    </svg>
  )
}
