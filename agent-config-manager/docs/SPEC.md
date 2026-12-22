# Agent Config Manager 기획서

AI 코딩 에이전트(oh-my-opencode, oh-my-openagent, Claude Code, pi)의 설정 파일을 macOS 앱 화면에서 보고 고치는 관리 도구입니다.

## 1. 문제

- 에이전트마다 설정 파일의 위치, 형식, 키 이름이 모두 다릅니다.
  - Claude Code: `~/.claude/settings.json` 외 3계층
  - pi: `~/.pi/agent/settings.json`, `models.json`
  - oh-my-opencode(OpenCode 플러그인 4.x): `~/.config/opencode/oh-my-opencode.json[c]`, 주석이 있는 JSONC
  - oh-my-openagent(5.x): `~/.omo/omo.jsonc`, 플러그인 설정은 `[opencode]` 블록
- 키가 수십~수백 개이고 버전마다 바뀝니다. 어떤 값이 허용되는지 알려면 문서를 찾아봐야 합니다.
- 손으로 고치다 쉼표 하나를 틀리면 에이전트가 설정을 무시하거나 실행되지 않습니다. 되돌릴 백업도 없습니다.
- 사용자 설정과 프로젝트 설정이 겹쳐서, 지금 어느 파일에 무엇이 들어 있는지 한눈에 보기 어렵습니다.

## 2. 대상 사용자

- 여러 AI 코딩 에이전트를 함께 쓰는 개발자 (1차 사용자: 본인)
- 터미널에서 JSON을 직접 고칠 수는 있지만, 허용 값을 찾고 실수를 고치는 데 시간을 쓰고 싶지 않은 사람

## 3. 핵심 기능 (v1)

| # | 기능 | 설명 |
|---|---|---|
| F1 | 도구·파일 목록 | 왼쪽 사이드바에 도구별 설정 파일을 사용자/프로젝트 범위로 나눠 보여 줍니다. 각 파일에 있음/없음, 읽기 전용 여부를 표시합니다 |
| F2 | 주요 설정 폼 | 도구별로 자주 쓰는 설정만 모은 화면입니다. 모델, 권한 모드, 허용·거부 규칙, 환경 변수, 테마 등이 들어갑니다 |
| F3 | 전체 설정 폼 | 각 도구의 공식 JSON 스키마로 모든 키의 입력 화면을 자동으로 만듭니다. 선택 목록, 토글, 숫자, 목록, 키-값, 중첩 그룹을 지원하고, 화면으로 만들기 어려운 값은 JSON 칸으로 편집합니다. 키 이름·설명 검색을 지원합니다 |
| F4 | 원본 편집 | JSONC 원문을 직접 편집합니다. 형식 오류가 있으면 저장하지 않습니다 |
| F5 | 문서 편집 | CLAUDE.md, AGENTS.md 같은 메모리·지시 파일을 편집합니다 |
| F6 | 안전한 저장 | 아래 7절에 정리했습니다 |
| F7 | 프로젝트 범위 | 폴더를 선택해 프로젝트 설정을 편집합니다. 최근 폴더 목록을 기억합니다 |
| F8 | 비밀값 가리기 | API 키, 토큰처럼 보이는 값을 기본으로 가리고, 눈 아이콘을 눌러야 보여 줍니다 |
| F9 | 설정 추가 팔레트 (⌘K) | 스키마의 모든 설정을 검색해 추가하거나 그 위치로 이동합니다. 중첩 키도 찾고, Claude Code는 문서화된 환경 변수 340여 개까지 찾습니다 |
| F9a | 저장 단축키 (⌘/Ctrl+S) | 저장 확인창만 엽니다(바로 저장하지 않음). 변경이 없거나 읽기 전용이거나 대화상자가 열려 있으면 무시합니다. 저장은 확인창에 보인 내용 그대로 씁니다 |
| F10 | 항목 편집 도구 | 키 삭제, 그룹 추가, 키-값 항목 이름 바꾸기(제자리)·복제, 목록 항목 직접 수정·순서 변경·여러 줄 붙여넣기, 객체 목록 복제·순서 변경 |
| F11 | 템플릿 | MCP 서버, pi 프로바이더, omo 에이전트·카테고리 |
| F12 | 권한 규칙 도우미 | 도구와 대상을 고르면 Claude Code 권한 규칙 문자열을 만들어 줍니다 |
| F13 | 실행 취소 | 폼 편집을 ⌘Z / ⇧⌘Z로 되돌립니다(200단계). 원본 탭에서 연속으로 타이핑한 내용은 한 단계로 묶습니다 |
| F14 | 에이전트·카테고리 표 | oh-my-opencode와 omo.jsonc의 agents·categories를 한 줄에 하나씩 보여 주고 모델·추론·온도·켜기/끄기를 바로 고칩니다. 기본 에이전트에는 역할을 한국어로 붙이고, 파일에 쓴 모델을 자동 완성으로 제안합니다 |
| F15 | 끄기 목록 | disabled_hooks·disabled_mcps·disabled_agents·disabled_skills를 업스트림 이름 목록의 체크박스로 보여 줍니다. 긴 목록은 꺼진 항목만 보이고 필요할 때 펼쳐 검색합니다. omo.jsonc 공통·[native]의 disabled_agents는 5.x 에이전트 이름을 보여 주고, 에이전트 표는 disabled_agents에 든 행에 "목록 꺼짐"을 표시합니다 |
| F16 | 5.x로 옮기기 | oh-my-opencode 설정을 omo.jsonc의 `[opencode]`로 옮깁니다. 아래 4.1절 |
| F17 | 읽기 쉬운 화면 | 이름·설명은 왼쪽, 입력은 오른쪽 두 칸 배치. 값이 있는 설정은 파란 줄과 "설정됨" 표시. 영어 스키마 설명은 한 줄로 줄이거나 ? 버튼 뒤로 숨깁니다. 마지막으로 연 파일을 기억합니다 |

## 4. 지원 파일

| 도구 | 범위 | 파일 | 처리 |
|---|---|---|---|
| Claude Code | 사용자 | `~/.claude/settings.json` | 편집 (스키마: SchemaStore claude-code-settings) |
| | 사용자 | `~/.claude/CLAUDE.md` | 문서 편집 |
| | 사용자 | `~/.claude.json` | **읽기 전용**: Claude Code가 계속 다시 쓰는 파일입니다. MCP 서버 목록만 보여 줍니다 |
| | 프로젝트 | `.claude/settings.json`, `.claude/settings.local.json` | 편집 |
| | 프로젝트 | `.mcp.json`, `CLAUDE.md`, `CLAUDE.local.md` | 편집 |
| | 관리형 | `/Library/Application Support/ClaudeCode/managed-settings.json` | 읽기 전용 |
| pi | 사용자 | `~/.pi/agent/settings.json`, `~/.pi/agent/models.json` | 편집 (스키마: pi.dev) |
| | 사용자 | `~/.pi/agent/AGENTS.md` | 문서 편집 |
| | 사용자 | `~/.pi/agent/auth.json` | **다루지 않음**: 형식이 공개되지 않았고 인증 정보가 들어 있습니다 |
| | 프로젝트 | `.pi/settings.json`, `AGENTS.md` | 편집 |
| oh-my-opencode (4.x) | 사용자 | `$OPENCODE_CONFIG_DIR`, `$XDG_CONFIG_HOME/opencode/`(없으면 `~/.config/opencode/`), OpenCode 데스크톱 앱 폴더(macOS: `~/Library/Application Support/ai.opencode.desktop[.dev]`) 순서로, 각 폴더의 `oh-my-openagent.jsonc` → `.json` → `oh-my-opencode.jsonc` → `.json` 중 처음 있는 파일. 새로 만들면 `oh-my-opencode.json` | 편집, 주석 보존 (스키마: 마지막 4.x인 v4.19.4의 oh-my-opencode.schema.json. 4.x는 모르는 키가 있으면 파일을 거부할 수 있어 5.x 스키마를 쓰지 않습니다) |
| | 프로젝트 | `.opencode/` 안의 같은 이름 | 편집 |
| oh-my-openagent (5.x) | 사용자 | `~/.omo/omo.jsonc`, 없고 `omo.json`만 있으면 그 파일 | 편집, 주석 보존 (스키마: omo.schema.json) |
| | 프로젝트 | `.omo/omo.jsonc` | 편집 |
| | 구버전 | `~/.omo/config.jsonc` | **읽기 전용 + 안내**: 초기 5.x 파일로, omo.jsonc로 옮겨진 뒤 더 이상 읽히지 않는다고 알립니다 |

### 4.1 oh-my-opencode → oh-my-openagent 옮기기

업스트림 마이그레이션(`packages/omo-opencode/src/config-migration/transform-opencode.ts`)과 같은 규칙입니다. 라이선스가 명시되어 있지 않아 코드를 복사하지 않고 규칙만 옮겨 구현했습니다(`src/lib/migrate.ts`).

- `$schema`, `_migrations`, `appliedMigrations`는 버립니다. `omo_agent`는 `sisyphus_agent`로 이름을 바꿉니다.
- 5.x `[opencode]` 블록이 같은 이름으로 받는 44개 키를 그대로 `[opencode]` 아래로 옮깁니다. `task`는 `allowedProviders`만 옮기고, 문자열 목록이 아니면 `[]`(아무 프로바이더도 허용 안 함)로 옮깁니다.
- 그 밖의 키는 "옮기지 않는 설정"으로 보여 줍니다.
- 업스트림과 다른 점: 업스트림은 `agents`·`categories`를 옮기지 않는 것으로 알려져 있습니다(이 앱의 추정이며 5.x가 무시할 수 있음). 5.x 문서가 OpenCode용 에이전트 설정을 `[opencode].agents`에 두므로, 이 앱은 기본으로 함께 옮기고 끌 수 있게 합니다.
- 덮어쓰지 않음: omo.jsonc에 이미 있는 값은 그대로 두고 목록으로 보여 줍니다. 주석과 다른 키는 보존합니다.
- 저장은 일반 저장과 같은 경로(충돌 확인, 백업, 원자적 쓰기)를 씁니다. 원래 파일은 지우거나 옮기지 않고, `_migrations` 표시도 쓰지 않습니다. 업스트림 개발 문서 기준으로 5.x가 처음 실행될 때 마이그레이션이 원래 파일을 백업 폴더로 옮길 수 있고(버전에 따라 바뀔 수 있음), 이미 들어간 값은 덮어쓰지 않습니다. 화면 안내도 같은 이유로 단정하지 않고 "할 수 있습니다"로 씁니다.
- `profiles/<이름>/` 아래의 프로필 파일은 옮기지 않습니다.

## 5. 화면 구성

```
┌──────────────┬────────────────────────────────────────────────┐
│ 범위          │  Claude Code · 사용자 설정                       │
│ ○ 사용자      │  ~/.claude/settings.json        [Finder] [백업] │
│ ● 프로젝트 ▾  │ ┌────────┬────────┬────────┐                    │
│   ~/srv/app  │ │ 주요 설정 │ 전체 설정 │ 원본    │  🔍 검색           │
│              │ └────────┴────────┴────────┘                    │
│ Claude Code  │  모델            [opus           ▾]             │
│  • 설정       │  권한 모드       [acceptEdits    ▾]             │
│  • 로컬 설정   │  허용 규칙       Bash(npm test *)  ✕  [+ 추가]   │
│  • CLAUDE.md │  환경 변수       ANTHROPIC_API_KEY ●●●●●  👁     │
│ pi           │  ...                                            │
│ omo          │                       [되돌리기] [변경 3건 저장…] │
└──────────────┴────────────────────────────────────────────────┘
```

- 저장 버튼을 누르면 바뀌는 줄을 보여 주는 비교 창이 뜨고, 확인을 눌러야 저장됩니다.
- 바꾼 항목은 점으로 표시합니다. 값을 지우면(설정 해제) 키 자체가 파일에서 빠집니다.

## 6. 기술 결정

| 결정 | 선택 | 이유 |
|---|---|---|
| 앱 형태 | Electron + React + TypeScript | Linux 서버에서 macOS `.app`을 만들고 검증할 수 있는 현실적인 방법입니다. SwiftUI는 macOS에서만 빌드되고, Tauri는 macOS용 교차 빌드가 어렵습니다 |
| 폼 생성 | 각 도구의 공식 JSON 스키마를 앱에 포함 (`schemas/`) | 손으로 만든 폼은 도구가 업데이트되면 바로 낡습니다. 스키마만 바꾸면 따라갑니다 |
| 편집 방식 | `jsonc-parser`의 `modify` + `applyEdits` | 바뀐 키만 고치므로 주석, 키 순서, 앱이 모르는 키가 그대로 남습니다 |
| 보안 | `contextIsolation` 켬, `nodeIntegration` 끔 | 화면 쪽은 파일 경로를 직접 다루지 않습니다. 메인 프로세스가 미리 정한 목록의 파일 ID로만 읽고 씁니다 |

## 7. 저장 안전장치

1. **변경 감지**: 파일을 불러올 때의 해시와 저장 직전의 해시가 다르면 저장하지 않고 다시 불러오라고 안내합니다. 에이전트가 그 사이에 파일을 고친 경우를 막기 위해서입니다.
2. **자동 백업**: 기존 파일을 덮어쓸 때마다 원본을 `~/Library/Application Support/Agent Config Manager/backups/<도구>/<파일>-<시각>`에 복사합니다. 파일당 최근 30개만 남깁니다. 백업에는 비밀 값이 들어 있을 수 있어 폴더는 0700, 파일은 0600으로 만들고, 검증한 바이트 그대로 기록합니다. 저장하지 않은 편집이 있을 때 창을 닫거나 종료하면 확인창이 먼저 뜹니다.
   - 백업 패널의 "현재와 비교"는 백업 내용을 읽기만 하며(목록에 있는 이름만 허용), 되돌리기는 기존 복원 경로(저장 시와 같은 충돌 확인·새 백업)를 그대로 탑니다. 저장하지 않은 편집이 있으면 되돌리기는 막힙니다.
3. **원자적 쓰기**: 임시 파일에 쓴 뒤 이름을 바꿔 덮어씁니다. 중간에 실패해도 원본은 깨지지 않습니다.
4. **형식 검사**: JSON/JSONC 파일은 문법 오류가 있으면 저장을 거부합니다. 스키마에 맞지 않는 값은 경고만 하고 저장은 허용합니다. 스키마가 도구 릴리스보다 늦을 수 있어서입니다.
5. **읽기 전용 파일**: 관리형 설정, `~/.claude.json`, `~/.omo/config.jsonc`는 메인 프로세스에서 쓰기를 거부합니다.

## 8. 범위 밖 (다음 버전 후보)

- 사용자와 프로젝트 설정을 합친 "실제 적용값" 보기
- `claude mcp add`/`remove` CLI를 통한 MCP 서버 추가·삭제
- 다른 도구: OpenCode(`opencode.json`), Codex(`~/.codex/config.toml`), Gemini CLI
- 설정 프로필 저장·전환, 기기 간 동기화
- 코드 서명·공증. v1은 서명되지 않은 앱이라 처음 열 때 한 번 허용해야 합니다

## 9. 검증 계획

- 단위 테스트 (Linux)
  - 주석이 보존되는지
  - 모르는 키가 남는지
  - 백업이 생기는지
  - 변경 충돌을 거부하는지
  - 잘못된 JSON 저장을 거부하는지
  - oh-my-opencode 파일을 업스트림 순서로 찾고 편집 가능한지
  - 5.x로 옮길 때 업스트림 규칙을 따르고, 기존 값과 주석을 덮어쓰지 않는지
  - 스키마에서 폼 위젯 종류가 맞게 나오는지
- 타입 검사, 화면 빌드
- macOS 패키지(`arm64`, `x64`) 생성 후 번들 구조 확인
- Linux에서 실제 Electron 앱을 화면 없이 띄워(Playwright, `--ozone-platform=headless`) 가짜 홈 폴더로 화면을 찍어 확인합니다. Mac 고유 동작(Finder, 창 꾸밈)은 Mac에서만 확인할 수 있습니다
