# 작업 안내 (AGENTS.md)

이 저장소에서 일하는 사람과 AI 작업자(Claude, Codex 등)가 따르는 규칙의 단일 기준입니다. README·SETUP·CHANGES 등 다른 문서의 배포 관련 설명보다 이 파일이 우선합니다.

- `desktop/`: Windows용 **내 플래너** 앱(Electron)
- 저장소 루트: **떠돌이의 작업실** 홈페이지(GitHub Pages)와 관리자 화면
- `supabase/`: 홈페이지 자료와 플래너 계정 동기화의 SQL

## 작업 규칙

1. **작업 브랜치**: main에서 새 `fix/…` 브랜치를 만들어 작업하고 **push까지만** 합니다. 요청한 항목마다 커밋을 나눕니다. 다른 작업자(예: Codex)가 쓰고 있는 브랜치는 수정하지 않습니다.
2. **배포 승인**: 사용자가 “배포해”라고 말하기 전에는 main 병합, 앱 버전 변경, 태그, GitHub Release 공개, 홈페이지 다운로드 버전 변경을 하지 않습니다. 검사 통과나 수정 요청은 배포 승인이 아닙니다. 승인은 그 버전에만 적용됩니다.
3. **운영 Supabase**: 운영 데이터베이스에 SQL을 직접 적용하지 않습니다. `supabase/migrations/`에 새 마이그레이션 파일만 추가하고, 적용 순서와 방법을 문서(SETUP.md 또는 `desktop/docs/`)에 적어 사용자에게 넘깁니다. 이미 적용된 마이그레이션 파일은 고치지 않고 새 번호로 추가합니다.
4. **비밀 정보**: 비밀 키, 토큰, 비밀번호, 개인 일정·메모, 개인 이메일을 저장소·커밋·로그·테스트 자료·문제 보고 파일에 넣지 않습니다. 테스트에는 만든 가짜 자료만 씁니다. 공개용 publishable key만 `config.js`에 둘 수 있습니다.
5. **테스트 먼저**: 고치는 항목마다 수정 전에 실패하는 테스트를 먼저 추가하고, 실패를 확인한 뒤 고칩니다.
6. **완료 조건**: 아래 [테스트 명령](#테스트-명령)의 desktop `npm test`, desktop `npm run test:renderer`, 루트 `npm test`가 모두 통과해야 합니다. 동기화 SQL을 바꾸면 `npm run test:planner-sync`도 통과해야 합니다.
7. **보고**: 끝나면 항목별로 한 것과 못 한 것(이유), 추가한 테스트와 결과, 사용자가 직접 해야 할 일, push한 브랜치와 마지막 커밋을 알립니다. 확인하지 못한 것(Windows 실기기, 운영 서버 등)은 확인하지 못했다고 적습니다.

## 배포 절차

모든 배포는 사용자가 확인하고 승인한 뒤에만 진행한다. 아래 순서를 건너뛰지 않습니다.

1. **검사**: 작업 브랜치에서 GitHub Actions의 `Build Windows planner`(원본 테스트, 실제 Electron 실행, NSIS 빌드·패키지 검사, 무인 설치 후 실행, 다음 버전으로의 실제 업데이트·자료 보존, 앱 열기 링크 등록·삭제)와 `Test website`가 모두 통과했는지 확인합니다. 결과, 변경 내용, 확인하지 못한 항목을 사용자에게 보고합니다.
2. **사용자 승인**: 사용자가 “배포해”라고 명시할 때까지 기다립니다.
3. **버전 변경**: `desktop/package.json`과 `desktop/package-lock.json`의 버전을 함께 올리고 `desktop/CHANGES.md`·`desktop/RELEASE_NOTES.md`를 정리한 뒤 main에 병합합니다. 기존 공개 태그를 덮어쓰지 않습니다.
4. **태그**: `desktop/package.json`과 같은 `vX.Y.Z` 태그를 푸시합니다. Claude 작업 환경에서는 태그 push가 막혀 있을 수 있으므로 태그는 사용자나 Codex가 올립니다. 태그 실행에서만 `release` 작업이 설치 파일·`SHA256SUMS.txt`·`latest.yml`·blockmap·검사 기록을 Release로 공개합니다.

   ```bash
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

5. **공개 파일 크기·해시 확인**: 공개된 Release의 `MyPlanner-Setup.exe`를 내려받아 크기가 `latest.yml`의 `size`와 같고, SHA-256이 `SHA256SUMS.txt`, SHA-512(base64)가 `latest.yml`의 `sha512`와 같은지 확인합니다. CI의 `verify-release-assets`는 파일 목록만 확인하므로 이 단계는 따로 합니다.

   ```bash
   gh release download vX.Y.Z -p MyPlanner-Setup.exe -p latest.yml -p SHA256SUMS.txt -D release-check
   cd release-check && sha256sum -c SHA256SUMS.txt && stat -c %s MyPlanner-Setup.exe && grep -E 'size|sha512' latest.yml
   openssl dgst -sha512 -binary MyPlanner-Setup.exe | base64 -w0
   ```

6. **홈페이지 다운로드 버전 갱신**: 5단계가 확인된 뒤에만 `config.js`의 `desktopReleases.calendar.downloadVersion`을 새 버전으로 바꾸고 `python3 scripts/version-assets.py`로 `index.html`·`admin.html`의 캐시 키를 갱신합니다. 홈페이지의 다운로드 주소는 이 버전의 `releases/download/vX.Y.Z/MyPlanner-Setup.exe`로 만들어지므로 표시 버전과 실제 파일이 항상 같습니다. 관리자 화면에서 별도 다운로드 주소를 등록했다면 그 주소가 우선합니다.

## 폴더 구조

| 위치 | 내용 |
| --- | --- |
| `index.html`, `app.js`, `backend.js`, `config.js`, `projects.js`, `journal.js`, `categories.js`, `style.css`, `404.html` | 공개 홈페이지. `config.js`에는 Supabase 공개 주소·publishable key와 다운로드 정보가 있습니다 |
| `admin.html`, `admin.js`, `admin.css` | 관리자 화면 |
| `scripts/` | 캐시 키 갱신(`version-assets.py`)과 정적 페이지 빌드(`build.cjs`). `build-games.cjs`는 `games/`의 웹게임 공개 파일을 `dist/games/`로 복사하고 서비스 워커 파일 목록·버전을 채웁니다 |
| `games/swipe5/` | 모바일 웹게임 **넘기는 5초 게임**(엔진 `js/engine/`, 미니게임 `js/games/` 파일 하나씩). 설명은 `games/swipe5/README.md` |
| `tests/` | 홈페이지·SQL·빌드·저장소 규칙 테스트. `tests/swipe5/`는 웹게임 단위·브라우저 검사 |
| `supabase/schema.sql`, `supabase/migrations/` | 데이터베이스 SQL. 번호 순서로 적용합니다 |
| `supabase/tests/` | 플래너 동기화 SQL 테스트(PGlite) |
| `desktop/main.js`, `preload.js`, `store.js`, `sync-service.js`, `account-service.js`, `reminders.js`, `updater.js`, `app-return.js`, `diagnostics.js` | 앱 본체(Electron 메인 프로세스) |
| `desktop/renderer/` | 앱 화면. `recurrence.js`·`goals.js`·`quickadd.js`·`holidays.js`·`sync-core.js`는 Node 테스트와 같이 쓰는 순수 모듈입니다 |
| `desktop/test/` | Node 테스트(가짜 Electron 포함) |
| `desktop/tools/` | 화면 검사(Playwright), 실제 Electron·설치·업데이트 검사, 패키지 검사 |
| `desktop/docs/` | 설계·검증 기록과 계획 문서 |
| `desktop/installer/`, `desktop/assets/` | NSIS 설치 설정과 아이콘 |
| `.github/workflows/` | `checks.yml`(홈페이지 검사), `desktop.yml`(Windows 빌드·태그 Release), `pages.yml`(홈페이지 게시) |

## 테스트 명령

루트(홈페이지·SQL):

```bash
npm ci
npm test                    # 저장소 규칙·SQL·홈페이지·브라우저·빌드·웹게임 검사
npm run test:swipe5         # 웹게임(넘기는 5초 게임)만 검사
npm run test:planner-sync   # 플래너 동기화 SQL 검사
npm run build               # 정적 페이지 빌드
```

시스템 Chromium을 쓸 때는 `CHROMIUM_EXECUTABLE=/경로/chromium npm test`로 실행합니다.

앱(`desktop/`):

```bash
cd desktop
npm ci
npm test                    # Node 테스트(Electron 실행 불필요)
npm run test:renderer       # 실제 화면 검사(Chromium 필요, CHROMIUM_EXECUTABLE 지원)
npm run test:desktop        # 실제 Electron 실행 검사(Windows CI)
npm run dist:win            # Windows 설치 파일 제작
npm run test:package        # 제작한 패키지 검사
```
