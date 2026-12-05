# Microsoft Store(MSIX) 버전 계획

작성일: 2026-12-01, 수정: 2026-12-05. **계획 문서이며 코드·빌드 설정은 바꾸지 않았습니다.** 배포 여부와 순서는 [AGENTS.md](../../AGENTS.md#배포-절차)를 따릅니다.

## 검토 반영(2026-12-05)

- [로드맵](roadmap.md)의 **우선순위 5번**입니다.
- 목적은 **코드 서명이 없어 생기는 설치 경고(SmartScreen) 문제를 푸는 것**입니다. 지금 홈페이지 다운로드 창은 코드 서명이 없어 SmartScreen 경고가 뜰 수 있다고 안내합니다(`config.js`의 `unsigned: true`, `index.html`의 `download-unsigned-notice`).
- 2~4번(음력·N번째 요일, 구글 일정 읽기, 휴대폰 웹앱)과 **같이 진행해도 됩니다.** 코드와 겹치는 곳이 거의 없습니다.
  - 아래 "해야 할 일"의 1번(Partner Center 등록·이름 예약)은 코드와 무관해서 언제든 먼저 할 수 있습니다. 사용자 계정으로 하는 일이라 사용자가 직접 합니다.
  - 2번부터 코드가 바뀌므로, 시작 전에 작업 계획을 먼저 확인받습니다.

## 요약

- Store에는 **MSIX로 올리는 것**을 권장합니다. 이유는 두 가지입니다.
  - Microsoft가 서명해 주므로 지금의 미서명 SmartScreen 경고가 사라집니다(출처 4·6).
  - MSI/EXE로 올리려면 신뢰할 수 있는 인증 기관의 인증서로 직접 서명해야 합니다(출처 4·6). 지금 설치 파일은 서명이 없습니다.
- **자동 업데이트**: Store가 맡습니다. 앱 안의 electron-updater는 이미 MSIX 실행 중(`process.windowsStore`)에는 꺼집니다.
- **로그인 시 자동 시작**: 지금처럼 등록하면 동작하지 않습니다. MSIX 선언(시작 작업)으로 바꿔야 합니다.
- **앱 열기 링크**: 지금처럼 등록하면 동작하지 않습니다. MSIX 선언(프로토콜)으로 바꿔야 합니다.
- **자료 저장 위치**: 가장 큰 위험입니다.
  - MSIX 앱이 AppData에 새로 만든 파일은 앱 전용 위치에 저장되고, **앱을 제거하면 함께 지워집니다**(출처 1).
  - 그래서 Store판은 일정 파일을 AppData 밖(예: 문서 폴더)에 두고, 설치판 자료를 처음 실행할 때 명시적으로 복사해 옮기는 방식을 제안합니다.

## 지금 설치판(NSIS)과 무엇이 달라지나

| 항목 | 지금 설치판(NSIS) | Store판(MSIX) | 필요한 작업 |
| --- | --- | --- | --- |
| 서명·설치 경고 | 미서명. SmartScreen 경고가 나옴 | 인증 통과 후 Microsoft가 다시 서명함(출처 4·6) | 없음 |
| 자동 업데이트 | electron-updater가 GitHub Releases를 확인하고, 설정에서 "설치하고 다시 시작"으로 적용 | Store가 자동으로 업데이트함(출처 4) | `main.js`가 이미 `!process.windowsStore`일 때만 업데이트를 켬. 설정 화면도 `disabledReason: 'store'` 안내가 있음. Store판에는 Releases의 `latest.yml`이 필요 없음 |
| 로그인 시 자동 시작 | `app.setLoginItemSettings`가 HKCU의 Run 항목을 씀 | HKCU 쓰기는 앱 전용 위치에 복사돼 저장되므로(출처 1) Windows가 보지 못함 → 동작 안 함 | 매니페스트에 `windows.startupTask` 확장 추가. electron-builder의 `appx.addAutoLaunchExtension: true`(출처 9) |
| 앱 열기 링크 `tteodori-planner://open` | NSIS 설치 스크립트(`installer/protocol.nsh`)가 레지스트리에 등록 | MSIX 패키지는 설치 스크립트를 실행하지 않음. 레지스트리 쓰기도 앱 전용으로 감춰짐(출처 1) | 매니페스트의 `windows.protocol` 확장으로 선언. electron-builder 설정 `protocols`에 넣으면 AppX 대상이 확장을 만들어 줌(출처 10) |
| 자료 저장 위치 | `%APPDATA%\my-planner`(또는 사용자가 고른 동기화 폴더). 제거해도 남음(`deleteAppDataOnUninstall: false`) | AppData에 새로 만든 파일은 앱 전용 위치로 저장되고 제거 시 삭제됨(출처 1·2) | 기본 저장 폴더를 AppData 밖으로 옮기고, 처음 실행할 때 기존 자료를 복사(아래 "자료 옮기기") |
| 백업 폴더 | `%APPDATA%\my-planner\backups` | 앱 전용 위치 → 제거 시 삭제 | 자료 파일 옆으로 옮김 |
| 코드 서명·배포 파일 | GitHub Releases의 `MyPlanner-Setup.exe` | Partner Center에 `.appx`/`.msixupload` 제출 | identityName·publisher·publisherDisplayName을 Partner Center 값으로 설정(출처 9) |

### 자동 시작의 세부 사항

- electron-builder 26.18.0의 AppX 대상은 `addAutoLaunchExtension`을 켜면 시작 작업을 넣습니다. 이때 `Enabled="true"`와 고정 TaskId(`SlackStartup`)를 씁니다(출처 10).
- 그러면 설치 직후부터 자동 시작이 켜진 상태가 되는데, 지금 앱의 기본값(꺼짐)과 다릅니다. 사용자는 Windows 설정의 시작 앱에서 끌 수 있습니다.
- 설정 화면의 "자동 실행" 스위치로 켜고 끄려면 Windows의 StartupTask API를 부르는 모듈이 필요합니다. electron-builder 문서가 예로 드는 것은 `electron-winstore-auto-launch`입니다(출처 9).
- 이 부분은 실제 Windows에서 확인한 뒤 결정합니다.
- 고정 TaskId와 기본 켜짐을 피하려면 `appx.customExtensionsPath`로 시작 작업을 직접 선언하는 방법도 있습니다(출처 9).

### 앱 열기 링크의 세부 사항

- 앱이 링크를 알아보는 `app-return.js`의 `classifyAppLaunch`는 인자 중 링크 모양인 것을 고릅니다. NSIS의 `--` 구분자가 없어도 됩니다.
- MSIX의 프로토콜 실행이 인자를 어떤 모양으로 넘기는지는 **확인하지 못했습니다**. Store판 빌드에서 실제로 확인해야 합니다.
- 설치판과 Store판을 함께 설치하면 같은 링크를 둘 다 처리하겠다고 등록합니다. 그래서 설치판을 지운 뒤 Store판을 쓰도록 안내합니다.

## 자료 저장 위치: 왜 그대로 두면 위험한가

Microsoft 문서(출처 1)가 설명하는 Windows 10 1903 이후의 동작은 다음과 같습니다.

1. AppData에 **새로 만드는** 파일과 폴더는 사용자별·앱별 전용 위치로 저장됩니다. 화면에서는 진짜 AppData에 있는 것처럼 보입니다.
2. 파일을 열 때는 전용 위치를 먼저 보고, 없으면 진짜 AppData에서 엽니다. 진짜 위치에서 연 파일은 가상화하지 않습니다(그 파일을 직접 고칩니다).
3. 패키지를 제거하면 전용 위치에 저장된 내용이 지워집니다.

이 규칙을 지금 앱에 적용하면 이렇게 됩니다.

- 설치판을 쓰던 PC에서 Store판을 켜면 기존 `planner-data.json`은 진짜 AppData에서 열립니다(2번).
- 그런데 저장은 임시 파일을 만든 뒤 이름을 바꾸는 방식(`store.js`의 `atomicWrite`)입니다. 임시 파일은 새 파일이라 전용 위치로 가고(1번), 이름 바꾸기가 두 위치 사이에서 어떻게 되는지는 문서에 없습니다.
- 새로 만드는 백업, 오류 기록, 동기화 기록도 전용 위치에 쌓였다가 **앱을 제거하면 사라집니다**(3번).
- 쓰기 가상화를 끄는 설정(`FileSystemWriteVirtualization`)은 제한된 권한(`unvirtualizedResources`)이 필요합니다. 문서는 Microsoft와 파트너의 일부 게임용이라고 밝힙니다(출처 2·3). 그래서 일반 앱의 Store 제출에 기대지 않습니다.

그래서 Store판은 다음처럼 바꿉니다.

- 일정 파일과 백업의 기본 위치를 **문서 폴더 아래의 앱 폴더**(예: `문서\내 플래너`)로 바꿉니다. 지금도 "저장 위치 바꾸기"로 고를 수 있는 일반 폴더이고, 패키지를 제거해도 남습니다.
- 저장 위치 설정 파일(`planner-config.json`)이 제거로 사라져도 기본값이 같은 폴더를 가리키므로 자료를 다시 찾습니다.
- 동기화 상태 기록, 로그인 세션, 알림 기록은 지워져도 되는 기기별 기록입니다. 그래서 전용 위치(userData)에 둡니다. 제거 후 다시 설치하면 다시 로그인합니다.

## 지금 설치판 사용자의 자료 옮기기

자료 형식은 같습니다. 옮기는 방법만 정하면 됩니다.

### 같은 PC에서 설치판 → Store판

1. Store판이 처음 실행될 때 진짜 AppData의 `my-planner\planner-config.json`과 `planner-data.json`을 **읽기만** 해서 설치판 자료가 있는지 확인합니다. 진짜 위치의 파일은 그대로 열리므로 읽을 수 있습니다(출처 1).
   - 설정에 동기화 폴더가 있으면 그 폴더를 씁니다.
2. "설치판의 일정 N개를 가져올까요?"라고 묻고, 동의하면 자료와 최근 백업을 새 기본 폴더에 **복사**합니다.
   - 원본은 지우지 않습니다.
   - 복사 뒤에는 기존 가져오기와 같은 검사(형식 확인, 손상 시 백업으로 복구)를 거칩니다.
3. 동기화 폴더를 쓰던 사용자는 복사하지 않고 같은 동기화 폴더를 그대로 고릅니다(`useDir(…, 'existing')`).
4. 계정 동기화를 쓰던 사용자는 Store판에서 다시 로그인하면 서버 자료를 받습니다. 로그인 세션 파일은 옮기지 않습니다.
5. 끝나면 설치판을 제거하도록 안내합니다.
   - 설치판을 제거해도 자료는 남습니다(`deleteAppDataOnUninstall: false`).
   - 설치판에서 켠 자동 실행 항목은 제거하기 전에 설정에서 끄도록 안내합니다(설치판의 HKCU Run 항목).
6. 두 판을 함께 쓰면 자료가 따로 갈라집니다. 그래서 가져오기를 마친 뒤 설치판 자료 폴더에 "Store판으로 옮김" 표시를 남기고, 설치판에서 열면 알려 주는 방안을 검토합니다.

### 다른 PC에서 시작하는 사용자

설정의 "데이터 백업 → 파일로 저장"으로 만든 파일을 Store판에서 "가져오기"로 불러오면 됩니다. 이미 있는 기능입니다.

## 해야 할 일 (순서)

1. Partner Center에 개인 개발자로 등록하고 앱 이름을 예약합니다. 개인 개발자는 등록비가 없다고 안내돼 있습니다(출처 5).
2. 앱 이름 예약 후 받은 identityName·publisher·publisherDisplayName으로 electron-builder `appx` 설정을 만들고 `npm run dist:appx` 같은 별도 스크립트를 추가합니다. 지금 NSIS 설정은 그대로 둡니다.
3. Store판 전용 코드를 넣습니다. 모두 `process.windowsStore`로 구분합니다.
   - 기본 저장 폴더
   - 설치판 자료 가져오기
   - 자동 시작 토글(StartupTask)
   - 자동 업데이트 안내
4. 검사를 추가합니다.
   - 가짜 Electron으로 저장 폴더·가져오기 분기 검사(`process.windowsStore` 흉내)
   - Windows CI에서 MSIX 빌드, `Add-AppxPackage`로 설치·실행, 링크 실행, 제거 후 자료가 남는지 확인
5. Partner Center에 제출하고, 인증 결과와 실제 Windows에서의 링크·자동 시작 동작을 확인합니다.
6. 홈페이지 다운로드 창에 Store 링크를 더하는 것은 [AGENTS.md](../../AGENTS.md#배포-절차)의 승인 절차 뒤에 합니다.

## 확인하지 못한 것

- 실제 Windows에서 MSIX 패키지를 빌드·설치·실행해 보지 않았습니다. 위 동작은 문서와 electron-builder 코드로 확인한 것입니다.
- MSIX 프로토콜 실행 시 명령줄 인자 모양
- 고정 TaskId(`SlackStartup`)가 Store 인증에 문제가 되는지
- 이 작업 환경에서는 learn.microsoft.com·electron.build에 접속할 수 없었습니다. 그래서 같은 문서의 공식 원본(MicrosoftDocs GitHub 저장소)과 이 앱이 쓰는 electron-builder 26.18.0 패키지 안의 코드·설명을 읽었습니다.

## 출처

1. Microsoft Learn, [Understanding how packaged desktop apps run on Windows](https://learn.microsoft.com/windows/msix/desktop/desktop-to-uwp-behind-the-scenes): AppData 쓰기 전용 위치 저장, 읽기 순서, HKCU 복사 후 쓰기, 제거 시 삭제. 원본: [MicrosoftDocs/msix-docs](https://github.com/MicrosoftDocs/msix-docs/blob/main/msix-src/desktop/desktop-to-uwp-behind-the-scenes.md), 문서 날짜 2026-09-30
2. Microsoft Learn, [Flexible virtualization](https://learn.microsoft.com/windows/msix/desktop/flexible-virtualization): `unvirtualizedResources`, 제거 시 남는 위치 선언(Windows 11). 원본: [MicrosoftDocs/msix-docs](https://github.com/MicrosoftDocs/msix-docs/blob/main/msix-src/desktop/flexible-virtualization.md)
3. Microsoft Learn, [desktop6:FileSystemWriteVirtualization](https://learn.microsoft.com/uwp/schemas/appxpackage/uapmanifestschema/element-desktop6-filesystemwritevirtualization): 일부 게임용, 제한된 권한 필요. 원본: [MicrosoftDocs/winrt-related](https://github.com/MicrosoftDocs/winrt-related)
4. Microsoft Learn, [Get started with Microsoft Store — FAQ](https://learn.microsoft.com/windows/apps/publish/faq/get-started-with-the-microsoft-store): MSIX 자동 재서명·자동 업데이트, MSI/EXE는 직접 서명, MSIX 권장. 문서 날짜 2025-06-18
5. Microsoft Learn, [Free developer registration for individual developers](https://learn.microsoft.com/windows/apps/publish/whats-new-individual-developer): 개인 개발자 등록비 면제. 문서 날짜 2025-08-07
6. Microsoft Learn, [Code signing options for Windows app developers](https://learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options): Store MSIX 무료 서명, MSI/EXE는 Trusted Root Program 인증서 필요. 문서 날짜 2026-04-20
7. Electron, [app.setLoginItemSettings](https://www.electronjs.org/docs/latest/api/app#appsetloginitemsettingssettings-macos-windows): Windows에서는 레지스트리(앱 이름 값) 기반. 원본: [electron/electron docs/api/app.md](https://github.com/electron/electron/blob/main/docs/api/app.md)
8. Electron, [process.windowsStore](https://www.electronjs.org/docs/latest/api/process#processwindowsstore-readonly): MSIX(Store AppX 포함)로 실행 중이면 true
9. electron-builder 26.18.0 `app-builder-lib/out/options/AppXOptions.d.ts`(이 저장소의 `desktop/node_modules`): `identityName`·`publisher`·`publisherDisplayName`·`addAutoLaunchExtension`·`customExtensionsPath` 설명. 온라인 문서: [electron.build/appx](https://www.electron.build/docs/appx)
10. electron-builder 26.18.0 `app-builder-lib/out/targets/AppxTarget.js`: `protocols` → `windows.protocol`, 시작 작업 확장(`Enabled="true"`, TaskId `SlackStartup`), `runFullTrust` 권한 자동 포함
11. 이 저장소: `desktop/main.js`(업데이트를 켜는 조건), `desktop/updater.js`, `desktop/installer/protocol.nsh`, `desktop/package.json`(`deleteAppDataOnUninstall: false`), `desktop/app-return.js`
