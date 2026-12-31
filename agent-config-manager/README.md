# Agent Config Manager

oh-my-opencode(OpenCode 플러그인), oh-my-openagent, Claude Code, pi의 설정 파일을 macOS 앱 화면에서 보고 고치는 도구입니다. 기획: [docs/SPEC.md](docs/SPEC.md)

- **oh-my-opencode**
  - `~/.config/opencode/oh-my-opencode.json[c]`를 바로 편집합니다(주석 보존). 프로젝트의 `.opencode/` 파일도 편집합니다
  - 에이전트·카테고리를 표로 보여 줍니다: 한 줄에 하나씩 모델·추론·온도·켜기/끄기를 고치고, `자세히`로 나머지 항목을 엽니다. 모델 ID가 provider/model 형식이 아니거나 같은 파일의 다른 모델과 거의 같으면 호박색 테두리로 알려 줍니다(저장은 막지 않음)
  - 끌 훅·MCP·에이전트·스킬을 체크박스로 고릅니다. 훅처럼 긴 목록은 꺼진 것만 보이고 필요할 때 펼쳐 검색합니다
  - **5.x로 옮기기**: oh-my-openagent의 `~/.omo/omo.jsonc` `[opencode]` 블록으로 옮깁니다. 옮길 것·이미 있어 그대로 두는 것·옮기지 않는 것을 미리 보여 준 뒤 저장합니다. 업스트림 규칙을 따르고, 원래 파일은 건드리지 않습니다 ([기획서 4.1절](docs/SPEC.md))
- **주요 설정**: 도구마다 자주 바꾸는 항목(모델, 권한, 환경 변수, 에이전트별 모델 등)을 한국어 이름으로 모았습니다. 값이 있는 설정은 파란 줄과 "설정됨"으로 표시하고, 영어 스키마 설명은 `?`를 눌러야 펼칩니다
- **전체 설정**: 각 도구의 공식 JSON 스키마로 모든 키의 입력 화면을 자동으로 만들고, 검색할 수 있습니다
- **원본**: JSON/JSONC 원문, CLAUDE.md·AGENTS.md를 직접 편집합니다
- **추가·변경·삭제**
  - `+ 설정 추가` (⌘K): 모든 설정(중첩 키, Claude 환경 변수 포함)을 검색해 바로 추가합니다(주요 설정은 한글 라벨로도 검색). 이미 있는 설정이면 그 위치로 이동합니다. 이미 설정된 항목은 이름(agents.oracle 등)이나 현재 값(opus 등)으로도 찾으며 값이 함께 보입니다(비밀 값은 검색·표시하지 않음)
  - 에이전트·카테고리 표: 모델 오타 의심 시 칸 아래 텍스트와 "적용" 버튼, 표 위 "모델 일괄 바꾸기"(같은 모델을 쓰는 행만, ⌘Z 한 번으로 되돌림)
  - 단축키: ⌘/Ctrl+S는 저장 확인창(변경 내용)을 엽니다. 바로 저장하지 않으며, 확인창에서는 '취소'에 포커스가 있고 Esc로 닫습니다. ⌘/Ctrl+1·2·3은 상단 탭(주요·전체·원본)을 차례로 고릅니다. 탭 줄에서는 ←/→/Home/End로 탭을 옮깁니다(선택된 탭만 Tab 정지점). 원본 편집기에서 Tab은 공백 두 칸이고, Esc를 누른 뒤 Tab/Shift+Tab으로 편집기를 벗어납니다. 사이드바에서는 ↑/↓/Home/End로 파일 사이 포커스를 옮기고(열려면 Enter, 저장 안 한 편집 확인은 그대로), Tab 정지점은 열린 파일 하나입니다. 입력칸에 쓰던 값은 ⌘/Ctrl+S·1·2·3을 누르면 먼저 반영됩니다. 버튼 툴팁의 단축키는 플랫폼에 맞게 ⌘ 또는 Ctrl로 표시합니다. 대화상자가 열려 있는 동안 단축키는 동작하지 않고, Tab 키는 대화상자 안에서만 돌며 닫으면 열기 전 위치로 포커스가 돌아갑니다
  - 각 항목의 `기본값으로`로 키를 파일에서 지우고, 비어 있는 그룹은 `추가`로 만듭니다
  - 키-값 항목(MCP 서버, 프로바이더, 에이전트, 환경 변수 등)은 `이름 바꾸기`(위치·주석 유지)와 `복제`를 할 수 있습니다
  - 목록 항목은 눌러서 바로 고치고, ↑↓로 순서를 바꾸고, 여러 줄을 붙여넣어 한 번에 추가합니다
  - 템플릿으로 추가: MCP 서버(filesystem, playwright, context7 등), pi 프로바이더(Ollama, LM Studio, OpenRouter), omo 에이전트·카테고리
  - Claude Code 권한 규칙 도우미: 도구를 고르고 대상을 입력하면 `Bash(npm run test *)` 형식으로 만들어 줍니다
  - 실행 취소·다시 실행 (⌘Z / ⇧⌘Z, 최근 200단계), 변경 모두 버리기
- **안전한 저장**
  - 바꾼 키만 고칩니다(주석·키 순서·모르는 키 보존)
  - 저장 전에 바뀌는 줄을 보여 줍니다
  - 기존 파일을 덮어쓸 때마다 자동으로 백업하고, 백업으로 되돌릴 수 있습니다
  - Claude Code·pi 설정 화면의 최상위 항목 옆에 "사용자: opus"처럼 같은 키가 다른 범위(사용자·프로젝트·로컬·관리형) 파일에도 있는지 읽기 전용 칩으로 보여 줍니다. 어느 쪽이 적용되는지는 단정하지 않으며, 비밀 값·객체·목록 내용은 펼치지 않습니다
  - 프로젝트를 고르면 사이드바에 읽기 전용 점검 결과를 보여 줍니다: 문법 오류가 있는 프로젝트 파일(배지 "문법 오류"와 이동 링크), CLAUDE.md와 .claude/CLAUDE.md가 둘 다 있는 경우. 파일 내용은 화면으로 보내지 않고 자동 생성도 하지 않습니다. 관리형 설정 경로는 macOS만 알려져 있어 다른 OS에서는 확인하지 못했다고 안내합니다
  - 프로젝트를 고르면 폴더가 있는지·쓸 수 있는지 한 줄로 보여 주고, 없는 파일을 처음 저장할 때는 확인창 위에 "새 파일을 만듭니다" 안내를 보여 줍니다. 프로젝트 폴더가 없으면 폴더를 새로 만들지 않고 저장을 거부합니다
  - 백업 목록의 "현재와 비교"로 현재 파일과의 줄 차이를 보고(읽기 전용) 그 자리에서 되돌릴 수 있습니다
  - 불러온 뒤 다른 프로그램이 파일을 바꿨으면 저장하지 않습니다
  - 문법이 틀리면 저장하지 않습니다
- API 키·토큰처럼 보이는 값은 가려서 보여 줍니다

## 설치 (미리 빌드한 앱)

1. Apple Silicon(M1 이후)은 `AgentConfigManager-mac-arm64.tar.gz`, Intel Mac은 `-x64`를 받아 압축을 풉니다.
2. `Agent Config Manager.app`을 `/Applications`로 옮깁니다.
3. 서명되지 않은 앱이라 처음 한 번은 터미널에서 아래 두 명령을 **순서대로** 실행해야 열립니다. Linux에서 패키징하면서 원래 서명이 깨졌기 때문에, Apple Silicon에서는 두 번째 명령(임시 서명)까지 꼭 필요합니다.
   ```bash
   xattr -cr "/Applications/Agent Config Manager.app"
   codesign --force --deep -s - "/Applications/Agent Config Manager.app"
   ```

## Mac에서 직접 빌드

Mac에서 직접 빌드하면 위의 두 명령이 필요 없습니다.

```bash
npm install
npm start              # 개발 실행
npm run package:mac    # out/ 에 arm64·x64 .app 생성 (arm64만: npm run build && node scripts/package-mac.mjs arm64)
npm test               # 단위·렌더링 테스트
```

## 화면 자동 점검 (Linux·macOS)

실제 앱을 화면 없이 띄워 가짜 홈 폴더(`tests/fixtures/home` 복사본)로 스크린샷을 찍습니다. 진짜 설정 파일은 건드리지 않습니다.

```bash
npm run shots -- --out /tmp/shots   # 빌드 후 기본 순서로 11장
```

Linux에서는 Chromium 공유 라이브러리가 필요합니다. 설치 방법은 `scripts/shots.mjs` 맨 위 주석에 있습니다. 매일 2회 이 화면을 보고 서브 에이전트들이 평가·개선하는 루틴이 돌아갑니다: [docs/IMPROVEMENT-ROUTINE.md](docs/IMPROVEMENT-ROUTINE.md), 기록은 [docs/IMPROVEMENTS.md](docs/IMPROVEMENTS.md).

## 구조

```
electron/
  main.ts            창, IPC (파일 ID로만 읽고 씀, 프로젝트 폴더는 네이티브 대화상자로만 선택)
  preload.ts         window.acm 브리지
  core/registry.ts   지원 파일 목록과 경로 결정 (사용자·프로젝트·관리형·구버전, XDG_CONFIG_HOME)
  core/fileops.ts    읽기, 충돌 감지, 백업(파일당 30개), 문법 검사, 원자적 쓰기, 백업 복원
src/
  lib/schema.ts      JSON Schema → 입력 위젯 결정 ($ref, anyOf, enum, map, 객체 목록)
  lib/jsonc.ts       jsonc-parser로 바꾼 키만 수정, 줄 단위 비교, 비밀값 판별
  lib/curated.ts     "주요 설정" 탭 항목과 한국어 이름
  lib/omoc.ts        oh-my-opencode 에이전트·카테고리 역할, 훅·MCP·스킬 이름, 키 한국어 이름
  lib/migrate.ts     oh-my-opencode → omo.jsonc 옮기기 (업스트림 규칙, 덮어쓰지 않음)
  components/        Field(재귀 입력), AgentTable(에이전트 표), MigrateDialog, TargetView(탭·저장·백업)
schemas/             각 도구의 공식 스키마 사본 (2026-12-15 받음)
```

## 스키마 갱신

도구가 새 설정을 추가하면 스키마만 다시 받으면 됩니다. 스키마에 없는 키도 "스키마에 없는 키" 칸에 보이고 그대로 보존됩니다.

```bash
curl -L -o schemas/claude-settings.schema.json https://json.schemastore.org/claude-code-settings.json
curl -L -o schemas/omo.schema.json https://raw.githubusercontent.com/code-yeongyu/oh-my-openagent/dev/assets/omo.schema.json
# oh-my-opencode는 마지막 4.x 릴리스(v4.19.4) 스키마를 씁니다
curl -L -o schemas/oh-my-opencode.schema.json https://raw.githubusercontent.com/code-yeongyu/oh-my-openagent/v4.19.4/assets/oh-my-opencode.schema.json
curl -L -o schemas/pi-settings.schema.json https://pi.dev/schemas/settings.schema.json
curl -L -o schemas/pi-models.schema.json https://pi.dev/schemas/models.schema.json
```

## 알려진 제한

- `~/.claude.json`은 Claude Code가 계속 다시 쓰는 파일이라 읽기만 합니다. MCP 서버 목록만 보여 줍니다.
- oh-my-opencode의 훅·스킬 이름 목록은 v4.19.4, omo.jsonc는 2026-12 업스트림 dev 기준입니다. 목록에 없는 이름도 그대로 보이고 지울 수 있습니다.
- pi의 `auth.json`은 형식이 공개되지 않았고 인증 정보가 들어 있어 다루지 않습니다.
- `PI_CODING_AGENT_DIR`처럼 셸에서 설정 위치를 바꾼 경우는 따르지 않습니다. Finder에서 실행한 앱은 셸 환경 변수를 받지 못하기 때문입니다.
- 다른 범위 값은 칩으로만 보여 주고, 사용자와 프로젝트 설정을 합친 "실제 적용값" 보기는 다음 버전 후보입니다(SPEC 8절).
