import { useStyles } from './ui'
import commonCss from './uiux/common.css?inline'
import uiCss from './uiux/ui-components.css?inline'
import attendanceCss from './uiux/attendance.css?inline'
import tasteCss from './uiux/taste.css?inline'
import { Icon } from './ui'
import { PwaBanner } from './pwa'

/** 홈(대시보드)은 다른 화면에서 추가한다. 그 전까지의 자리표시자. */
export default function Home() {
  useStyles([uiCss, commonCss, attendanceCss, tasteCss])
  return (
    <div className="app">
      <header className="hd">
        <div className="hd-row">
          <a className="hd-ico" href="#/" aria-label="전자출결로 돌아가기"><Icon name="check" /></a>
          <h1 style={{ flex: 1, fontSize: 17 }}>홈</h1>
        </div>
      </header>
      <PwaBanner />
      <div className="soon">
        <Icon name="home" />
        <h1>준비 중입니다</h1>
        <p className="muted">홈 화면은 곧 제공됩니다. 출결 입력은 아래 버튼으로 이어서 하세요.</p>
        <a className="btn primary lg" href="#/">출결 입력으로 돌아가기</a>
      </div>
    </div>
  )
}
