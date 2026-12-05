// 관리자 화면: 업로드 코드 확인, 계획서·댓글 숨기기, 운영 기간 바꾸기
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { TYPES, esc, ago, fmtDate, toast, errMsg } from './ui.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById('app');
let tab = 'projects';

async function start() {
  const { data } = await sb.auth.getSession();
  if (!data.session) return showLogin();
  const ok = await sb.rpc('is_admin');
  if (!ok.data) {
    app.innerHTML = '<section class="empty"><h2>관리자로 등록되지 않은 계정이에요</h2><p>README의 "관리자 등록" 단계를 확인해 주세요.</p></section>';
    document.getElementById('logout').hidden = false;
    return;
  }
  document.getElementById('logout').hidden = false;
  draw();
}

document.getElementById('logout').onclick = async () => { await sb.auth.signOut(); location.reload(); };

function showLogin() {
  app.innerHTML = `
    <form class="panel login" id="lf" novalidate>
      <h1>관리자 로그인</h1>
      <div class="pl-field"><label class="pl-field__label" for="em">이메일</label><input class="pl-input" id="em" type="email" autocomplete="username"></div>
      <div class="pl-field"><label class="pl-field__label" for="pw">비밀번호</label><input class="pl-input" id="pw" type="password" autocomplete="current-password"></div>
      <span class="pl-field__error" id="le" hidden></span>
      <button class="pl-btn pl-btn--primary" type="submit">로그인</button>
    </form>`;
  app.querySelector('#lf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.signInWithPassword({ email: app.querySelector('#em').value.trim(), password: app.querySelector('#pw').value });
    if (error) { const le = app.querySelector('#le'); le.textContent = '이메일이나 비밀번호가 맞지 않아요.'; le.hidden = false; return; }
    start();
  };
}

async function draw() {
  const s = await sb.from('settings').select('open_from,open_to').eq('id', 1).single();
  if (s.data) document.getElementById('period').textContent = `${fmtDate(s.data.open_from)} ~ ${fmtDate(s.data.open_to)}`;
  app.innerHTML = `
    <div class="tabs" role="tablist">
      ${[['projects', '프로젝트·코드'], ['comments', '댓글'], ['settings', '운영 설정']].map(([k, v]) =>
        `<button class="pl-chip" role="tab" aria-selected="${tab === k}" aria-pressed="${tab === k}" data-tab="${k}">${v}</button>`).join('')}
    </div>
    <div class="panel" id="panel"><p class="loading">불러오는 중</p></div>`;
  app.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { tab = b.dataset.tab; draw(); }; });
  const panel = app.querySelector('#panel');
  try {
    if (tab === 'projects') await drawProjects(panel);
    if (tab === 'comments') await drawComments(panel);
    if (tab === 'settings') await drawSettings(panel, s.data);
  } catch (ex) { panel.innerHTML = `<p class="loading">${esc(errMsg(ex))}</p>`; }
}

const sw = (kind, id, hidden) => `
  <label class="pl-switch"><input type="checkbox" data-kind="${kind}" data-id="${id}" ${hidden ? 'checked' : ''}>
  <span class="pl-switch__track"></span><span>${hidden ? '숨김' : '보임'}</span></label>`;

function bindSwitches(panel) {
  panel.querySelectorAll('.pl-switch input').forEach((inp) => {
    inp.onchange = async () => {
      const { error } = await sb.rpc('admin_set_hidden', { p_kind: inp.dataset.kind, p_id: inp.dataset.id, p_hidden: inp.checked });
      if (error) { toast(errMsg(error)); inp.checked = !inp.checked; return; }
      inp.parentElement.lastElementChild.textContent = inp.checked ? '숨김' : '보임';
      toast(inp.checked ? '숨겼어요.' : '다시 보이게 했어요.');
    };
  });
}

async function drawProjects(panel) {
  const { data, error } = await sb.rpc('admin_projects');
  if (error) throw error;
  const done = data.filter((p) => p.submitted_at).length;
  panel.innerHTML = `
    <p style="margin:0;padding:var(--space-4) var(--space-5);font-weight:800">업로드 코드 ${data.length}개 · 올린 팀 ${done}개 · 숨김 스위치를 켜면 전시관에서 사라져요.</p>
    <table>
      <thead><tr><th>센터</th><th>업로드 코드</th><th>팀명</th><th>유형</th><th>올린 때</th><th>공감</th><th>댓글</th><th>전시관</th></tr></thead>
      <tbody>${data.map((p) => `<tr>
        <td>${esc(p.center_name)}</td><td class="code">${esc(p.code)}</td>
        <td>${p.team_name ? esc(p.team_name) : '<span class="muted">아직 안 올림</span>'}</td>
        <td>${p.type ? TYPES[p.type] : '-'}</td>
        <td class="muted">${p.submitted_at ? ago(p.submitted_at) : '-'}</td>
        <td>${p.cheer_count}</td><td>${p.comment_count}</td>
        <td>${p.submitted_at ? sw('project', p.id, p.hidden) : ''}</td></tr>`).join('')}</tbody>
    </table>`;
  bindSwitches(panel);
}

async function drawComments(panel) {
  const { data, error } = await sb.rpc('admin_comments');
  if (error) throw error;
  panel.innerHTML = data.length ? `
    <table>
      <thead><tr><th>시각</th><th>계획서</th><th>쓴 사람</th><th>내용</th><th>전시관</th></tr></thead>
      <tbody>${data.map((c) => `<tr>
        <td class="muted" style="white-space:nowrap">${ago(c.created_at)}</td><td>${esc(c.team_name)}</td>
        <td>${esc(c.author)}</td><td class="body">${esc(c.body)}</td><td>${sw('comment', c.id, c.hidden)}</td></tr>`).join('')}</tbody>
    </table>` : '<p class="loading">아직 댓글이 없어요.</p>';
  bindSwitches(panel);
}

async function drawSettings(panel, s) {
  const { data: centers } = await sb.from('centers').select('id,name').order('sort');
  panel.innerHTML = `
    <form class="form-row" id="pf" novalidate>
      <div class="pl-field"><label class="pl-field__label" for="from">시작하는 날</label><input class="pl-input" type="date" id="from" value="${s ? s.open_from : ''}"></div>
      <div class="pl-field"><label class="pl-field__label" for="to">끝나는 날</label><input class="pl-input" type="date" id="to" value="${s ? s.open_to : ''}"></div>
      <button class="pl-btn pl-btn--primary" type="submit">운영 기간 저장</button>
      <span class="pl-field__hint" style="width:100%">기간 밖에는 구경만 되고, 올리기·댓글·공감은 막혀요.</span>
    </form>
    <form class="form-row" id="cf" novalidate style="border-top:var(--border-hair) solid var(--ink)">
      <div class="pl-field" style="width:300px"><label class="pl-field__label" for="ctr">센터</label>
        <select class="pl-select" id="ctr">${centers.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
      <button class="pl-btn pl-btn--secondary" type="submit">업로드 코드 하나 더 만들기</button>
      <span class="pl-field__hint" style="width:100%">팀이 늘어났을 때 써요. 새 코드는 [프로젝트·코드] 탭에 나와요.</span>
    </form>`;
  panel.querySelector('#pf').onsubmit = async (e) => {
    e.preventDefault();
    const { error } = await sb.rpc('admin_set_period', { p_from: panel.querySelector('#from').value, p_to: panel.querySelector('#to').value });
    if (error) return toast(errMsg(error));
    toast('운영 기간을 저장했어요.'); draw();
  };
  panel.querySelector('#cf').onsubmit = async (e) => {
    e.preventDefault();
    const { data, error } = await sb.rpc('admin_add_code', { p_center: Number(panel.querySelector('#ctr').value) });
    if (error) return toast(errMsg(error));
    toast(`새 코드 ${data} 를 만들었어요.`);
  };
}

start();
