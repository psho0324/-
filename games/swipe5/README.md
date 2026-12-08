# 넘기는 5초 게임

쇼츠처럼 카드가 아래에서 위로 넘어가며, 한 단어 지시(예: "잘라!")를 보고 1~3초 안에 한 번 판단하는 모바일 웹게임입니다. 프레임워크 없이 HTML·CSS·JavaScript(ES 모듈)로 만들었습니다.

- 주소(배포 후): `https://psho0324.github.io/-/games/swipe5/`
- 배포 규칙은 저장소 맨 위 [AGENTS.md](../../AGENTS.md)를 따릅니다.

## 규칙

- 목숨 3개, 성공 +1점, 실패 목숨 −1. 순서는 무작위(21개를 한 바퀴씩 섞어 돎).
- 5판마다 속도 단계가 오르고(1~6단계), 제한 시간이 줄고 판정이 엄격해집니다. 숫자는 `js/engine/modes.js`에서 바꿉니다.
- **6단계 뒤에도 끝나지 않습니다(배속)**: 5판마다 게임 시계가 0.1배씩 빨라지고(1.1배, 1.2배…), 화면의 속도 숫자는 7, 8, 9…로 오릅니다. 빨라질 때 "빨라진다!" 알림과 함께 효과음도 조금씩 높아집니다.
  - 공이 떨어지는 속도·제한 시간·누르는 시간 등 모든 게임 시간이 같은 배수로 빨라집니다(`js/engine/speed.js`의 배속 시계). 카드 넘김·지시 단어는 덜 빨라져 읽을 틈은 남깁니다.
  - 게임마다 사람이 공정하게 깰 수 있는 최고 배속(`speedCap`)이 있습니다. 그 배속을 넘게 되면 그 게임은 도전에서 빠집니다("졸업" 알림).
  - 남은 게임이 8개보다 적어지게 되면 더 빨라지지 않고 그 배속에 머뭅니다("최고 속도!", 화면 숫자 MAX). 게임오버 화면에 이번 판 최고 속도가 나옵니다.
- 개별 게임(예전 이름 "연습")은 고른 미니게임 하나만, 세 판마다 어려워지고 6단계 뒤에는 세 판마다 빨라져 그 게임의 최고 배속에서 머뭅니다. 게임별 최고 기록을 기기에 저장합니다(예전 연습 기록도 그대로 이어짐).
- 게임오버 화면은 아무 곳이나 탭하면 바로 다시 시작합니다(실수 방지로 0.6초 뒤부터).

## 폴더

| 위치 | 내용 |
| --- | --- |
| `index.html`, `css/app.css`, `js/main.js` | 화면 틀(처음·개별 게임 목록·설정·게임·게임오버)과 버튼 연결 |
| `js/engine/` | 공통 엔진. 진행(`progress`)·타이머(`timer`)·판정(`judge`)·전환(`transition`)·흐름(`runner`)·미니게임 도구(`context`)·효과음(`sound`)·진동(`haptics`)·저장(`storage`)·난이도(`difficulty`)·모드(`modes`)·결과 문구(`result`) |
| `js/games/` | 미니게임 21개(파일 하나에 하나)와 목록 `index.js` |
| `js/lib/geometry.js` | 넓이·각도·원 정확도 같은 순수 계산 |
| `manifest.webmanifest`, `sw.js`, `icons/` | 홈 화면 설치(PWA)와 오프라인 실행 |
| `templates/minigame.js` | 새 미니게임 틀(배포하지 않음) |
| `tools/make-icons.cjs` | `icons/icon.svg`로 PNG 아이콘 만들기(배포하지 않음) |

`package.json`, `README.md`, `templates/`, `tools/`는 배포에서 빠집니다(`scripts/build-games.cjs`).

## 새 미니게임 추가

1. `templates/minigame.js`를 `js/games/<id>.js`로 복사합니다.
2. `id`·`word`(6자 이하)·`hint`(24자 이하)·`type`(tap/press/drag/swipe)·`time`(1단계·최고 단계 제한 시간, 최대 5초)을 정하고 `start(ctx)`를 채웁니다. `speedCap`(사람이 깰 수 있는 최고 배속, 1~2.5, 기본 2.5)은 사람 흉내 봇으로 재서 정합니다.
3. `js/games/index.js`에 import 한 줄과 목록 한 칸을 추가합니다.
4. 테스트: `tests/swipe5/`에 성공·실패 검사를 넣고, 브라우저 검사용 조작을 `tests/swipe5/helpers/solvers.mjs`에 추가합니다.

지켜야 할 약속(자동 검사함):

- `window`·`document`·`setTimeout`·`Math.random` 등을 직접 쓰지 않고 `ctx` 도구를 씁니다. 그래야 판정 순간 입력·타이머가 자동으로 멈추고, 같은 씨앗이면 같은 문제가 나옵니다.
- CSS는 `.game--<id>` 안에서만, `@keyframes` 이름은 `<id>-`로 시작합니다.
- 어느 단계에서든 오류 없이 시작하고, 시간이 다 되면 판정이 나야 합니다.

자주 쓰는 `ctx` 도구: `ctx.win('문구')`, `ctx.lose('문구')`, `ctx.tune(쉬움, 어려움)`, `ctx.byLevel([...])`, `ctx.onTap`, `ctx.onPress`/`onRelease`(손가락 하나 또는 스페이스바), `ctx.onDrag`, `ctx.onSwipe`(방향키 포함), `ctx.onKey`/`onKeyUp`(키 누르기·떼기), `ctx.after`, `ctx.frame`, `ctx.scene()`(SVG), `ctx.canvas()`, `ctx.color('--good')`, `ctx.random`·`pick`·`shuffle`, `ctx.expose()`(테스트용 상태). 자세한 설명은 `js/engine/context.js`에 있습니다.

## 확인용 주소

- `?game=cut&level=3&seed=7`: 그 게임을 개별 게임으로 바로 시작(단계 1~6, 씨앗이 같으면 같은 문제)
- `?game=cut&speed=1.5`: 6단계·1.5배에서 바로 시작(그 게임의 최고 배속과 상관없이 빠르기 확인용, 최대 2.5배)
- `?test`: 테스트용 상태를 `window.__swipe5`로 보여 줍니다(일반 주소에서는 숨김)

## 테스트

저장소 맨 위에서:

```bash
npm run test:swipe5    # 엔진·미니게임 단위 검사 + 실제 브라우저 플레이·오프라인 검사
```

`npm test`에도 포함되어 있습니다. 브라우저 검사는 배포 빌드와 같은 파일을 `/-/games/swipe5/` 주소로 띄우고, Playwright의 가짜 시계로 시간을 빨리 감아 21개 게임을 실제로 이기고 져 봅니다.

## 휴대폰에서 확인하기

- **배포 전(같은 와이파이)**: PC에서 저장소 맨 위에서 `npm start` → 휴대폰 브라우저로 `http://<PC의 IP 주소>:3000/games/swipe5/`. 게임·소리·진동은 확인할 수 있지만, 홈 화면 설치와 오프라인 실행은 HTTPS가 필요해 배포 뒤에 확인합니다.
- **배포 후**: `https://psho0324.github.io/-/games/swipe5/`를 열고 홈 화면에 추가 → 비행기 모드에서도 열리는지 확인합니다.

## 나중에 붙일 것(구조만 준비)

- **오늘의 도전**: `modes.js`의 `dateSeed()`로 날짜를 씨앗으로 쓰면 모두 같은 순서·같은 문제가 나옵니다(runner의 `seed`). 하루 한 번 제한은 `storage.js`에 날짜를 기록하면 됩니다.
- **결과 카드 복사·공유**: `result.js`의 `shareText()`가 점수·단계·🟩🟥 기록 글을 만듭니다. 게임오버 화면에 버튼을 붙여 `navigator.share` 또는 클립보드에 넣으면 됩니다.
