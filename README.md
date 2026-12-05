# 팔레트 프로젝트 계획서 전시관

지역아동센터 창작팀이 프로젝트 계획서를 올리고, 서로 구경하며 응원과 댓글을 남기는 웹사이트입니다.
화면은 PALETTE 디자인 시스템을 그대로 따르고, 데이터는 Supabase, 첫 응원 댓글은 Claude API가 씁니다.

## 폴더 구성

```
index.html                 전시관 (메인 목록 · 상세 팝업 · 계획서 올리기)
admin.html                 관리자 화면 (업로드 코드, 숨기기, 운영 기간)
css/                       PALETTE 디자인 토큰 · 컴포넌트 · 화면 배치
js/config.js               ← Supabase 주소와 공개 키를 넣는 곳 (여기만 고치면 됨)
js/app.js, js/ui.js        전시관 동작
js/admin.js                관리자 동작
img/palette-logo.png       로고
supabase/schema.sql        데이터베이스 설정 (한 번 실행)
supabase/functions/cheer-bot/index.ts   AI 응원봇
```

---

## 설치 순서

### 1. Supabase 새 프로젝트 만들기
1. https://supabase.com 에서 **New project** (Hiro와 다른 새 프로젝트). 지역은 `Northeast Asia (Seoul)`.
2. 만들어지면 왼쪽 메뉴 **SQL Editor** → **New query**.
3. `supabase/schema.sql` 내용 전체를 붙여넣고 **Run**.
   - 센터 12곳, 운영 기간(2026.12.01 ~ 2027.01.15), **업로드 코드 24개(센터마다 2개)**, 사진 저장소가 한꺼번에 만들어집니다.
   - 여러 번 실행해도 안전합니다.
4. 업로드 코드 목록 보기 — SQL Editor에서:
   ```sql
   select c.name as 센터, p.code as 업로드코드
   from projects p join centers c on c.id = p.center_id order by c.sort, p.code;
   ```
   이 목록을 센터 선생님들께 나눠 드리면 됩니다. (관리자 화면에서도 볼 수 있어요.)

### 2. 사이트에 Supabase 연결
1. Supabase **Project Settings → API** (또는 **API Keys**)에서
   - **Project URL**
   - **anon** 키 (또는 **publishable** 키)
2. `js/config.js` 의 두 값을 바꿔 넣습니다.
   > ⚠️ `service_role` / `secret` 키는 절대 넣지 마세요. 그 키는 응원봇 함수 안에서만 자동으로 쓰입니다.

### 3. AI 응원봇 켜기
Claude API 키가 필요합니다 (https://console.anthropic.com → API Keys).

**방법 A — 대시보드에서 (터미널 없이)**
1. Supabase 왼쪽 메뉴 **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. 이름을 `cheer-bot` 으로 하고, `supabase/functions/cheer-bot/index.ts` 내용을 붙여넣어 배포.
3. 함수 설정에서 **Verify JWT** (JWT 확인) 를 **끄기**.
4. **Edge Functions → Secrets** 에 `ANTHROPIC_API_KEY` = 발급받은 키 추가.

**방법 B — 터미널에서**
```bash
supabase login
supabase link --project-ref <프로젝트ID>
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
supabase functions deploy cheer-bot --no-verify-jwt
```

- 응원봇은 계획서를 **처음 올렸을 때 한 번만** 댓글을 남깁니다. 같은 계획서에 두 번 달리지 않아요.
- 다른 모델을 쓰고 싶으면 Secrets에 `CHEER_BOT_MODEL` 을 추가하면 됩니다 (기본값 `claude-sonnet-5-5`).

### 4. 관리자 계정 만들기
1. Supabase **Authentication → Users → Add user** 에서 이메일·비밀번호로 사용자 추가 (Auto Confirm 체크).
2. 만들어진 사용자의 **User UID** 를 복사해서 SQL Editor에서:
   ```sql
   insert into admins (user_id) values ('복사한-UID');
   ```
3. 사이트 주소 뒤에 `/admin.html` 로 들어가 로그인합니다.

### 5. GitHub Pages로 공개
1. GitHub에 새 저장소를 만들고 이 폴더의 파일을 모두 올립니다.
2. 저장소 **Settings → Pages → Branch: main / (root)** → Save.
3. 1~2분 뒤 `https://<아이디>.github.io/<저장소이름>/` 에서 열립니다.

---

## 쓰는 방법

| 누가 | 무엇을 |
| --- | --- |
| 창작팀 | [계획서 올리기] → 업로드 코드 6자리 → 팀명·팀원·유형·사진 1~2장 → 올리기. 같은 코드로 다시 들어오면 **수정 모드**로 열려요. |
| 누구나 | 카드 눌러 계획서 크게 보기, 응원(브라우저마다 1번), 댓글(센터·이름·비밀번호 4자리). 내 댓글은 비밀번호로 고치거나 지워요. |
| 관리자 | `/admin.html` — 업로드 코드 확인, 계획서·댓글 숨기기/다시 보이기, 운영 기간 바꾸기, 코드 추가 |

- **운영 기간 밖**에는 구경만 되고 올리기·댓글·응원은 자동으로 막힙니다.
- 휴대폰 사진은 올리기 전에 자동으로 줄여서(긴 변 2000px) 올라갑니다.

## 보안 메모
- 업로드 코드와 댓글 비밀번호는 데이터베이스 밖으로 읽을 수 없게 막혀 있고, 비밀번호는 암호화해서 저장합니다.
- 모든 쓰기는 정해진 함수로만 가능하며, 함수마다 코드·비밀번호·운영 기간을 확인합니다.
- 사진 저장소는 누구나 이미지를 올릴 수는 있게 열려 있습니다(5MB, JPG/PNG/WebP만). 운영이 끝나면 Supabase **Storage → plans** 의 정책 `plans upload` 를 지우면 더 이상 올릴 수 없습니다.
