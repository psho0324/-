@AGENTS.md

# CLAUDE.md — 떠돌이의 작업실 작업 지침

이 저장소에서 작업하는 Claude가 매번 처음에 읽는 지침입니다. 자세한 내용은 README.md, SETUP.md, desktop/README.md가 기준이며, 이 파일은 그 문서들의 요약과 작업 규칙입니다.

## 저장소 구성

- **홈페이지(루트)**: GitHub Pages 정적 사이트 + Supabase. `index.html`·`app.js`(공개 화면), `admin.html`·`admin.js`(관리자), `backend.js`(Supabase 호출), `config.js`(공개 설정).
- **내 플래너(`desktop/`)**: Windows용 Electron 앱(순수 JavaScript, 프레임워크 없음). 일정·할 일·목표 관리, 자동 업데이트, 계정 동기화.
- **웹게임(`games/swipe5/`)**: 모바일 웹게임 "넘기는 5초 게임"(프레임워크 없음, 엔진과 미니게임 파일 분리). 빌드 때 `scripts/build-games.cjs`가 `dist/games/`로 복사. 설명은 `games/swipe5/README.md`.
- **DB(`supabase/`)**: `schema.sql`과 `migrations/002~004`. 004는 플래너 동기화용.
- **CI(`.github/workflows/`)**: `checks.yml`(홈페이지 테스트·빌드), `desktop.yml`(플래너 Windows 빌드·설치 검사), `pages.yml`(Pages 배포).

## 명령어

홈페이지(저장소 루트, Node 22 이상, Python 3):

```sh
npm ci
npx playwright install chromium
npm test        # DB·저장 함수·브라우저·빌드·웹게임 테스트
npm run test:swipe5    # 웹게임만
npm run build   # dist/ 생성
npm run test:planner-sync
```

플래너(`desktop/` 폴더에서):

```sh
npm ci
npm test               # Node 단위 테스트, Electron 실행 불필요
npm run test:renderer  # 화면 회귀 검사(Chromium 필요)
```

- `test:desktop`, `dist:win`, `test:package`는 Windows가 필요합니다. 클라우드(Linux)에서는 실행하지 않고, PR을 올려 Windows CI 결과로 확인합니다.
- 의존성을 바꾸지 않을 때는 `npm ci`만 사용하고 `package-lock.json`을 재생성하지 않습니다.
- 코드 형식은 `.prettierrc.json`(작은따옴표, 줄 길이 100)을 따릅니다.

## 절대 규칙

1. **배포는 사용자가 "배포해"라고 말한 뒤에만 합니다.** 검사 통과나 수정 요청은 승인이 아닙니다. main 병합, 버전 올리기, 태그 푸시, Release 공개, 홈페이지 다운로드 버전 변경, Pages 수동 배포 모두 포함합니다. 상세 기준: `desktop/docs/auto-update.md`의 "이후 버전 배포 기준".
2. **작업은 항상 새 브랜치에서 하고 PR로 올립니다.** main에 직접 푸시하지 않습니다.
3. **운영 Supabase에는 직접 손대지 않습니다.** SQL은 파일로 작성하고, 실행은 사용자가 SQL Editor에서 합니다. 마이그레이션은 번호 순서를 지키고 기존 자료를 보존해야 합니다.
4. **비밀 정보를 코드·커밋·채팅에 넣지 않습니다.** `config.js`에는 공개용 Project URL과 Publishable key만 둡니다. Secret key, service_role key, DB 비밀번호, OAuth 시크릿은 사용하지 않고 요청하지도 않습니다.
5. **사용자 데이터를 지키는 것이 최우선입니다.** 플래너의 저장 형식·저장 경로·백업 위치를 바꿀 때는 기존 데이터 이관과 복구 경로를 먼저 설계하고 테스트로 증명합니다.
6. `projects.js`, `journal.js`는 예시용입니다. 운영 내용은 관리자 화면에서 바꾸며, 이 파일을 고쳐도 운영 DB는 바뀌지 않습니다.
7. 기존 테스트는 지우거나 약하게 만들지 않습니다. 기능을 고치면 그에 맞는 테스트를 추가합니다.

## 작업 방식

- 이 작업은 학생 과제가 아니라 실제 업무로 다룹니다. 단계별로 차근차근 진행합니다.
- 큰 변경은 먼저 계획(무엇을, 왜, 어떤 파일을)을 보여 주고 승인을 받은 뒤 시작합니다.
- 고친 뒤에는 관련 테스트를 실제로 실행하고 결과를 그대로 보고합니다. 실행하지 못한 검사는 "미확인"으로 구분해 적고, 통과했다고 쓰지 않습니다.
- 같은 방법으로 두 번 실패하면 멈추고 상황을 설명한 뒤 묻습니다.
- 사용자는 공부하면서 만드는 중입니다. 처음 나오는 개념은 한두 줄로 쉽게 설명합니다.
- 작업이 끝나면 짧게 보고합니다: 바꾼 것 / 이유 / 바뀐 파일 / 테스트 결과 / 사용자가 직접 확인할 것.

## 문서 갱신

- 플래너 변경은 `desktop/CHANGES.md`에 기록합니다. 배포가 승인된 버전은 `desktop/RELEASE_NOTES.md`도 갱신합니다.
- 실제로 검사한 것과 사용자 PC에서 확인해야 하는 것은 `desktop/VERIFICATION.md`에서 구분해 적습니다.
- 홈페이지 설정 절차가 바뀌면 `SETUP.md`를 함께 고칩니다.
