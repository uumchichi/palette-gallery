// AI 응원봇: 계획서가 처음 올라오면 이미지를 읽고 첫 응원 댓글을 남긴다.
// 배포: supabase functions deploy cheer-bot --no-verify-jwt
// 비밀값: supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
import { createClient } from 'npm:@supabase/supabase-js@2.45.4';

const TYPE_KO: Record<string, string> = {
  video: '영상(VIDEO)', music: '음악(MUSIC)', item: '굿즈·아이템(ITEM)',
  board: '보드게임(BOARD GAME)', digital: '디지털 게임(DIGITAL GAME)',
};

const SYSTEM = `너는 '팔레트 프로젝트 계획서 전시관'의 AI 응원봇이야.
지역아동센터 초등학생~중학생 창작팀이 올린 프로젝트 계획서 사진을 읽고, 팀에게 첫 응원 댓글을 남겨.

규칙:
- 해요체로, 친근하고 따뜻하게. 4~6문장, 350자 이내.
- 계획서에 실제로 적힌 내용(아이디어, 역할 나누기, 일정, 재료, 이야기 등)을 구체적으로 1~2가지 짚어 칭찬해.
- 더 멋져질 수 있는 작은 아이디어를 하나만, 질문이나 제안으로 부드럽게 건네. 지적하거나 평가하지 마.
- 사진 글씨를 잘 못 읽겠으면 읽은 만큼만 이야기하고 지어내지 마.
- 이모지는 문장 속에 1~2개만.
- 팀원 실명은 부르지 말고 팀 이름으로 불러.
- 댓글 본문만 써. 인사말 머리표, 따옴표, 제목은 붙이지 마.`;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  let projectId = '';
  try { projectId = (await req.json()).project_id; } catch { /* ignore */ }
  if (!/^[0-9a-f-]{36}$/.test(projectId)) return json({ error: 'bad project_id' }, 400);

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: p } = await db.from('projects')
    .select('id, team_name, type, images, members, submitted_at, hidden, centers(name)')
    .eq('id', projectId).maybeSingle();
  if (!p || !p.submitted_at || p.hidden) return json({ skipped: 'not found' });

  // 한 계획서에 응원봇 댓글은 하나만 (여러 번 불려도 안전)
  const { count } = await db.from('comments').select('id', { count: 'exact', head: true })
    .eq('project_id', projectId).eq('is_bot', true);
  if (count && count > 0) return json({ skipped: 'already' });

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ error: 'ANTHROPIC_API_KEY missing' }, 500);

  const content = [
    ...(p.images as string[]).slice(0, 2).map((url) => ({ type: 'image', source: { type: 'url', url } })),
    {
      type: 'text',
      text: `팀 이름: ${p.team_name}\n센터: ${(p as any).centers?.name ?? ''}\n창작 유형: ${TYPE_KO[p.type] ?? p.type}\n팀원 수: ${(p.members as string[]).length}명\n\n위 계획서를 읽고 첫 응원 댓글을 써 주세요.`,
    },
  ];

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: Deno.env.get('CHEER_BOT_MODEL') ?? 'claude-sonnet-5-5',
      max_tokens: 700,
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    }),
  });
  if (!res.ok) {
    console.error('anthropic error', res.status, await res.text());
    return json({ error: 'ai failed' }, 502);
  }
  const out = await res.json();
  const text = (out.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('').trim();
  if (!text) return json({ error: 'empty' }, 502);

  // 동시에 두 번 불렸을 때를 한 번 더 막는다
  const again = await db.from('comments').select('id', { count: 'exact', head: true })
    .eq('project_id', projectId).eq('is_bot', true);
  if (again.count && again.count > 0) return json({ skipped: 'already' });

  const { error } = await db.from('comments').insert({
    project_id: projectId, author_name: 'AI 응원봇', body: text.slice(0, 500), is_bot: true,
  });
  if (error) { console.error(error); return json({ error: 'insert failed' }, 500); }
  return json({ ok: true });
});
