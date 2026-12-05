// 팔레트 프로젝트 계획서 전시관 — 화면 동작
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';
import { TYPES, esc, ago, fmtDate, ICON, sheet, motif, toast, errMsg, compressImage } from './ui.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const app = document.getElementById('app');
const modalRoot = document.getElementById('modal-root');

const S = {
  centers: [], settings: null, open: true, projects: [],
  cheered: new Set(), filter: 'all', center: 'all', loaded: false,
};

// 브라우저마다 하나: 공감을 한 번만 누르게 하는 값
function clientId() {
  let id = localStorage.getItem('palette-client');
  if (!id) { id = crypto.randomUUID(); localStorage.setItem('palette-client', id); }
  return id;
}
const centerName = (id) => (S.centers.find((c) => c.id === id) || {}).name || '';
const projTitle = (p) => p.project_name || p.team_name;
const whoLine = (p) => [centerName(p.center_id), p.project_name ? p.team_name : ''].filter(Boolean).join(' · ');

// ---------------------------------------------------------------- 데이터
async function loadBase() {
  const [c, s, o, mine] = await Promise.all([
    sb.from('centers').select('id,name,sort').order('sort'),
    sb.from('settings').select('open_from,open_to').eq('id', 1).single(),
    sb.rpc('is_open'),
    sb.rpc('my_cheers', { p_client: clientId() }),
  ]);
  if (c.error) throw c.error;
  S.centers = c.data;
  S.settings = s.data;
  S.open = o.data !== false;
  S.cheered = new Set((mine.data || []).map((r) => (typeof r === 'string' ? r : r.my_cheers)));
  document.getElementById('period').textContent = S.settings
    ? `${fmtDate(S.settings.open_from)} ~ ${fmtDate(S.settings.open_to)}` : '-';
  const notice = document.getElementById('notice');
  notice.hidden = S.open;
  if (!S.open) notice.textContent = '지금은 운영 기간이 아니에요. 계획서 구경만 할 수 있어요.';
  document.getElementById('uploadBtn').hidden = !S.open;
}

async function loadProjects() {
  const { data, error } = await sb.from('projects')
    .select('id,center_id,project_name,team_name,members,type,images,submitted_at,updated_at,cheer_count,comment_count')
    .order('submitted_at', { ascending: false });
  if (error) throw error;
  S.projects = data;
  S.loaded = true;
}

// ---------------------------------------------------------------- 메인 목록
function renderMain() {
  document.title = '팔레트 프로젝트 계획서 전시관';
  const teams = S.projects.length;
  const centers = new Set(S.projects.map((p) => p.center_id)).size;
  app.innerHTML = `
    <section class="intro">
      <div>
        <h1>${teams ? `${centers}개 센터, ${teams}개 팀의 계획서를 구경해요` : '친구들의 계획서를 기다리고 있어요'}</h1>
        <p>마음에 드는 계획서에 응원과 댓글을 남겨 주세요.</p>
      </div>
      ${motif(140)}
    </section>
    <div class="toolbar">
      <div class="toolbar__left">
        <div class="pl-chips" role="group" aria-label="창작 유형 필터" id="chips">
          <button class="pl-chip" data-type="all" aria-pressed="${S.filter === 'all'}">전체</button>
          ${Object.entries(TYPES).map(([k, v]) => `<button class="pl-chip" data-type="${k}" aria-pressed="${S.filter === k}">${v}</button>`).join('')}
        </div>
        <label class="sr" for="centerSel">센터</label>
        <select class="pl-select" id="centerSel">
          <option value="all">모든 센터</option>
          ${S.centers.map((c) => `<option value="${c.id}" ${String(S.center) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
        </select>
      </div>
      <span class="count" aria-live="polite" id="count"></span>
    </div>
    <div id="out"></div>`;
  app.querySelector('#chips').addEventListener('click', (e) => {
    const b = e.target.closest('.pl-chip'); if (!b) return;
    S.filter = b.dataset.type;
    app.querySelectorAll('#chips .pl-chip').forEach((c) => c.setAttribute('aria-pressed', c === b));
    drawGrid();
  });
  app.querySelector('#centerSel').addEventListener('change', (e) => { S.center = e.target.value; drawGrid(); });
  drawGrid();
}

function drawGrid() {
  const out = document.getElementById('out'); if (!out) return;
  const list = S.projects.filter((p) =>
    (S.filter === 'all' || p.type === S.filter) && (S.center === 'all' || String(p.center_id) === String(S.center)));
  document.getElementById('count').innerHTML = `계획서 <b>${list.length}</b>개`;
  if (!S.projects.length) {
    out.innerHTML = `<section class="empty">${motif(168)}<h2>아직 올라온 계획서가 없어요</h2>
      <p>우리 팀이 첫 번째 주인공이 되어 볼까요?</p>
      ${S.open ? '<a class="pl-btn pl-btn--primary" href="#/upload">계획서 올리기</a>' : ''}</section>`;
    return;
  }
  if (!list.length) {
    out.innerHTML = `<section class="empty">${motif(168)}<h2>조건에 맞는 계획서가 없어요</h2>
      <p>다른 유형이나 센터도 구경해 볼까요?</p><button class="pl-btn pl-btn--secondary" id="resetF">전체 보기</button></section>`;
    out.querySelector('#resetF').onclick = () => { S.filter = 'all'; S.center = 'all'; renderMain(); };
    return;
  }
  out.innerHTML = `<div class="pl-grid">${list.map((p) => `
    <a class="pl-card" data-type="${p.type}" href="#/p/${p.id}">
      <div class="pl-card__thumb">${p.images[0]
        ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : sheet(projTitle(p))}</div>
      <div class="pl-card__body">
        <div><span class="pl-badge" data-type="${p.type}">${TYPES[p.type]}</span></div>
        <h2 class="pl-card__team">${esc(projTitle(p))}</h2>
        <p class="pl-card__center">${esc(whoLine(p))}</p>
        <div class="pl-card__meta">
          <span aria-label="공감 ${p.cheer_count}">${ICON.heartRed}${p.cheer_count}</span>
          <span aria-label="댓글 ${p.comment_count}">${ICON.bubble}${p.comment_count}</span>
        </div>
      </div>
    </a>`).join('')}</div>`;
}

// ---------------------------------------------------------------- 상세 팝업
let detail = null; // { p, page, comments, poll }

function closeModal() {
  if (detail && detail.poll) clearTimeout(detail.poll);
  detail = null;
  modalRoot.innerHTML = '';
  document.body.style.overflow = '';
}

async function openDetail(id) {
  let p = S.projects.find((x) => x.id === id);
  if (!p) {
    const { data } = await sb.from('projects')
      .select('id,center_id,project_name,team_name,members,type,images,submitted_at,updated_at,cheer_count,comment_count')
      .eq('id', id).maybeSingle();
    if (!data) { toast('계획서를 찾을 수 없어요.'); location.hash = '#/'; return; }
    p = data;
  }
  if (detail && detail.poll) clearTimeout(detail.poll);
  detail = { p, page: 0, comments: null, tries: 0 };
  document.body.style.overflow = 'hidden';
  document.title = `${projTitle(p)} · 팔레트 전시관`;
  drawDetail();
  loadComments();
}

async function loadComments() {
  if (!detail) return;
  const pid = detail.p.id;
  const { data, error } = await sb.from('comments')
    .select('id,center_id,author_name,body,is_bot,created_at,updated_at')
    .eq('project_id', pid).order('created_at', { ascending: true });
  if (!detail || detail.p.id !== pid) return;
  if (error) { toast(errMsg(error)); return; }
  detail.comments = data;
  drawComments();
  // 응원봇 댓글이 아직 없고 올린 지 얼마 안 됐으면 잠시 뒤 다시 확인
  const fresh = Date.now() - new Date(detail.p.submitted_at).getTime() < 5 * 60 * 1000;
  if (!data.some((c) => c.is_bot) && fresh && detail.tries < 8) {
    detail.tries += 1;
    detail.poll = setTimeout(loadComments, 6000);
  }
}

function drawDetail() {
  const { p } = detail;
  const cheered = S.cheered.has(p.id);
  const n = p.images.length;
  modalRoot.innerHTML = `
  <div class="pl pl-scrim" id="scrim">
    <div class="pl-dialog dp" data-type="${p.type}" role="dialog" aria-modal="true" aria-labelledby="dpTeam">
      <div class="dp__grid">
        <div class="dp__media">
          <div class="car">
            <button class="car__nav car__prev" aria-label="이전 장" id="prev">${ICON.left}</button>
            <button class="car__page" id="page" aria-label="크게 보기"></button>
            <button class="car__nav car__next" aria-label="다음 장" id="next">${ICON.right}</button>
          </div>
          <div class="car__foot">
            <div class="car__dots" id="dots">${p.images.map(() => '<i></i>').join('')}</div>
            <span class="car__count" id="cnt"></span>
            <button class="pl-btn pl-btn--ghost pl-btn--sm" id="zbtn">크게 보기</button>
          </div>
        </div>
        <div class="dp__info">
          <div class="dp__head">
            <div><span class="pl-badge" data-type="${p.type}">${TYPES[p.type]}</span></div>
            <h2 class="dp__team" id="dpTeam">${esc(projTitle(p))}</h2>
            <p class="dp__center">${esc(whoLine(p))}</p>
            ${p.members.length ? `<ul class="dp__members" aria-label="팀원">${p.members.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
            <div style="display:flex;gap:var(--space-2);align-items:center;flex-wrap:wrap">
              <button class="pl-cheer" aria-pressed="${cheered}" id="cheer" ${S.open ? '' : 'disabled'}>
                ${ICON.heart}<span id="cheerTxt">${cheered ? '응원했어요' : '응원해요'}</span>
                <span class="pl-cheer__count" id="cheerN">${p.cheer_count}</span>
                <span class="pl-cheer__pop" aria-hidden="true">${ICON.heart}</span>
              </button>
              ${S.open ? '<button class="pl-btn pl-btn--ghost pl-btn--sm" id="editP">계획서 고치기</button>' : ''}
            </div>
          </div>
          <div class="dp__sec">
            <h3 id="cTitle">응원 댓글</h3>
            <div id="comments"><p class="dp__none">댓글을 불러오는 중이에요</p></div>
          </div>
          ${S.open ? commentForm() : ''}
        </div>
      </div>
      <button class="pl-dialog__close" aria-label="닫기" id="close" style="z-index:2">${ICON.x}</button>
    </div>
  </div>`;
  const $ = (s) => modalRoot.querySelector(s);
  const show = () => {
    $('#page').innerHTML = n ? `<img src="${esc(p.images[detail.page])}" alt="${esc(projTitle(p))} 계획서 ${detail.page + 1}장">` : sheet(projTitle(p));
    $('#cnt').textContent = `${detail.page + 1} / ${Math.max(n, 1)}`;
    modalRoot.querySelectorAll('#dots i').forEach((d, k) => d.classList.toggle('on', k === detail.page));
    $('#prev').disabled = detail.page === 0;
    $('#next').disabled = detail.page >= n - 1;
  };
  $('#prev').onclick = () => { if (detail.page > 0) { detail.page--; show(); } };
  $('#next').onclick = () => { if (detail.page < n - 1) { detail.page++; show(); } };
  const zoom = () => {
    if (!n) return;
    const z = document.createElement('button');
    z.className = 'zoom'; z.setAttribute('aria-label', '크게 보기 닫기');
    z.innerHTML = `<img src="${esc(p.images[detail.page])}" alt="">`;
    z.onclick = () => z.remove();
    modalRoot.appendChild(z); z.focus();
  };
  $('#page').onclick = zoom; $('#zbtn').onclick = zoom;
  $('#close').onclick = () => { location.hash = '#/'; };
  $('#scrim').addEventListener('click', (e) => { if (e.target.id === 'scrim') location.hash = '#/'; });
  $('#cheer').onclick = () => toggleCheer($('#cheer'));
  if ($('#editP')) $('#editP').onclick = () => pinDialog('project', p);
  if (S.open) bindCommentForm();
  show();
  $('#close').focus();
}

function commentForm() {
  const saved = JSON.parse(localStorage.getItem('palette-me') || '{}');
  return `<form class="cf" id="cf" novalidate>
    <div class="cf__r1">
      <label class="sr" for="cfCenter">센터</label>
      <select class="pl-select" id="cfCenter" required>
        <option value="">센터 고르기</option>
        ${S.centers.map((c) => `<option value="${c.id}" ${String(saved.center) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
      </select>
      <label class="sr" for="cfName">이름</label>
      <input class="pl-input" id="cfName" placeholder="이름" maxlength="20" value="${esc(saved.name || '')}" required>
      <label class="sr" for="cfPin">비밀번호 4자리</label>
      <input class="pl-input" id="cfPin" placeholder="비번 4자리" inputmode="numeric" maxlength="4" type="password" autocomplete="off" required>
    </div>
    <div class="cf__r2">
      <label class="sr" for="cfBody">내용</label>
      <input class="pl-input" id="cfBody" placeholder="따뜻한 응원을 남겨 주세요" maxlength="300" required>
      <button class="pl-btn pl-btn--primary" type="submit" id="cfGo">댓글 남기기</button>
    </div>
    <p class="pl-field__error cf__err" id="cfErr" hidden></p>
    <p class="pl-field__hint" style="margin:0">비밀번호는 내 댓글을 고치거나 지울 때 써요.</p>
  </form>`;
}

function bindCommentForm() {
  const f = modalRoot.querySelector('#cf');
  f.onsubmit = async (e) => {
    e.preventDefault();
    const v = (id) => modalRoot.querySelector(id).value.trim();
    const center = v('#cfCenter'), name = v('#cfName'), pin = v('#cfPin'), body = v('#cfBody');
    const err = modalRoot.querySelector('#cfErr');
    const fail = (m) => { err.textContent = m; err.hidden = false; };
    if (!center) return fail('어느 센터인지 골라 주세요.');
    if (!name) return fail('이름을 넣어 주세요.');
    if (!/^\d{4}$/.test(pin)) return fail('비밀번호는 숫자 4자리로 정해 주세요.');
    if (!body) return fail('응원 내용을 적어 주세요.');
    err.hidden = true;
    const go = modalRoot.querySelector('#cfGo'); go.disabled = true;
    const { error } = await sb.rpc('add_comment', {
      p_project: detail.p.id, p_center: Number(center), p_name: name, p_pin: pin, p_body: body,
    });
    go.disabled = false;
    if (error) return fail(errMsg(error));
    localStorage.setItem('palette-me', JSON.stringify({ center, name }));
    modalRoot.querySelector('#cfBody').value = '';
    modalRoot.querySelector('#cfPin').value = '';
    detail.p.comment_count += 1;
    toast('댓글을 남겼어요!');
    loadComments();
  };
}

function drawComments() {
  const box = modalRoot.querySelector('#comments'); if (!box) return;
  const list = detail.comments;
  const bot = list.find((c) => c.is_bot);
  const people = list.filter((c) => !c.is_bot);
  modalRoot.querySelector('#cTitle').textContent = `응원 댓글 ${list.length}`;
  const fresh = Date.now() - new Date(detail.p.submitted_at).getTime() < 5 * 60 * 1000;
  const botHtml = bot ? `
    <article class="pl-bot" aria-label="AI 응원봇 댓글"><div class="pl-bot__inner">
      <div class="pl-bot__head"><span class="pl-bot__avatar">${ICON.bot}</span><span class="pl-bot__tag">AI 응원봇</span><span class="pl-bot__pin">맨 위 고정</span></div>
      <p class="pl-bot__text">${esc(bot.body)}</p></div></article>`
    : fresh ? `
    <article class="pl-bot" aria-label="AI 응원봇이 댓글을 쓰는 중"><div class="pl-bot__inner">
      <div class="pl-bot__head"><span class="pl-bot__avatar">${ICON.bot}</span><span class="pl-bot__tag">AI 응원봇</span></div>
      <div class="pl-bot__wait">응원봇이 계획서를 읽고 있어요 <span class="pl-bot__dots"><i></i><i></i><i></i></span></div></div></article>` : '';
  box.innerHTML = botHtml + (people.length ? `<div>${people.map((c) => `
    <article class="pl-comment">
      <div class="pl-comment__head">
        <span class="pl-comment__who">${esc(centerName(c.center_id))} · ${esc(c.author_name)}</span>
        <span class="pl-comment__when">${ago(c.created_at)}${c.updated_at ? ' · 고침' : ''}</span>
        ${S.open ? `<span class="pl-comment__actions">
          <button class="pl-linkbtn" data-edit="${c.id}">수정</button>
          <button class="pl-linkbtn pl-linkbtn--danger" data-del="${c.id}">삭제</button></span>` : ''}
      </div>
      <p class="pl-comment__text">${esc(c.body)}</p>
    </article>`).join('')}</div>` : (bot || fresh ? '' : '<p class="dp__none">첫 응원 댓글을 남겨 볼까요?</p>'));
  box.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => pinDialog('edit', list.find((c) => c.id === b.dataset.edit)); });
  box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => pinDialog('delete', list.find((c) => c.id === b.dataset.del)); });
}

async function toggleCheer(btn) {
  btn.disabled = true;
  const { data, error } = await sb.rpc('toggle_cheer', { p_project: detail.p.id, p_client: clientId() });
  btn.disabled = false;
  if (error) { toast(errMsg(error)); return; }
  const on = data.cheered;
  on ? S.cheered.add(detail.p.id) : S.cheered.delete(detail.p.id);
  detail.p.cheer_count = data.count;
  btn.setAttribute('aria-pressed', on);
  btn.querySelector('#cheerTxt').textContent = on ? '응원했어요' : '응원해요';
  btn.querySelector('#cheerN').textContent = data.count;
  btn.classList.remove('is-popping'); void btn.offsetWidth;
  if (on) btn.classList.add('is-popping');
}

// 비밀번호 작은 창 — 댓글 고치기(edit) · 댓글 지우기(delete) · 계획서 고치기(project)
function pinDialog(mode, c) {
  const T = {
    edit: { title: '댓글 고치기', label: '댓글 쓸 때 정한 비밀번호 4자리', go: '고친 내용 저장', cls: 'pl-btn--primary' },
    delete: { title: '댓글을 지울까요?', label: '댓글 쓸 때 정한 비밀번호 4자리', go: '지우기', cls: 'pl-btn--danger' },
    project: { title: '계획서 고치기', label: '계획서 올릴 때 정한 수정 비밀번호 4자리', go: '고치러 가기', cls: 'pl-btn--primary' },
  }[mode];
  const wrap = document.createElement('div');
  wrap.className = 'pl pl-scrim'; wrap.style.zIndex = 70;
  wrap.innerHTML = `
    <form class="pl-dialog mini" role="dialog" aria-modal="true" aria-labelledby="pinT" novalidate>
      <h2 id="pinT">${T.title}</h2>
      ${mode === 'edit' ? `<div class="pl-field"><label class="pl-field__label" for="pinBody">내용</label>
        <textarea class="pl-textarea" id="pinBody" rows="3" maxlength="300">${esc(c.body)}</textarea></div>` : ''}
      <div class="pl-field">
        <span class="pl-field__label" id="pinL">${T.label}</span>
        <div class="pl-pin" role="group" aria-labelledby="pinL">
          ${[1, 2, 3, 4].map((i) => `<input inputmode="numeric" maxlength="1" aria-label="${i}번째 숫자" autocomplete="off">`).join('')}
        </div>
        <span class="pl-field__error" id="pinErr" hidden></span>
      </div>
      <div class="mini__foot">
        <button type="button" class="pl-btn pl-btn--secondary" id="pinNo">취소</button>
        <button type="submit" class="pl-btn ${T.cls}" id="pinGo">${T.go}</button>
      </div>
      <button type="button" class="pl-dialog__close" aria-label="닫기" id="pinX">${ICON.x}</button>
    </form>`;
  modalRoot.appendChild(wrap);
  const cells = [...wrap.querySelectorAll('.pl-pin input')];
  cells.forEach((inp, i) => {
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(-1); if (inp.value && cells[i + 1]) cells[i + 1].focus(); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && cells[i - 1]) cells[i - 1].focus(); });
  });
  const close = () => wrap.remove();
  wrap.querySelector('#pinNo').onclick = close;
  wrap.querySelector('#pinX').onclick = close;
  (mode === 'edit' ? wrap.querySelector('#pinBody') : cells[0]).focus();
  wrap.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const pin = cells.map((x) => x.value).join('');
    const err = wrap.querySelector('#pinErr');
    if (!/^\d{4}$/.test(pin)) { err.textContent = '숫자 4자리를 모두 넣어 주세요.'; err.hidden = false; return; }
    const go = wrap.querySelector('#pinGo'); go.disabled = true;
    let res;
    if (mode === 'edit') res = await sb.rpc('edit_comment', { p_id: c.id, p_pin: pin, p_body: wrap.querySelector('#pinBody').value.trim() });
    else if (mode === 'delete') res = await sb.rpc('delete_comment', { p_id: c.id, p_pin: pin });
    else res = await sb.rpc('get_project_for_edit', { p_id: c.id, p_pin: pin });
    go.disabled = false;
    if (res.error) { err.textContent = errMsg(res.error); err.hidden = false; cells.forEach((x) => { x.value = ''; }); cells[0].focus(); return; }
    close();
    if (mode === 'project') { startEdit(res.data, pin); return; }
    if (mode === 'delete') detail.p.comment_count = Math.max(0, detail.p.comment_count - 1);
    toast(mode === 'edit' ? '댓글을 고쳤어요.' : '댓글을 지웠어요.');
    loadComments();
  };
}

// ---------------------------------------------------------------- 계획서 올리기 / 고치기
// images: [{ url } 이미 올린 것 | { file, preview } 새로 고른 것]
const U = { step: 1, editId: null, pin: '', center: '', project: '', team: '', members: [], type: null, images: [], busy: false, savedId: null, first: true };

function resetUpload(keepCenter) {
  U.images.forEach((im) => im.preview && URL.revokeObjectURL(im.preview));
  const center = keepCenter ? U.center : (JSON.parse(localStorage.getItem('palette-me') || '{}').center || '');
  Object.assign(U, { step: 1, editId: null, pin: keepCenter ? U.pin : '', center, project: '', team: '', members: ['', ''], type: null, images: [], busy: false, savedId: null, first: true });
}

let pendingEdit = null;
function startEdit(data, pin) {
  pendingEdit = { data, pin };
  location.hash = '#/edit';
}

function renderUpload() {
  const editing = !!U.editId;
  document.title = `${editing ? '계획서 고치기' : '계획서 올리기'} · 팔레트 전시관`;
  if (!S.open) {
    app.innerHTML = `<section class="empty">${motif(168)}<h2>지금은 운영 기간이 아니에요</h2>
      <p>${S.settings ? `${fmtDate(S.settings.open_from)} ~ ${fmtDate(S.settings.open_to)}에 올릴 수 있어요.` : ''}</p>
      <a class="pl-btn pl-btn--secondary" href="#/">전시관 구경하기</a></section>`;
    return;
  }
  const title = U.step === 1 ? (editing ? '계획서를 고쳐요' : '계획서 정보를 채워 주세요') : '전시관에 걸렸어요';
  app.innerHTML = `
    <div class="up">
      <div class="up__top">
        <div class="step" aria-label="2단계 중 ${U.step}단계">${[1, 2].map((n) => `<i class="${n <= U.step ? 'on' : ''}"></i>`).join('')}<span style="margin-left:6px">STEP ${U.step}</span></div>
        <h1>${title} ${U.step === 1 && editing ? '<span class="edit-badge">수정 모드</span>' : ''}</h1>
        <span class="pl-field__hint">${U.step === 1
          ? (editing ? '고칠 곳만 바꾸고 아래 [고친 내용 저장]을 눌러요.' : '다 채우면 아래 [올리기]를 눌러요.')
          : '다른 팀 계획서도 구경하고 응원해 볼까요?'}</span>
      </div>
      <div id="upBody"></div>
    </div>`;
  if (U.step === 1) stepForm(); else stepDone();
}

function stepForm() {
  const editing = !!U.editId;
  const body = app.querySelector('#upBody');
  body.innerHTML = `
    <form id="upForm" novalidate>
      <div class="up__body">
        <div class="pl-field">
          <label class="pl-field__label" for="upCenter">센터</label>
          <select class="pl-select" id="upCenter">
            <option value="">센터 고르기</option>
            ${S.centers.map((c) => `<option value="${c.id}" ${String(U.center) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}
          </select>
        </div>
        <div class="pl-field">
          <label class="pl-field__label" for="upProj">프로젝트명</label>
          <input class="pl-input" id="upProj" value="${esc(U.project)}" maxlength="40" placeholder="우리 프로젝트 이름">
        </div>
        <div class="pl-field">
          <label class="pl-field__label" for="upTeam">팀명</label>
          <input class="pl-input" id="upTeam" value="${esc(U.team)}" maxlength="20" placeholder="우리 팀 이름">
        </div>
        <div class="pl-field">
          <span class="pl-field__label">팀원 이름</span>
          <div class="ml" id="ml"></div>
          <button type="button" class="pl-btn pl-btn--secondary" style="border-style:dashed" id="addM">${ICON.plus}팀원 추가</button>
        </div>
        <div class="pl-field">
          <span class="pl-field__label" id="tl">창작 유형</span>
          <div class="pl-chips" role="radiogroup" aria-labelledby="tl" id="types">
            ${Object.entries(TYPES).map(([k, v]) => `<button type="button" class="pl-chip" data-type="${k}" role="radio" aria-checked="${U.type === k}" aria-pressed="${U.type === k}">${v}</button>`).join('')}
          </div>
        </div>
        <div class="pl-field">
          <span class="pl-field__label">계획서 이미지 <span style="color:var(--ink-muted);font-weight:600">(1~3장)</span></span>
          <div class="iu" id="iu" style="grid-template-columns:repeat(auto-fill,minmax(200px,1fr))"></div>
          <input type="file" id="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
        </div>
        ${editing ? '' : `
        <div class="pl-field">
          <label class="pl-field__label" for="upPin">수정 비밀번호 4자리</label>
          <input class="pl-input" id="upPin" inputmode="numeric" maxlength="4" autocomplete="off" placeholder="예: 1234" style="max-width:220px" value="${esc(U.pin)}">
          <span class="pl-field__hint">나중에 계획서를 고칠 때 써요. 잊지 않게 메모해 두세요.</span>
        </div>`}
        <span class="pl-field__error" id="upErr" hidden></span>
      </div>
      <div class="up__foot">
        <a class="pl-btn pl-btn--secondary" href="${editing ? `#/p/${U.editId}` : '#/'}">취소</a>
        <button type="submit" class="pl-btn pl-btn--primary" id="upGo">${editing ? '고친 내용 저장' : '올리기'}</button>
      </div>
    </form>`;
  const $ = (s) => body.querySelector(s);
  $('#upCenter').onchange = (e) => { U.center = e.target.value; };
  $('#upTeam').oninput = (e) => { U.team = e.target.value; };
  $('#upProj').oninput = (e) => { U.project = e.target.value; };
  if ($('#upPin')) $('#upPin').oninput = (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); U.pin = e.target.value; };

  const drawMembers = () => {
    const ml = $('#ml');
    ml.innerHTML = U.members.map((n, i) => `
      <div class="ml__row"><span class="ml__no">${i + 1}</span>
        <input class="pl-input" data-i="${i}" aria-label="팀원 ${i + 1} 이름" placeholder="이름" maxlength="10" value="${esc(n)}">
        <button type="button" class="ml__del" data-del="${i}" aria-label="팀원 ${i + 1} 빼기">${ICON.x}</button></div>`).join('');
    ml.querySelectorAll('input').forEach((inp) => { inp.oninput = () => { U.members[+inp.dataset.i] = inp.value; }; });
    ml.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => { if (U.members.length > 1) { U.members.splice(+b.dataset.del, 1); drawMembers(); } }; });
    $('#addM').hidden = U.members.length >= 8;
  };
  $('#addM').onclick = () => { U.members.push(''); drawMembers(); $('#ml').lastElementChild.querySelector('input').focus(); };
  drawMembers();

  $('#types').onclick = (e) => {
    const b = e.target.closest('.pl-chip'); if (!b) return;
    U.type = b.dataset.type;
    $('#types').querySelectorAll('.pl-chip').forEach((c) => { c.setAttribute('aria-pressed', c === b); c.setAttribute('aria-checked', c === b); });
  };

  const fileInp = $('#file');
  const addFiles = (files) => {
    [...files].forEach((f) => {
      if (U.images.length >= 3) return;
      if (!/^image\//.test(f.type)) { toast('사진 파일(JPG, PNG)만 올릴 수 있어요.'); return; }
      U.images.push({ file: f, preview: URL.createObjectURL(f) });
    });
    drawImages();
  };
  fileInp.onchange = () => { addFiles(fileInp.files); fileInp.value = ''; };

  const drawImages = () => {
    const iu = $('#iu');
    iu.innerHTML = U.images.map((im, i) => `
      <figure class="slot">
        <div class="slot__img"><img src="${esc(im.preview || im.url)}" alt="계획서 ${i + 1}장"></div>
        <span class="slot__no">${i + 1}</span>
        <div class="slot__bar">
          <button type="button" data-mv="${i}" data-d="-1" ${i === 0 ? 'disabled' : ''}>◀ 앞으로</button>
          <button type="button" data-mv="${i}" data-d="1" ${i === U.images.length - 1 ? 'disabled' : ''}>뒤로 ▶</button>
          <button type="button" class="del" data-rm="${i}">빼기</button>
        </div>
      </figure>`).join('') + (U.images.length < 3 ? `
      <button type="button" class="adder" id="adder">
        ${ICON.plusBig}<b>${U.images.length ? `${U.images.length + 1}번째 장 추가하기` : '계획서 사진 고르기 (3장까지 한 번에)'}</b>
        <span>사진(JPG, PNG)을 끌어다 놓아도 돼요</span>
      </button>` : '');
    iu.querySelectorAll('[data-mv]').forEach((b) => {
      b.onclick = () => { const i = +b.dataset.mv, j = i + +b.dataset.d; [U.images[i], U.images[j]] = [U.images[j], U.images[i]]; drawImages(); };
    });
    iu.querySelectorAll('[data-rm]').forEach((b) => {
      b.onclick = () => { const [im] = U.images.splice(+b.dataset.rm, 1); if (im.preview) URL.revokeObjectURL(im.preview); drawImages(); };
    });
    const adder = iu.querySelector('#adder');
    if (adder) {
      adder.onclick = () => fileInp.click();
      adder.ondragover = (e) => { e.preventDefault(); adder.classList.add('is-over'); };
      adder.ondragleave = () => adder.classList.remove('is-over');
      adder.ondrop = (e) => { e.preventDefault(); adder.classList.remove('is-over'); addFiles(e.dataTransfer.files); };
    }
  };
  drawImages();

  $('#upForm').onsubmit = async (e) => {
    e.preventDefault();
    if (U.busy) return;
    const err = $('#upErr');
    const fail = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
    if (!U.center) return fail('센터를 골라 주세요.');
    if (!U.project.trim()) return fail('프로젝트명을 넣어 주세요.');
    if (!U.team.trim()) return fail('팀명을 넣어 주세요.');
    if (!U.type) return fail('창작 유형을 골라 주세요.');
    if (!U.images.length) return fail('계획서 사진을 1장 이상 올려 주세요.');
    if (!/^\d{4}$/.test(U.pin)) return fail('수정 비밀번호를 숫자 4자리로 정해 주세요.');
    err.hidden = true;
    const go = $('#upGo'); U.busy = true; go.disabled = true; go.textContent = '올리는 중…';
    try {
      const urls = [];
      for (const im of U.images) {
        if (im.url) { urls.push(im.url); continue; }
        const blob = await compressImage(im.file);
        const path = `${crypto.randomUUID()}.jpg`;
        const up = await sb.storage.from('plans').upload(path, blob, { contentType: 'image/jpeg' });
        if (up.error) throw up.error;
        urls.push(sb.storage.from('plans').getPublicUrl(path).data.publicUrl);
      }
      const args = { p_center: Number(U.center), p_project: U.project.trim(), p_team: U.team.trim(), p_members: U.members, p_type: U.type, p_images: urls };
      const { data, error } = editing
        ? await sb.rpc('update_project', { p_id: U.editId, p_pin: U.pin, ...args })
        : await sb.rpc('create_project', { ...args, p_pin: U.pin });
      if (error) throw error;
      U.savedId = data.id; U.first = data.first_time;
      localStorage.setItem('palette-me', JSON.stringify({ ...JSON.parse(localStorage.getItem('palette-me') || '{}'), center: U.center }));
      // 처음 올렸을 때만 AI 응원봇을 깨운다 (기다리지 않음)
      if (data.first_time) sb.functions.invoke('cheer-bot', { body: { project_id: data.id } }).catch(() => {});
      await loadProjects();
      U.step = 2; renderUpload(); window.scrollTo(0, 0);
    } catch (ex) {
      fail(errMsg(ex));
    } finally {
      U.busy = false; go.disabled = false; go.textContent = editing ? '고친 내용 저장' : '올리기';
    }
  };
}

function stepDone() {
  const body = app.querySelector('#upBody');
  body.innerHTML = `
    <div class="done">
      ${motif(168)}
      <p class="done__big">${U.first ? '올리기 완료!' : '저장 완료!'}</p>
      <p>${U.first ? 'AI 응원봇이 곧 첫 댓글을 남길 거예요.' : '고친 내용이 전시관에 바로 보여요.'}</p>
      <a class="pl-btn pl-btn--primary" href="#/p/${U.savedId}">계획서 보러 가기</a>
    </div>
    <div class="up__foot">
      <a class="pl-btn pl-btn--secondary" href="#/">전시관으로</a>
      ${U.first ? '<button class="pl-btn pl-btn--secondary" id="again">다른 팀 이어서 올리기</button>' : ''}
    </div>`;
  const again = body.querySelector('#again');
  if (again) again.onclick = () => { resetUpload(true); renderUpload(); window.scrollTo(0, 0); };
}

// ---------------------------------------------------------------- 길 찾기
let lastBase = null;
async function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/p\/([0-9a-f-]{36})$/);
  if (h === '#/upload' || h === '#/edit') {
    closeModal();
    if (h === '#/edit') {
      if (!pendingEdit) { location.replace('#/'); return; }
      const { data, pin } = pendingEdit; pendingEdit = null;
      resetUpload();
      Object.assign(U, {
        editId: data.id, pin, center: String(data.center_id), project: data.project_name || '', team: data.team_name || '',
        members: data.members && data.members.length ? [...data.members] : [''], type: data.type,
        images: (data.images || []).map((url) => ({ url })),
      });
    } else if (lastBase !== 'upload' || U.editId) resetUpload();
    lastBase = 'upload';
    renderUpload();
    window.scrollTo(0, 0);
    return;
  }
  if (lastBase !== 'main') { lastBase = 'main'; renderMain(); }
  if (m) openDetail(m[1]);
  else { closeModal(); drawGrid(); document.title = '팔레트 프로젝트 계획서 전시관'; }
}

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const zoom = modalRoot.querySelector('.zoom');
  const mini = modalRoot.querySelector('.mini');
  if (zoom) zoom.remove();
  else if (mini) mini.closest('.pl-scrim').remove();
  else if (detail) location.hash = '#/';
});

(async function start() {
  app.innerHTML = '<p class="loading">전시관 문을 여는 중이에요</p>';
  try {
    await loadBase();
    await loadProjects();
  } catch (ex) {
    app.innerHTML = `<section class="empty">${motif(168)}<h2>전시관을 불러오지 못했어요</h2>
      <p>잠시 뒤 새로고침해 주세요. (${esc(errMsg(ex))})</p></section>`;
    return;
  }
  window.addEventListener('hashchange', route);
  route();
})();
