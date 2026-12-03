<div align="center">

<img src="public/assets/jinju-logo.png" alt="진주시 로고" width="140">

# 전자출결 · Jinju Attendance

**공공일자리 참여자 출결을 휴대폰으로 기록하고, 월말 출석 확인서에 서명받는 설치형 웹앱(PWA)**

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646CFF?logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-installable-5A0FC8?logo=pwa&logoColor=white)

<img src="docs/screenshots/login-390.png" alt="로그인" width="230">&nbsp;
<img src="docs/screenshots/today-light-390.png" alt="일별 출결" width="230">&nbsp;
<img src="docs/screenshots/sign-light-390.png" alt="확인서 서명" width="230">

<sub>화면은 예시 데이터(가상 이름·가상 출결)입니다.</sub>

</div>

---


공공일자리 사업에서 부서 담당자가 **휴대폰으로 참여자의 하루 출결을 기록**하고, 월말 **출석 확인서에 본인 서명**을 받는 모바일 웹앱입니다. 종이 출석부를 대신합니다. 휴대폰 홈 화면에 설치해서 앱처럼 쓰는 PWA(설치형 웹앱)이며, 데이터는 "행정 구조대 API" 백엔드에 저장됩니다.

- **대상 사용자:** 참여자 출결을 대신 입력하는 부서 담당 공무원(`부서 담당자` 계정). 근로자 개인 휴대폰이나 앱 설치는 필요 없습니다.
- **디자인:** 배포 중인 행정 구조대 웹(`haengjeong-rescue-web`)의 공개 화면·CSS에서 읽은 디자인 언어(남색 `#0f1c33` 그라데이션 머리글과 위쪽 4색 띠, 파랑 `#256ef4` 버튼, 12·8px 모서리, 알약 배지, 코드 태그, Pretendard 글꼴)를 휴대폰 화면(390·360 우선)에 맞게 옮겼습니다. 로그인은 남색 소개 영역과 흰 로그인 영역으로 모바일에서는 위아래, 1440px에서는 좌우로 나뉩니다. 기능·구조(아래 탭, 부서 선택, 업무월, 날짜 줄)는 그대로입니다.

> 아래 스크린샷은 서버 응답을 가짜 값으로 바꾼 **예시 데이터**(가상 이름·가상 출결)로 찍은 것입니다.

## 주요 화면과 기능

### 로그인
발급받은 아이디와 비밀번호로 로그인합니다. 로그인 시간이 만료되면 안내 문구와 함께 이 화면으로 돌아옵니다.

![로그인 화면 (모바일 390px)](docs/screenshots/login-390.png)

### 일별 출결
부서를 고르고 업무월과 날짜를 선택한 뒤, 참여자마다 **출근 / 조퇴 / 연차 / 결근**을 누릅니다.

- 조퇴는 30분 단위로 시간을 정합니다(계약 시간보다 작아야 합니다).
- 입력하지 않은 사람은 **"미입력 N명 전원 출근"** 버튼으로 한 번에 출근 처리합니다. 이미 입력한 사람은 바꾸지 않습니다.
- 위쪽 진행바에 "입력 N / 입력 대상 M명"이 표시됩니다.
- 마감(근무일로부터 3일)이 지난 날짜의 기록을 고칠 때는 **정정 사유(5자 이상)** 가 필요합니다.
- 참여 기간 밖의 날짜와 미래 날짜는 입력할 수 없습니다.

| 라이트 | 다크 |
| --- | --- |
| ![일별 출결 라이트 (모바일, 예시 데이터)](docs/screenshots/today-light-390.png) | ![일별 출결 다크 (모바일, 예시 데이터)](docs/screenshots/today-dark-390.png) |

조퇴 시간을 고르는 화면입니다.

![조퇴 시간 선택 (모바일, 라이트, 예시 데이터)](docs/screenshots/early-sheet-light-390.png)

### 월 출석부
한 달 출결을 참여자 × 날짜 표로 봅니다. 칸을 누르면 그 날짜 출결을 고칠 수 있고, 오른쪽 끝에 근무일수·인정시간·조퇴시간·연차 합계가 나옵니다.

| 라이트 | 다크 |
| --- | --- |
| ![월 출석부 라이트 (모바일, 예시 데이터)](docs/screenshots/month-light-390.png) | ![월 출석부 다크 (모바일, 예시 데이터)](docs/screenshots/month-dark-390.png) |

### 확인서 서명
월말 출석 확인서를 참여자별로 확인하고 **휴대폰 화면에 손가락으로 서명**을 받습니다.

- 목록에서 서명 대기 / 서명 완료 / 재서명 필요 상태를 봅니다. 출결이나 금액이 바뀌면 이전 서명은 무효가 되어 재서명이 필요합니다.
- 서명 시트에서 근무일수, 인정시간, 주휴, 조퇴, 연차, 청구 금액을 확인하고 서명한 뒤 저장합니다. 서명 이미지는 확인서 요약과 확인 코드를 합쳐 서버에 올라갑니다.
- **서명본·스캔본 관리**에서 출력해 서명한 스캔본(PDF·PNG·JPG, 10MB 이하)을 올리고, 보관된 서명본 원본을 내려받습니다(내려받는 사유가 열람 기록에 남습니다).
- 확인서 PDF 받기, 확인서 인쇄·PDF 저장도 지원합니다.

| 라이트 | 다크 |
| --- | --- |
| ![확인서 서명 목록 라이트 (모바일, 예시 데이터)](docs/screenshots/sign-light-390.png) | ![확인서 서명 목록 다크 (모바일, 예시 데이터)](docs/screenshots/sign-dark-390.png) |
| ![서명 시트 라이트 (모바일, 예시 데이터)](docs/screenshots/sign-sheet-light-390.png) | ![서명 시트 다크 (모바일, 예시 데이터)](docs/screenshots/sign-sheet-dark-390.png) |

### 데스크톱에서 열었을 때
넓은 화면에서도 같은 모바일 레이아웃이 가운데 한 열(최대 560px)로 표시됩니다.

| 라이트 | 다크 |
| --- | --- |
| ![일별 출결 라이트 (데스크톱 1440px, 예시 데이터)](docs/screenshots/today-light-1440.png) | ![일별 출결 다크 (데스크톱 1440px, 예시 데이터)](docs/screenshots/today-dark-1440.png) |

헤더의 달/해 버튼으로 라이트·다크를 바꿉니다(브라우저에 저장됩니다).

## 기술 스택

React 19 · TypeScript · Vite · 서비스 워커(직접 작성, 빌드 때 자동 생성) · 아이콘 생성에 sharp. UI는 UI/UX 저장소의 CSS 위에 공통 디자인(`src/uiux/taste.css`)을 덮어쓰며 별도 UI 라이브러리는 없습니다. 글꼴은 Pretendard Variable(SIL OFL 1.1, `public/fonts/`에 라이선스와 함께 번들)입니다. 개발에는 Node.js 22 이상을 권장합니다.

## 실행 방법

```bash
npm install
cp .env.example .env.local      # 그리고 VITE_API_TARGET 을 백엔드 주소로 수정
npm run dev                     # http://localhost:5600
```

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버(포트 5600). 서비스 워커는 꺼져 있습니다. |
| `npm run lint` / `npm run typecheck` | 정적 검사 |
| `npm run build` | 운영 빌드(`dist/`). 서비스 워커(`dist/sw.js`)도 함께 만들어집니다. |
| `npm run preview` | 빌드 결과 실행(포트 5600). 서비스 워커·설치 동작은 이쪽에서 확인합니다. |
| `npm run icons` | `scripts/icon*.svg`에서 `public/icons`의 PNG·파비콘을 다시 만듭니다. |
| `node scripts/check-no-dept-code.mjs <세션>` | 화면에 부서코드가 보이지 않는지 점검합니다(agent-browser 필요). |

백엔드에 CORS 설정이 없어서, 개발 서버와 미리보기 서버가 `/api` 요청을 `VITE_API_TARGET`으로 대신 전달(프록시)합니다. 백엔드 주소가 바뀌면 `.env.local`만 고치면 됩니다.

### 환경변수

`.env.example`을 복사한 `.env.local`에 넣습니다(`.env.local`은 커밋되지 않습니다).

| 변수 | 필수 | 설명 |
| --- | --- | --- |
| `VITE_API_TARGET` | 개발·미리보기에 필요 | 백엔드 주소. 예: `https://your-backend.example.com` |
| `VITE_API_BASE` | 선택 | 빌드 결과를 정적 호스팅에 올려 브라우저가 백엔드를 직접 부를 때만 지정합니다(백엔드 CORS 허용 필요). 비우면 같은 출처의 `/api`로 보냅니다. |
| `BACKEND_ORIGIN` | Vercel 배포에 필요 | **Vercel 환경변수**(서버 함수가 읽음, 빌드·`.env.local`과 무관). 백엔드 origin, 경로 없이. 예: `https://your-backend.example.com` |
| `VITE_DEPARTMENT_NAMES` | 선택 | 부서명 폴백. JSON 형식이며 키는 `사업코드\|부서코드`입니다. 부서명 API 결과가 없을 때만 쓰입니다. |

## 백엔드 연동

"행정 구조대 API"(FastAPI, 문서는 백엔드의 `/docs`, 명세는 `/openapi.json`)를 사용합니다.

- **인증:** `POST /api/auth/login`으로 받은 토큰을 모든 요청에 `Authorization: Bearer <토큰>` 헤더로 보냅니다. 토큰은 탭의 `sessionStorage`(키 `e-attendance.session`)에만 두며 탭을 닫으면 사라집니다. `401`이면 세션 만료로 보고 로그인 화면으로, `403`이면 권한 안내를 보여줍니다. `POST /api/auth/logout`으로 로그아웃합니다.
- **출결:** `GET /api/participants`(참여자), `GET /api/attendance/daily`(하루 기록), `POST /api/attendance`(입력), `PATCH /api/attendance/{id}`(정정, 마감 후에는 사유 필수). 월 출석부는 날짜별 기록을 모아 계산합니다.
- **확인서 서명:** `GET /api/submissions`(부서 제출본), `GET /api/signatures/versions/{버전}/documents`(대상·상태), `GET .../rows/{행}/{문서종류}/pdf`(확인서 PDF), `POST .../rows/{행}/{문서종류}/scan`(서명 이미지·스캔본 업로드, 확인 코드 동봉), `POST /api/signatures/documents/{id}/file`(서명본 원본 받기, 사유 기록).
- **부서명:** `GET /api/departments`(읽기 전용)를 로그인 직후 한 번 불러 사업코드+부서코드 키로 부서명을 표시합니다. 마지막 결과는 `localStorage`(`e-attendance.department-names`, 코드→이름만)에 저장해 오프라인에서도 씁니다. API 결과가 없을 때만 `VITE_DEPARTMENT_NAMES`, 그것도 없으면 "부서 정보 없음"으로 표시합니다. 부서코드(`P01-D01` 형태)는 화면 어디에도 보이지 않습니다. 부서명을 바꾸는 `PUT /api/departments/...`는 관리자용 쓰기라 호출하지 않습니다.

## Vercel 배포

백엔드에 CORS가 없으므로 Vercel 서버 함수(`api/proxy.ts`, `vercel.json`의 rewrite로 연결)가 같은 출처의 `/api/*` 요청을 백엔드로 대신 전달합니다. 앱은 `VITE_API_BASE`를 비운 채 그대로 `/api`를 부릅니다.

1. Vercel에서 **Add New → Project**로 이 GitHub 레포를 Import 합니다.
2. Framework Preset은 **Vite**(빌드 `npm run build`, 출력 `dist`는 `vercel.json`에 있어 자동).
3. **Environment Variables**에 `BACKEND_ORIGIN`을 추가합니다. 값은 백엔드 origin(예: `https://your-backend.example.com`, 경로 없이). 레포·코드에는 실제 주소를 적지 않습니다.
4. **Deploy**. 주소를 바꿀 때는 환경변수를 고치고 Redeploy 합니다.
5. PWA 설치는 배포된 `https://...vercel.app` 주소를 휴대폰 브라우저로 열어 아래 "휴대폰에 설치하기" 절차대로 합니다.

참고: `BACKEND_ORIGIN`이 없으면 `/api`는 503 안내를 돌려줍니다. 서버 함수 요청 본문은 Vercel 한도(약 4.5MB)까지라 그보다 큰 업로드는 실패합니다. 함수 점검은 `node scripts/test-api-proxy.mjs`(가짜 백엔드 사용)로 합니다.

## 휴대폰에 설치하기 (PWA)

설치형 앱으로 쓰려면 사이트가 **HTTPS**(또는 `localhost`)로 열려야 합니다. 서비스 워커와 설치 기능이 HTTP 주소에서는 막힙니다.

1. 앱을 빌드해 HTTPS로 제공합니다. 같은 PC에서 확인할 때는 `npm run build` 후 `npm run preview`로 `http://localhost:5600`을 엽니다. 휴대폰에서 시험할 때는 HTTPS 터널(예: `cloudflared tunnel --url http://localhost:5600`)이 알려주는 주소를 휴대폰 브라우저로 엽니다. 같은 와이파이의 `http://<PC 주소>:5600`은 화면은 열리지만 설치 프롬프트와 오프라인 기능은 쓸 수 없습니다.
2. **안드로이드(Chrome):** 메뉴 → "앱 설치" 또는 주소창의 설치 아이콘.
3. **아이폰(Safari):** 공유 버튼 → "홈 화면에 추가".

PWA 동작은 다음과 같습니다.

- **앱 셸만 캐시:** 화면 파일(HTML·JS·CSS·글꼴·아이콘)만 저장합니다(약 2.5MB이고 대부분 약 2.0MB의 Pretendard 글꼴입니다. 쓰지 않게 된 이전 글꼴은 담지 않습니다). `/api` 요청은 캐시하지 않고 항상 서버로 보내 최신 출결을 기준으로 합니다.
- **오프라인:** 화면은 열리지만 출결 저장·불러오기는 인터넷이 연결된 뒤에 가능합니다. 화면 위쪽에 안내가 나옵니다.
- **업데이트:** 새 버전이 설치되면 "새 버전이 있습니다 [업데이트]" 안내가 나옵니다.
- **아이콘:** 남색(`#0f2742`) 바탕에 출석부 카드와 초록 체크 모양입니다. 원본은 `scripts/icon.svg`(일반)와 `scripts/icon-maskable.svg`(안드로이드 마스커블)이고, `public/icons/`에 192·512·마스커블 512·애플 터치 180·파비콘이 있습니다.
- **설치 앱 색:** `manifest.webmanifest`의 `theme_color`·`background_color`와 `<meta name="theme-color">`는 머리글과 같은 남색(`#0f1c33`)입니다. 상태바 영역은 `safe-area-inset-top`만큼 머리글이 덮고(iOS `black-translucent`), 앱이 뜨기 전 첫 화면(`index.html`)도 같은 남색 바탕에 진주시 로고를 보여 스플래시에서 끊김 없이 이어집니다. 앱 아이콘 파일은 바꾸지 않았습니다.

## 폴더 구조

```text
e-attendance/
├─ src/
│  ├─ main.tsx, App.tsx        진입점, 로그인/출결 화면 전환
│  ├─ Attendance.tsx           일별 출결·월 출석부·시트(조퇴·정정·셀 수정)·탭
│  ├─ Signatures.tsx           확인서 서명 목록·서명 시트·서명본/스캔본 관리
│  ├─ LoginPage.tsx            로그인
│  ├─ api.ts                   백엔드 호출·토큰·오류 구분
│  ├─ dept.ts, departments.tsx 부서명 표시·캐시·부서코드 숨김
│  ├─ pwa.tsx                  서비스 워커 등록·오프라인/업데이트 안내
│  ├─ ui.tsx                   아이콘·토스트·테마·물결 효과
│  └─ uiux/                    UI/UX 저장소에서 가져온 CSS·아이콘
├─ sw/sw.template.js           서비스 워커 원본(빌드 때 dist/sw.js 생성)
├─ public/                     manifest.webmanifest, 아이콘, 로고, 글꼴(fonts/ 는 Pretendard)
├─ scripts/                    아이콘 원본·생성 스크립트, 부서코드 점검
├─ docs/screenshots/           README 스크린샷
```

## 알려진 한계

- 확인서 서명은 부서 제출본(e-portal에서 임시저장·제출한 자료)이 있어야 합니다. 서명 대상은 제출본의 행이며, 서명 화면의 근무일수·금액은 제출본 행 값입니다(제출본에 값이 비어 있으면 "—").
- 제출본 행이 참여자 기준 명단과 연결되지 않은 사람(상태 "명단 확인 필요")은 서버가 서명을 받지 않습니다. 화면에 그 행의 미해결 검증 오류와 해결할 곳(e-portal에서 성명·주민등록번호 수정 후 재제출, 명단에 없으면 인건비 담당자에게 등록 요청)을 보여 줍니다.
- 시스템 관리자 계정은 서버 시연 설정 ADMIN_ALL_ROLES가 켜져 있을 때만 출결 입력·서명본 저장을 할 수 있습니다(꺼져 있으면 서버가 403).
- 출결 삭제 API가 없어 입력한 출결을 "미입력"으로 되돌릴 수는 없습니다. 다른 값으로만 바꿀 수 있습니다.
- 서명은 전자서명 API가 아니라 서명 이미지를 스캔본 업로드 경로로 올리는 방식입니다.
- 오프라인에서는 출결을 저장할 수 없습니다(나중에 보내는 기능은 없습니다).
- 부서 선택은 계정의 담당 범위(없으면 부서명 API 목록)를 따릅니다. 같은 이름의 부서가 여러 사업에 있으면 사업명을 붙여 구분하고, 고른 부서는 기기에 기억해 홈과 출결 화면이 함께 씁니다.
- 앱 시작 화면은 일별 출결입니다. 홈(헤더 홈 버튼, #/home)은 오늘 입력 진행·미입력자, 이번 달 출결 합계, 확인서 서명 현황, 바로가기를 보여 줍니다.
