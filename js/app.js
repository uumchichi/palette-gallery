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
    .select('id,center_id,team_name,members,type,images,submitted_at,updated_at,cheer_count,comment_count')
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
        ? `<img src="${esc(p.images[0])}" alt="" loading="lazy">` : sheet(p.team_name)}</div>
      <div class="pl-card__body">
        <div><span class="pl-badge" data-type="${p.type}">${TYPES[p.type]}</span></div>
        <h2 class="pl-card__team">${esc(p.team_name)}</h2>
        <p class="pl-card__center">${esc(centerName(p.center_id))}</p>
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
      .select('id,center_id,team_name,members,type,images,submitted_at,updated_at,cheer_count,comment_count')
      .eq('id', id).maybeSingle();
    if (!data) { toast('계획서를 찾을 수 없어요.'); location.hash = '#/'; return; }
    p = data;
  }
  if (detail && detail.poll) clearTimeout(detail.poll);
  detail = { p, page: 0, comments: null, tries: 0 };
  document.body.style.overflow = 'hidden';
  document.title = `${p.team_name} · 팔레트 전시관`;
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
            <h2 class="dp__team" id="dpTeam">${esc(p.team_name)}</h2>
            <p class="dp__center">${esc(centerName(p.center_id))}</p>
            ${p.members.length ? `<ul class="dp__members" aria-label="팀원">${p.members.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
            <div>
              <button class="pl-cheer" aria-pressed="${cheered}" id="cheer" ${S.open ? '' : 'disabled'}>
                ${ICON.heart}<span id="cheerTxt">${cheered ? '응원했어요' : '응원해요'}</span>
                <span class="pl-cheer__count" id="cheerN">${p.cheer_count}</span>
                <span class="pl-cheer__pop" aria-hidden="true">${ICON.heart}</span>
              </button>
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
    $('#page').innerHTML = n ? `<img src="${esc(p.images[detail.page])}" alt="${esc(p.team_name)} 계획서 ${detail.page + 1}장">` : sheet(p.team_name);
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

// 비밀번호 작은 창 (댓글 수정·삭제)
function pinDialog(mode, c) {
  const wrap = document.createElement('div');
  wrap.className = 'pl pl-scrim'; wrap.style.zIndex = 70;
  wrap.innerHTML = `
    <form class="pl-dialog mini" role="dialog" aria-modal="true" aria-labelledby="pinT" novalidate>
      <h2 id="pinT">${mode === 'edit' ? '댓글 고치기' : '댓글을 지울까요?'}</h2>
      ${mode === 'edit' ? `<div class="pl-field"><label class="pl-field__label" for="pinBody">내용</label>
        <textarea class="pl-textarea" id="pinBody" rows="3" maxlength="300">${esc(c.body)}</textarea></div>` : ''}
      <div class="pl-field">
        <span class="pl-field__label" id="pinL">댓글 쓸 때 정한 비밀번호 4자리</span>
        <div class="pl-pin" role="group" aria-labelledby="pinL">
          ${[1, 2, 3, 4].map((i) => `<input inputmode="numeric" maxlength="1" aria-label="${i}번째 숫자" autocomplete="off">`).join('')}
        </div>
        <span class="pl-field__error" id="pinErr" hidden></span>
      </div>
      <div class="mini__foot">
        <button type="button" class="pl-btn pl-btn--secondary" id="pinNo">취소</button>
        <button type="submit" class="pl-btn ${mode === 'edit' ? 'pl-btn--primary' : 'pl-btn--danger'}" id="pinGo">${mode === 'edit' ? '고친 내용 저장' : '지우기'}</button>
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
    const { error } = mode === 'edit'
      ? await sb.rpc('edit_comment', { p_id: c.id, p_pin: pin, p_body: wrap.querySelector('#pinBody').value.trim() })
      : await sb.rpc('delete_comment', { p_id: c.id, p_pin: pin });
    go.disabled = false;
    if (error) { err.textContent = errMsg(error); err.hidden = false; cells.forEach((x) => { x.value = ''; }); cells[0].focus(); return; }
    close();
    if (mode === 'delete') detail.p.comment_count = Math.max(0, detail.p.comment_count - 1);
    toast(mode === 'edit' ? '댓글을 고쳤어요.' : '댓글을 지웠어요.');
    loadComments();
  };
}

// ---------------------------------------------------------------- 계획서 올리기
const U = { step: 1, code: '', info: null, team: '', members: [], type: null, images: [], busy: false };
// images: [{ url } 이미 올린 것 | { file, preview } 새로 고른 것]

function resetUpload() {
  U.images.forEach((im) => im.preview && URL.revokeObjectURL(im.preview));
  Object.assign(U, { step: 1, code: '', info: null, team: '', members: [], type: null, images: [], busy: false });
}

function renderUpload() {
  document.title = '계획서 올리기 · 팔레트 전시관';
  if (!S.open) {
    app.innerHTML = `<section class="empty">${motif(168)}<h2>지금은 운영 기간이 아니에요</h2>
      <p>${S.settings ? `${fmtDate(S.settings.open_from)} ~ ${fmtDate(S.settings.open_to)}에 올릴 수 있어요.` : ''}</p>
      <a class="pl-btn pl-btn--secondary" href="#/">전시관 구경하기</a></section>`;
    return;
  }
  const titles = { 1: '업로드 코드를 넣어 주세요', 2: '계획서 정보를 채워 주세요', 3: '전시관에 걸렸어요' };
  const editing = U.info && U.info.submitted;
  app.innerHTML = `
    <div class="up">
      <div class="up__top">
        <div class="step" aria-label="3단계 중 ${U.step}단계">${[1, 2, 3].map((n) => `<i class="${n <= U.step ? 'on' : ''}"></i>`).join('')}<span style="margin-left:6px">STEP ${U.step}</span></div>
        <h1>${titles[U.step]} ${U.step === 2 && editing ? '<span class="edit-badge">수정 모드</span>' : ''}</h1>
        <span class="pl-field__hint" id="upHint"></span>
      </div>
      <div id="upBody"></div>
    </div>`;
  const hint = app.querySelector('#upHint');
  if (U.step === 1) { hint.textContent = '팀마다 받은 6자리 코드를 넣어 주세요.'; stepCode(); }
  if (U.step === 2) { hint.textContent = editing ? '이미 올린 계획서예요. 고칠 곳만 바꾸고 저장해요.' : '다 채우면 아래 [올리기]를 눌러요.'; stepForm(); }
  if (U.step === 3) { hint.textContent = '다른 팀 계획서도 구경하고 응원해 볼까요?'; stepDone(); }
}

function stepCode() {
  const body = app.querySelector('#upBody');
  body.innerHTML = `
    <form id="codeForm" novalidate>
      <div class="up__body up__body--center">
        <span class="pl-field__label" id="codeL">업로드 코드 6자리</span>
        <div class="pl-code" role="group" aria-labelledby="codeL">
          ${[1, 2, 3, 4, 5, 6].map((i) => `<input maxlength="1" aria-label="코드 ${i}번째" autocomplete="off" autocapitalize="characters" spellcheck="false">`).join('')}
        </div>
        <span class="pl-field__error" id="codeErr" hidden></span>
        <span class="pl-field__hint">코드는 센터 선생님께 받을 수 있어요. 이미 올린 팀도 같은 코드로 고칠 수 있어요.</span>
      </div>
      <div class="up__foot"><a class="pl-btn pl-btn--secondary" href="#/">취소</a><button class="pl-btn pl-btn--primary" type="submit" id="codeGo">다음</button></div>
    </form>`;
  const cells = [...body.querySelectorAll('.pl-code input')];
  const fill = (s, from) => {
    s.toUpperCase().replace(/[^A-Z0-9]/g, '').split('').forEach((ch, k) => { if (cells[from + k]) cells[from + k].value = ch; });
    const next = cells.find((c) => !c.value); (next || cells[5]).focus();
  };
  cells.forEach((inp, i) => {
    inp.addEventListener('input', () => { const v = inp.value; inp.value = ''; fill(v, i); });
    inp.addEventListener('keydown', (e) => { if (e.key === 'Backspace' && !inp.value && cells[i - 1]) { cells[i - 1].value = ''; cells[i - 1].focus(); e.preventDefault(); } });
    inp.addEventListener('paste', (e) => { e.preventDefault(); fill(e.clipboardData.getData('text'), i); });
  });
  if (U.code) fill(U.code, 0); else cells[0].focus();
  body.querySelector('#codeForm').onsubmit = async (e) => {
    e.preventDefault();
    const code = cells.map((c) => c.value).join('');
    const err = body.querySelector('#codeErr');
    if (code.length !== 6) { err.textContent = '6자리를 모두 넣어 주세요.'; err.hidden = false; return; }
    const go = body.querySelector('#codeGo'); go.disabled = true;
    const { data, error } = await sb.rpc('get_upload', { p_code: code });
    go.disabled = false;
    if (error) { err.textContent = errMsg(error); err.hidden = false; return; }
    U.code = code; U.info = data;
    U.team = data.team_name || '';
    U.members = data.members && data.members.length ? [...data.members] : ['', ''];
    U.type = data.type;
    U.images = (data.images || []).map((url) => ({ url }));
    U.step = 2; renderUpload();
  };
}

function stepForm() {
  const body = app.querySelector('#upBody');
  body.innerHTML = `
    <form id="upForm" novalidate>
      <div class="up__body">
        <div class="pl-field">
          <label class="pl-field__label" for="upCenter">${ICON.lock} 센터명</label>
          <input class="pl-input" id="upCenter" value="${esc(U.info.center_name)}" readonly>
          <span class="pl-field__hint">업로드 코드에 따라 자동으로 채워져요. 바꿀 수 없어요.</span>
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
          <span class="pl-field__label">계획서 이미지 <span style="color:var(--ink-muted);font-weight:600">(1~2장)</span></span>
          <div class="iu" id="iu"></div>
          <input type="file" id="file" accept="image/jpeg,image/png,image/webp" hidden>
        </div>
        <span class="pl-field__error" id="upErr" hidden></span>
      </div>
      <div class="up__foot">
        <button type="button" class="pl-btn pl-btn--secondary" id="upBack">이전</button>
        <button type="submit" class="pl-btn pl-btn--primary" id="upGo">${U.info.submitted ? '고친 내용 저장' : '올리기'}</button>
      </div>
    </form>`;
  const $ = (s) => body.querySelector(s);
  $('#upTeam').oninput = (e) => { U.team = e.target.value; };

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
  const addFile = (f) => {
    if (!f || !/^image\//.test(f.type)) { toast('사진 파일(JPG, PNG)만 올릴 수 있어요.'); return; }
    if (U.images.length >= 2) return;
    U.images.push({ file: f, preview: URL.createObjectURL(f) });
    drawImages();
  };
  fileInp.onchange = () => { addFile(fileInp.files[0]); fileInp.value = ''; };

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
      </figure>`).join('') + (U.images.length < 2 ? `
      <button type="button" class="adder" id="adder">
        ${ICON.plusBig}<b>${U.images.length ? '2번째 장 추가하기' : '계획서 사진 고르기'}</b>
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
      adder.ondrop = (e) => { e.preventDefault(); adder.classList.remove('is-over'); [...e.dataTransfer.files].slice(0, 2 - U.images.length).forEach(addFile); };
    }
  };
  drawImages();

  $('#upBack').onclick = () => { U.step = 1; renderUpload(); };
  $('#upForm').onsubmit = async (e) => {
    e.preventDefault();
    if (U.busy) return;
    const err = $('#upErr');
    const fail = (m) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'center' }); };
    if (!U.team.trim()) return fail('팀명을 넣어 주세요.');
    if (!U.members.some((m) => m.trim())) return fail('팀원 이름을 한 명 이상 넣어 주세요.');
    if (!U.type) return fail('창작 유형을 골라 주세요.');
    if (!U.images.length) return fail('계획서 사진을 1장 이상 올려 주세요.');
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
      const { data, error } = await sb.rpc('save_project', {
        p_code: U.code, p_team: U.team.trim(), p_members: U.members, p_type: U.type, p_images: urls,
      });
      if (error) throw error;
      U.info.id = data.id; U.info.first = data.first_time;
      // 처음 올렸을 때만 AI 응원봇을 깨운다 (기다리지 않음)
      if (data.first_time) sb.functions.invoke('cheer-bot', { body: { project_id: data.id } }).catch(() => {});
      await loadProjects();
      U.step = 3; renderUpload();
    } catch (ex) {
      fail(errMsg(ex));
    } finally {
      U.busy = false; go.disabled = false; go.textContent = U.info.submitted ? '고친 내용 저장' : '올리기';
    }
  };
}

function stepDone() {
  const body = app.querySelector('#upBody');
  body.innerHTML = `
    <div class="done">
      ${motif(168)}
      <p class="done__big">${U.info.first ? '올리기 완료!' : '저장 완료!'}</p>
      <p>${U.info.first ? 'AI 응원봇이 곧 첫 댓글을 남길 거예요.' : '고친 내용이 전시관에 바로 보여요.'}</p>
      <a class="pl-btn pl-btn--primary" href="#/p/${U.info.id}">내 계획서 보러 가기</a>
    </div>
    <div class="up__foot"><a class="pl-btn pl-btn--secondary" href="#/">전시관으로</a></div>`;
}

// ---------------------------------------------------------------- 길 찾기
let lastBase = null;
async function route() {
  const h = location.hash || '#/';
  const m = h.match(/^#\/p\/([0-9a-f-]{36})$/);
  if (h === '#/upload') {
    closeModal();
    if (lastBase !== 'upload') resetUpload();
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
