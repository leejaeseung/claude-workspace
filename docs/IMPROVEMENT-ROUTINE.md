# 자동 고도화 루틴 절차

매일 2회(KST 05:00, 19:00) 예약 작업이 이 절차대로 Agent Config Manager의 사용성을 한 단계씩 개선합니다. 사용자는 대화에 참여하지 않습니다. 질문하지 말고 끝까지 진행하세요.

- 1차 사용자는 **oh-my-opencode(OpenCode 플러그인 4.x)를 주로 쓰는 개발자**입니다. oh-my-opencode 화면과 oh-my-openagent(5.x) 옮기기를 가장 먼저 다룹니다. 그다음이 Claude Code와 pi입니다.
- 목표는 "많이 바꾸기"가 아닙니다. **평가에서 근거가 모인 문제를 작게, 확실히** 고치는 것입니다. 한 번에 1~3건만 고칩니다.
- 기록: [IMPROVEMENTS.md](IMPROVEMENTS.md) (실행 기록 + 남은 과제)

## 0. 작업 공간 격리

- 사용자의 작업 폴더(`/srv/projects/` 아래 전부)는 읽지도 쓰지도 마세요. git 명령도 쓰지 마세요.
- 임시 폴더에 claude-workspace를 새로 받아, 그 안의 `agent-config-manager/`에서만 작업합니다. 이 폴더가 원본입니다.
- 사용자의 실제 설정 파일(`~/.config/opencode`, `~/.claude`, `~/.pi`, `~/.omo`)은 열지 마세요. 앱은 `scripts/shots.mjs`로만 띄웁니다. 이 스크립트는 `tests/fixtures/home`을 복사한 가짜 홈에서 앱을 실행합니다.
- 시작할 때 `df -h /`로 여유 공간을 확인합니다. 1.2GB보다 적으면 작업하지 말고 IMPROVEMENTS.md에 "디스크 부족으로 건너뜀"만 기록해 커밋·푸시하고 끝냅니다.
- 끝날 때(실패해도) 임시 폴더를 지웁니다. 푸시가 실패했으면 지우지 말고 경로를 남깁니다.

## 1. 준비

```bash
cd <WORK>/repo/agent-config-manager
npm ci --no-audit --no-fund || npm install --no-audit --no-fund
[ -x node_modules/electron/dist/electron ] || node node_modules/electron/install.js   # ~/.cache/electron 캐시를 씀
npm test && npm run typecheck && npm run build
```

- 기준선(테스트·타입 검사·빌드)이 실패하면, 이번 실행의 개선 대상은 그 실패를 고치는 것 하나입니다.
- 화면 찍기: `node scripts/shots.mjs --out <WORK>/shots/before`. 11장이 나오고 `errors.txt`가 비어 있어야 합니다. 문제가 있으면 내용을 기록하고, 가능하면 고칠 대상에 넣습니다.
- 필요한 화면이 기본 순서에 없으면 steps JSON을 만들어 `--steps`로 더 찍습니다. 형식은 스크립트 맨 위 주석에 있습니다.

## 2. 평가 (서브 에이전트 4명, 한 메시지에서 병렬)

Agent 도구로 아래 4명을 **동시에** 실행합니다. 각자에게 주는 것은 같습니다:
- 스크린샷 폴더 경로
- 저장소 경로
- IMPROVEMENTS.md의 "남은 과제"
- 아래 출력 형식

서로의 의견은 주지 않습니다. 모두에게 **파일을 고치거나 git·npm 명령을 쓰지 말라**고 지시하세요(읽기와 스크린샷 보기만 허용).

| 평가자 | 관점 | 해 볼 과제 (스크린샷·코드로 판단) |
|---|---|---|
| omoc-power | oh-my-opencode를 매일 고치는 사용자 | 에이전트 모델 바꾸기, 훅 끄기, 카테고리 추가, 5.x로 옮기기 |
| newcomer | 처음 보는 한국어 사용자, 각 도구를 잘 모름 | 원하는 설정 찾기, 이름·설명 이해, 저장하고 되돌리기 |
| visual-design | 가독성·위계·밀도·일관성·여백·대비 | 화면별로 눈이 먼저 가는 곳이 맞는지, 잘리거나 겹치는 곳이 있는지 |
| safety | 데이터 손실과 오해 위험 | 바뀐 기능의 코드 경로, 저장·백업·충돌·읽기 전용, 4.x/5.x 스키마 차이, 안내 문구가 사실인지 |

출력 형식(평가자마다):
1. 축별 점수 1~5: 가독성, 찾기 쉬움, 편집 효율, 안전·신뢰, oh-my-opencode 지원
2. 문제 최대 5개. 각각: 심각도(high/med/low), 근거(스크린샷 이름 또는 `파일:줄`), 구체적인 수정안, 작업량(S/M/L)
3. 지금 잘 되어 있어서 바꾸면 안 되는 것 1~3개

## 3. 고를 것 정하기

- 메인 에이전트가 4명의 결과를 표로 합칩니다: 문제 × 지적한 평가자 × 심각도.
- 어드바이저 도구가 있으면, 고르기 직전에 자문합니다.
- 고르는 규칙:
  1. high이면서 2명 이상이 지적한 것
  2. high 1명, 또는 med 2명 이상
  3. 작업량은 S·M을 우선하고, L은 최대 1건
  4. "바꾸면 안 되는 것"과 충돌하는 수정은 고르지 않습니다
- 1~3건을 고릅니다. 고르지 않은 문제는 IMPROVEMENTS.md "남은 과제"에 근거와 함께 넣거나, 이미 있으면 갱신합니다. 다음 실행은 남은 과제를 우선 후보로 봅니다.

## 4. 구현

- 작게 고칩니다. 로직을 바꾸면 테스트를 추가하거나 고칩니다.
- 기존 관례를 따릅니다:
  - 화면 문구는 한국어, 코드 주석은 영어
  - 모든 편집은 jsonc-parser를 거칩니다(주석 보존)
  - 위젯은 스키마에서 나옵니다
- 새 런타임 의존성은 꼭 필요할 때만 추가하고, 이유를 기록합니다.
- 안전장치는 약하게 만들지 않습니다: 저장 전 비교, 백업, 해시 충돌 확인, 읽기 전용 거부, 빌드 가드.
- oh-my-opencode 파일에는 v4.19.4 스키마의 키만 씁니다. 5.x 전용 키를 넣으면 4.x가 파일을 거부할 수 있습니다.
- 옮기기 규칙은 업스트림(`transform-opencode.ts`)과 같아야 합니다. 바꾸면 SPEC 4.1절도 고칩니다.
- 동작이 바뀌면 README·SPEC을 고칩니다.

## 5. 검증 (서브 에이전트 2명, 한 메시지에서 병렬)

```bash
npm test && npm run typecheck && npm run build
node scripts/shots.mjs --out <WORK>/shots/after
```

- 새 검증자 2명(평가자와 다른 새 에이전트)을 동시에 실행합니다. 각자에게 다음을 줍니다:
  - before/after 스크린샷 폴더
  - 고른 문제 목록
  - `git diff --stat`과 바뀐 파일 경로
- 둘 다 파일을 고치지 않습니다.
- 각자 답할 것:
  - 문제별로 해결 / 일부 / 안 됨
  - 새로 생긴 문제(회귀)
  - 전체적으로 나아짐 / 같음 / 나빠짐
  - 축별 점수 1~5
- 한 명이라도 "나빠짐"이거나 high 회귀를 보고하면, 그 항목을 한 번 고칩니다. 그래도 안 되면 그 항목만 되돌리고 남은 과제로 돌립니다.
- 테스트·타입 검사·빌드가 실패한 상태로는 커밋하지 않습니다.

## 6. 기록과 커밋

- IMPROVEMENTS.md 맨 위 "실행 기록"에 이번 실행을 추가합니다:
  - 날짜·시각(KST)
  - 평가 전 축별 평균 점수와 검증 후 평균 점수
  - 고른 문제와 결과(해결/일부/되돌림), 각 문제의 지적자
  - 검증자 판정
  - 남은 과제 변화
- 아무것도 고치지 못했어도 기록은 남깁니다.
- `agent-config-manager/` 아래만 커밋합니다: `git add agent-config-manager/`
- 작성자: `git -c user.name=leejaeseung -c user.email=leejaeseung@users.noreply.github.com commit ...` (전역 설정은 바꾸지 않습니다)
- 메시지 첫 줄: `agent-config-manager: YYYY-MM-DD <고친 것 요약>`. 마지막에 빈 줄 다음 `Co-Authored-By: <이 세션 모델 이름> <noreply@anthropic.com>`을 붙입니다.
- `git pull --rebase origin master` 후 `git push origin HEAD:master`. 네트워크 오류는 2s·4s·8s·16s 간격으로 최대 4회 재시도합니다. 다른 폴더의 충돌은 원격 쪽을 따릅니다.
- `git log --oneline -1 origin/master`로 푸시를 확인하고 임시 폴더를 지웁니다.

## 7. 마지막 응답 (3~7줄)

- 고친 것과 결과
- 평가 전 → 후 점수
- 가장 강한 지적 1개
- 실행한 평가자·검증자 수
- 어드바이저 사용 여부
- 커밋 해시
