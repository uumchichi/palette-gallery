// 공통 도구: 글자 안전하게 넣기, 날짜, 픽셀 아이콘, 장식 네모, 알림, 사진 줄이기

export const TYPES = { video: 'VIDEO', music: 'MUSIC', item: 'ITEM', board: 'BOARD GAME', digital: 'DIGITAL GAME' };

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const pad = (n) => String(n).padStart(2, '0');
export function fmtDate(d) {
  const [y, m, day] = String(d).slice(0, 10).split('-');
  return `${y}.${m}.${day}`;
}
// "3분 전", "어제", 이틀 넘으면 "12.03"
export function ago(ts) {
  const t = new Date(ts), now = new Date();
  const s = Math.floor((now - t) / 1000);
  if (s < 60) return '방금';
  if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  const day = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(t)) / 86400000);
  if (diff === 0) return `${Math.floor(s / 3600)}시간 전`;
  if (diff === 1) return '어제';
  return `${pad(t.getMonth() + 1)}.${pad(t.getDate())}`;
}

const HEART = 'M1 0h2v1h1V0h2v1h1v2h-1v1h-1v1h-1v1h-1v-1h-1v-1h-1v-1h-1V1h1z';
export const ICON = {
  heart: `<svg class="pl-ico" viewBox="0 0 7 6" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${HEART}"/></svg>`,
  heartRed: `<svg class="pl-ico" viewBox="0 0 7 6" shape-rendering="crispEdges" style="color:var(--palette-red)" aria-hidden="true"><path fill="currentColor" d="${HEART}"/></svg>`,
  bubble: '<svg class="pl-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h18v13H10l-5 5v-5H3z" fill="none" stroke="currentColor" stroke-width="2.5"/></svg>',
  x: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>',
  left: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4l-8 8 8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>',
  right: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4l8 8-8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>',
  plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="3" stroke-linecap="square"/></svg>',
  plusBig: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M4 12h16" stroke="var(--accent)" stroke-width="3" stroke-linecap="square"/></svg>',
  lock: '<svg width="14" height="14" viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true" style="vertical-align:-1px"><rect x="2" y="6" width="10" height="8" fill="currentColor"/><path d="M4 6V3h6v3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  bot: '<svg viewBox="0 0 32 32" shape-rendering="crispEdges" aria-hidden="true"><rect x="13" y="1" width="6" height="4" style="fill:var(--palette-yellow);stroke:var(--ink)" stroke-width="1.5"/><rect x="15" y="5" width="2" height="4" style="fill:var(--ink)"/><rect x="2" y="13" width="3" height="8" style="fill:var(--ink)"/><rect x="27" y="13" width="3" height="8" style="fill:var(--ink)"/><rect x="5.5" y="9.5" width="21" height="17" style="fill:var(--surface);stroke:var(--ink)" stroke-width="2.5"/><rect class="pl-bot__eye" x="10" y="14" width="4" height="4" style="fill:var(--palette-blue)"/><rect class="pl-bot__eye" x="18" y="14" width="4" height="4" style="fill:var(--palette-blue)"/><rect x="11" y="21" width="10" height="2" style="fill:var(--palette-red)"/></svg>',
};

// 사진이 없을 때 보여 주는 계획서 모양
export function sheet(title) {
  const row = '<div class="pl-sheet__row"><i class="pl-sheet__k"></i><i class="pl-sheet__v"></i></div>';
  return `<div class="pl-sheet"><div class="pl-sheet__t">프로젝트 계획서 · ${esc(title)}</div>${row}${row}<div class="pl-sheet__box"></div>${row}</div>`;
}

// 로고처럼 겹친 네모 장식
export function motif(w) {
  const h = Math.round(w * 140 / 168);
  return `<svg width="${w}" height="${h}" viewBox="0 0 168 140" shape-rendering="crispEdges" aria-hidden="true"><rect x="3" y="31" width="88" height="70" fill="none" style="stroke:var(--palette-yellow)" stroke-width="6"/><rect x="69" y="3" width="70" height="104" fill="none" style="stroke:var(--palette-red)" stroke-width="6"/><rect x="66" y="28" width="6" height="76" style="fill:var(--palette-green)"/><rect x="66" y="98" width="6" height="6" style="fill:var(--palette-blue)"/><rect x="72" y="98" width="64" height="6" style="fill:var(--palette-pink)"/><rect x="69" y="101" width="70" height="36" fill="none" style="stroke:var(--palette-sky)" stroke-width="6"/></svg>`;
}

let toastTimer;
export function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2600);
}

// 서버 오류를 아이들이 읽을 수 있는 말로
export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.error)) || String(e);
  if (/Failed to fetch|NetworkError/i.test(m)) return '인터넷 연결을 확인해 주세요.';
  if (/exceeded the maximum allowed size|Payload too large/i.test(m)) return '사진이 너무 커요. 다른 사진을 골라 볼까요?';
  if (/[가-힣]/.test(m)) return m;
  return '잠깐 문제가 생겼어요. 다시 해 볼까요?';
}

// 휴대폰 사진은 크니까 긴 변 2000px, JPEG로 줄여서 올린다
export async function compressImage(file, max = 2000, quality = 0.85) {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close && bmp.close();
  return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('사진을 줄이지 못했어요.'))), 'image/jpeg', quality));
}
