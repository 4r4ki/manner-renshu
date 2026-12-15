(() => {
'use strict';

const M = window.MANNERS;
const CAT = window.CATEGORIES;
const EVENTS = window.EVENTS || [];
const VERSION = window.APP_VERSION || '';
const byId = Object.fromEntries(M.map(m => [m.id, m]));
const KEY = 'manner-renshu-v1';
const $app = document.getElementById('app');
const $back = document.getElementById('backBtn');

// ---------- 日付 ----------
const pad = n => String(n).padStart(2, '0');
const dstr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr();
const parseD = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 86400000);

// ---------- 保存データ ----------
// stats[id] = { n: 出題回数, ok: 正解回数, last: 最後に解いた日, lastOk: 最後に正解したか }
// days[date] = { n, ok }  daily = { date, rounds: [{ ids, reasons, answers }] }
function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* 作り直す */ }
  s = Object.assign({ stats: {}, days: {}, settings: {}, daily: null }, s || {});
  if (s.learned) { // v1 の「おぼえた」記録を引きつぐ
    for (const [id, date] of Object.entries(s.learned)) {
      if (!s.stats[id]) s.stats[id] = { n: 1, ok: 1, last: date, lastOk: true };
      const d = s.days[date] || (s.days[date] = { n: 0, ok: 0 });
      d.n++; d.ok++;
    }
    delete s.learned; delete s.bestQuiz;
  }
  s.settings = Object.assign({ speech: true, count: 3 }, s.settings);
  delete s.settings.unlimited;
  return s;
}
let S = load();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
save();

// ---------- 小道具 ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const catColor = m => CAT[m.cat].color;
function rng(seedStr) { // 日付から決まる乱数（同じ日は同じ問題）
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) { h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}
function shuffle(a, rand = Math.random) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

let voice = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices().filter(v => /^ja/i.test(v.lang));
  voice = vs.find(v => /Kyoko|O-ren|Google/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
function speak(text) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ja-JP'; u.rate = 0.95;
  if (voice) u.voice = voice;
  speechSynthesis.speak(u);
}
const sayBtn = text => S.settings.speech && 'speechSynthesis' in window
  ? `<button class="btn small say" data-say="${esc(text)}">🔊</button>` : '';

// ---------- きょうの行事・季節 ----------
function nthWeekday(y, m, w, n) {
  const first = new Date(y, m - 1, 1);
  return new Date(y, m - 1, 1 + ((w - first.getDay() + 7) % 7) + (n - 1) * 7);
}
function activeEvents(date = today()) {
  const d = parseD(date);
  const md = date.slice(5);
  const out = [];
  for (const e of EVENTS) {
    let on = false, label = '', rank;
    if (e.d) {
      on = md === e.d; rank = 0;
      label = `${+e.d.slice(0, 2)}/${+e.d.slice(3)}`;
    } else if (e.monthly) {
      on = d.getDate() === e.monthly; rank = 1;
      label = `${d.getMonth() + 1}/${e.monthly}`;
    } else if (e.nth) {
      const ed = nthWeekday(d.getFullYear(), e.nth.m, e.nth.w, e.nth.n);
      const diff = daysBetween(date, dstr(ed));
      on = diff >= 0 && diff <= (e.before || 0); rank = 0;
      label = diff === 0 ? 'きょう' : `${ed.getMonth() + 1}/${ed.getDate()}`;
    } else {
      on = e.from <= e.to ? (md >= e.from && md <= e.to) : (md >= e.from || md <= e.to);
      const len = e.from <= e.to ? daysBetween(`2001-${e.from}`, `2001-${e.to}`) : 365 - daysBetween(`2001-${e.to}`, `2001-${e.from}`);
      rank = e.season ? 3 : len <= 16 ? 1 : 2;
    }
    if (on) out.push(Object.assign({}, e, { label, rank: e.rank != null ? e.rank : rank }));
  }
  return out.sort((a, b) => a.rank - b.rank);
}

// ---------- 出題の組み立て ----------
function pickQuestions(n, seed, mode) {
  const date = today();
  const rand = rng(seed);
  const used = new Set(mode === 'review' ? [] : (S.daily && S.daily.date === date ? S.daily.rounds : []).flatMap(r => r.ids));
  const chosen = [];
  const add = (id, reason) => {
    if (chosen.length >= n || used.has(id) || chosen.some(c => c.id === id) || !byId[id]) return false;
    chosen.push({ id, reason }); return true;
  };
  const st = id => S.stats[id];
  const recentlyOk = id => st(id) && st(id).lastOk && daysBetween(st(id).last, date) < 14;
  const wrongs = M.map(m => m.id).filter(id => st(id) && !st(id).lastOk)
    .sort((a, b) => st(a).last.localeCompare(st(b).last));

  if (mode === 'review') {
    wrongs.forEach(id => add(id, '🔁 前にまちがえたマナー'));
    return chosen;
  }
  // 1) その日・行事・季節に関係するマナー
  const cap = [n, n, Math.max(2, n - 1), 1]; // rank ごとの上限（長い期間の行事は n-1 問、季節は1問まで）
  const taken = [0, 0, 0, 0];
  for (const e of shuffle(activeEvents(date), rand).sort((a, b) => a.rank - b.rank)) {
    let per = 0; // 1つの行事からは2問まで
    for (const id of shuffle(e.ids, rand)) {
      if (per >= 2 || taken[e.rank] >= cap[e.rank] || recentlyOk(id)) continue;
      if (add(id, `${e.icon} ${e.name}${e.label ? `（${e.label}）` : ''}`)) { taken[e.rank]++; per++; }
    }
  }
  // 2) 前にまちがえたマナー（1問まで）
  for (const id of wrongs) { if (add(id, '🔁 前にまちがえたマナー')) break; }
  // 3) まだ出ていないマナー
  shuffle(M.filter(m => !st(m.id)).map(m => m.id), rand).forEach(id => add(id, '🆕 はじめてのマナー'));
  // 4) しばらく出ていないマナー
  M.map(m => m.id).filter(st).sort((a, b) => st(a).last.localeCompare(st(b).last))
    .forEach(id => add(id, '🔀 ふりかえり'));
  return chosen;
}

function daily() {
  if (!S.daily || S.daily.date !== today()) { S.daily = { date: today(), rounds: [] }; save(); }
  return S.daily;
}
const curRound = () => { const r = daily().rounds; return r[r.length - 1] || null; };
const roundDone = r => r && r.answers.every(a => a !== null);
const roundStarted = r => r && r.answers.some(a => a !== null);

function newRound(mode) {
  const dl = daily();
  const picks = pickQuestions(S.settings.count, `${dl.date}#${dl.rounds.length}#${mode || ''}`, mode);
  if (!picks.length) return null;
  const r = { ids: picks.map(p => p.id), reasons: picks.map(p => p.reason), answers: picks.map(() => null) };
  dl.rounds.push(r); save();
  return r;
}
// まだ1問も答えていない回は、問題数を変えたら作り直す
function ensureTodayRound() {
  let r = curRound();
  if (!r) r = newRound();
  else if (!roundStarted(r) && r.ids.length !== S.settings.count && !r.review) {
    daily().rounds.pop(); r = newRound();
  }
  return r;
}

function record(id, ok) {
  const date = today();
  const s = S.stats[id] || (S.stats[id] = { n: 0, ok: 0, last: date, lastOk: false });
  s.n++; if (ok) s.ok++; s.last = date; s.lastOk = ok;
  const d = S.days[date] || (S.days[date] = { n: 0, ok: 0 });
  d.n++; if (ok) d.ok++;
  save();
}

function streak() {
  const d = new Date();
  if (!S.days[dstr(d)]) d.setDate(d.getDate() - 1);
  let n = 0;
  while (S.days[dstr(d)]) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function totals() {
  let n = 0, ok = 0, learned = 0;
  for (const s of Object.values(S.stats)) { n += s.n; ok += s.ok; if (s.ok) learned++; }
  return { n, ok, learned, rate: n ? Math.round(ok / n * 100) : null };
}

// ---------- 画面 ----------
function setTop(showBack) { $back.hidden = !showBack; window.scrollTo(0, 0); }

function newsHtml() {
  if (!VERSION || S.seenVersion === VERSION) return '';
  return `<div class="card news"><p>🆕 <b>バージョン ${esc(VERSION)} になりました</b><br>${esc(window.APP_NEWS || '')}</p>
    <button id="newsClose" aria-label="とじる">✕</button></div>`;
}
if (!S.seenVersion) { S.seenVersion = Object.keys(S.stats).length ? '' : VERSION; save(); }

const WD = ['日', '月', '火', '水', '木', '金', '土'];

function home() {
  setTop(false);
  const t = totals();
  const d = new Date();
  const evs = activeEvents();
  const r = ensureTodayRound();
  const dl = daily();
  const todayN = dl.rounds.reduce((a, x) => a + x.answers.filter(v => v !== null).length, 0);
  const todayOk = dl.rounds.reduce((a, x) => a + x.answers.filter(v => v === true).length, 0);
  const wrongCount = Object.values(S.stats).filter(s => !s.lastOk).length;

  const countSel = [1, 2, 3, 4, 5].map(n =>
    `<button class="cnt${S.settings.count === n ? ' on' : ''}" data-count="${n}">${n}</button>`).join('');

  let quizCard;
  if (r && !roundDone(r)) {
    const done = r.answers.filter(a => a !== null).length;
    quizCard = `
      <div class="card today">
        <div class="label">${dl.rounds.length > 1 ? 'つぎのセット' : 'きょうのマナークイズ'}</div>
        <h2>${r.ids.length}問${done ? `（${done}問 回答ずみ）` : ''}</h2>
        <ul class="reasons">${r.reasons.map((x, i) => `<li>${r.answers[i] === null ? '・' : r.answers[i] ? '⭕' : '❌'} ${esc(x)}</li>`).join('')}</ul>
        ${done ? '' : `<div class="cntrow"><span>問題数</span>${countSel}</div>`}
        <a class="btn pri wide" href="#play">${done ? '▶ つづきから' : '▶ はじめる'}</a>
      </div>`;
  } else {
    quizCard = `
      <div class="card today">
        <span class="done-badge">✔ きょうは ${todayN}問中 ${todayOk}問 正解</span>
        <h2>おつかれさま！</h2>
        <p class="muted">学びたいだけ、何セットでもチャレンジできます。</p>
        <div class="cntrow"><span>問題数</span>${countSel}</div>
        <button class="btn pri wide" id="moreBtn">▶ もう1セット</button>
      </div>`;
  }

  $app.innerHTML = `
    ${newsHtml()}
    <div class="dayhead">
      <div class="date">${d.getMonth() + 1}月${d.getDate()}日（${WD[d.getDay()]}）</div>
      <div class="evs">${evs.map((e, i) => `<span class="ev"${i >= 4 ? ' hidden' : ''}>${e.icon} ${esc(e.name)}${e.label && e.label !== `${d.getMonth() + 1}/${d.getDate()}` ? `<small> ${esc(e.label)}</small>` : ''}</span>`).join('')}${evs.length > 4 ? `<button class="ev more" id="evMore">ほか${evs.length - 4}件 ▾</button>` : ''}</div>
    </div>
    ${quizCard}
    <div class="homebtns">
      ${Object.keys(S.stats).length ? `<a class="btn wide" href="#learned">📚 学習したマナーを見返す（${Object.keys(S.stats).length}）</a>` : ''}
      ${wrongCount ? `<button class="btn wide" id="reviewBtn">🔁 まちがえたマナーを復習（${wrongCount}）</button>` : ''}
    </div>
    <div class="hello">
      <div class="stat"><b>${t.learned}<small>/${M.length}</small></b><span>正解したマナー</span></div>
      <div class="stat"><b>${streak()}</b><span>れんぞく日数</span></div>
      <div class="stat"><b>${t.rate == null ? '—' : t.rate + '%'}</b><span>正解率</span></div>
    </div>`;

  $app.querySelectorAll('[data-count]').forEach(b => b.addEventListener('click', () => {
    S.settings.count = +b.dataset.count; save(); home();
  }));
  const evMore = $app.querySelector('#evMore');
  if (evMore) evMore.addEventListener('click', () => { $app.querySelectorAll('.ev[hidden]').forEach(x => { x.hidden = false; }); evMore.remove(); });
  const more = $app.querySelector('#moreBtn');
  if (more) more.addEventListener('click', () => { if (newRound()) go('play'); });
  const rv = $app.querySelector('#reviewBtn');
  if (rv) rv.addEventListener('click', () => {
    const cur = curRound();
    if (cur && !roundStarted(cur)) daily().rounds.pop();
    const nr = newRound('review');
    if (nr) { nr.review = true; save(); go('play'); }
  });
}

function detailHtml(m) {
  return `
    <section class="sub why"><h4><span class="tag">？</span>なぜ必要なの？${sayBtn('なぜ必要なの？ ' + m.why.join(' '))}</h4>
      <ul>${m.why.map(t => `<li>${esc(t)}</li>`).join('')}</ul></section>
    <section class="sub how"><h4><span class="tag">✓</span>どうすればいい？${sayBtn('どうすればいい？ ' + m.how.map((t, i) => (i + 1) + '。' + t).join(' '))}</h4>
      <ol class="steps">${m.how.map(t => `<li>${esc(t)}</li>`).join('')}</ol></section>
    <section class="sub ng"><h4><span class="tag">✕</span>こんなのはNG</h4><p>${esc(m.ng)}</p></section>
    <section class="sub point"><h4><span class="tag">💡</span>ワンポイント</h4><p>${esc(m.point)}</p></section>`;
}

function play() {
  const r = curRound();
  if (!r) return go('');
  const k = r.answers.findIndex(a => a === null);
  if (k < 0) return result();
  setTop(true);
  const m = byId[r.ids[k]];
  const c = catColor(m);
  const order = shuffle(m.quiz.c.map((t, i) => ({ t, i })));
  $app.innerHTML = `
    <div class="qprog">${r.ids.map((_, i) => `<span class="${i < k ? (r.answers[i] ? 'ok' : 'ng') : i === k ? 'cur' : ''}"></span>`).join('')}</div>
    <div class="card quiz" style="border-top:8px solid ${c}">
      <div class="qhead"><span class="muted">${k + 1} / ${r.ids.length}</span><span class="reason">${esc(r.reasons[k])}</span></div>
      <div class="scene">📍 ${esc(m.scene)}</div>
      <p class="q">${esc(m.quiz.q)}${sayBtn(m.quiz.q + '。' + order.map((o, j) => 'ABC'[j] + '、' + o.t).join('。'))}</p>
      <div class="choices">
        ${order.map((o, j) => `<button class="choice" data-i="${o.i}"><span class="mk">${'ABC'[j]}</span><span>${esc(o.t)}</span></button>`).join('')}
      </div>
      <div id="fb"></div>
    </div>`;
  const fb = $app.querySelector('#fb');
  $app.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => {
    const ok = +b.dataset.i === m.quiz.a;
    r.answers[k] = ok; record(m.id, ok);
    $app.querySelectorAll('.choice').forEach(x => {
      x.disabled = true;
      if (+x.dataset.i === m.quiz.a) x.classList.add('ok');
    });
    if (!ok) b.classList.add('ng');
    const last = k + 1 >= r.ids.length;
    fb.innerHTML = `
      <div class="feedback ${ok ? 'ok' : 'ng'}"><b>${ok ? '⭕ 正解！' : '❌ ざんねん'}</b><br>${esc(m.quiz.e)}</div>
      <details class="detail" ${ok ? '' : 'open'}>
        <summary>
          <span class="sum-ic">📖</span>
          <span class="sum-tx"><b class="sum-open">解説を読む</b><b class="sum-close">解説をとじる</b>
            <small>${m.icon} ${esc(m.title)}｜なぜ必要？どうすればいい？</small></span>
          <span class="sum-arrow">▼</span>
        </summary>
        ${detailHtml(m)}
      </details>
      <button class="btn blue wide" id="nx">${last ? '結果を見る' : 'つぎの問題 →'}</button>`;
    fb.querySelector('#nx').addEventListener('click', () => play());
  }));
}

function result() {
  setTop(true);
  const r = curRound();
  const ok = r.answers.filter(Boolean).length;
  const msg = ok === r.ids.length ? '🎉 全問正解！' : ok >= r.ids.length / 2 ? '👍 よくできました' : '📖 解説を読みなおしておこう';
  $app.innerHTML = `
    <div class="card center">
      <div class="muted">結果</div>
      <div class="score">${ok} / ${r.ids.length}</div>
      <p><b>${msg}</b></p>
    </div>
    <div class="card">
      <b>きょうのマナー</b>
      <div class="list">${r.ids.map((id, i) => { const m = byId[id]; return `
        <a class="item" style="--c:${catColor(m)}" href="#m/${id}">
          <span class="ic">${r.answers[i] ? '⭕' : '❌'}</span>
          <span class="tt">${m.icon} ${esc(m.title)}<small>${esc(r.reasons[i])}</small></span>
          <span class="muted">›</span>
        </a>`; }).join('')}</div>
    </div>
    <div class="row"><button class="btn pri" id="more">もう1セット</button><a class="btn" href="#">ホームへ</a></div>`;
  $app.querySelector('#more').addEventListener('click', () => { if (newRound()) play(); else go(''); });
}

// ---------- 学習したマナーの一覧 ----------
const LV = { q: '', f: 'all', sort: 'recent' }; // 一覧の表示条件（画面を行き来しても保つ）
function learnedList() {
  const q = LV.q.trim().toLowerCase();
  let list = M.filter(m => S.stats[m.id]);
  if (LV.f === 'ok') list = list.filter(m => S.stats[m.id].lastOk);
  else if (LV.f === 'ng') list = list.filter(m => !S.stats[m.id].lastOk);
  else if (LV.f !== 'all') list = list.filter(m => m.cat === LV.f);
  if (q) list = list.filter(m => [m.title, m.scene, m.point, m.ng, ...m.how, ...m.why].join(' ').toLowerCase().includes(q));
  if (LV.sort === 'recent') list.sort((a, b) => S.stats[b.id].last.localeCompare(S.stats[a.id].last) || b.id - a.id);
  else if (LV.sort === 'weak') list.sort((a, b) => (S.stats[a.id].ok / S.stats[a.id].n) - (S.stats[b.id].ok / S.stats[b.id].n) || a.id - b.id);
  return list;
}
function learned() {
  setTop(true);
  const all = M.filter(m => S.stats[m.id]);
  if (!all.length) {
    $app.innerHTML = `<div class="card center"><h2>📚 学習したマナー</h2><p class="muted">クイズに答えたマナーが、ここに表示されます。</p><a class="btn pri" href="#">ホームへ</a></div>`;
    return;
  }
  const ngN = all.filter(m => !S.stats[m.id].lastOk).length;
  const cats = Object.entries(CAT).filter(([k]) => all.some(m => m.cat === k));
  $app.innerHTML = `
    <div class="card">
      <div class="lhead"><b>📚 学習したマナー</b><span class="muted">${all.length} / ${M.length}</span></div>
      <input type="search" id="lq" class="search" placeholder="🔍 ことばでさがす（例：電車、敬語）" value="${esc(LV.q)}">
      <div class="chips">
        <button data-f="all">すべて</button>
        <button data-f="ok">⭕ 正解</button>
        ${ngN ? `<button data-f="ng">❌ まちがえた（${ngN}）</button>` : ''}
        ${cats.map(([k, c]) => `<button data-f="${k}">${c.icon} ${c.name}</button>`).join('')}
      </div>
      <div class="sortrow"><span class="muted">ならべかた</span>
        <select id="ls">
          <option value="recent">最近学んだ順</option>
          <option value="weak">苦手な順</option>
          <option value="num">番号順</option>
        </select></div>
    </div>
    <div class="list" id="ll"></div>`;
  const $ll = $app.querySelector('#ll');
  const draw = () => {
    $app.querySelectorAll('.chips button').forEach(b => b.classList.toggle('on', b.dataset.f === LV.f));
    const list = learnedList();
    $ll.innerHTML = list.length ? list.map(m => { const st = S.stats[m.id]; return `
      <a class="item" style="--c:${catColor(m)}" href="#m/${m.id}">
        <span class="ic">${m.icon}</span>
        <span class="tt">${esc(m.title)}<small>${CAT[m.cat].name}・${st.last.slice(5).replace('-', '/')}・${st.n}回中${st.ok}回正解</small></span>
        <span class="badge ${st.lastOk ? 'ok' : 'ng'}">${st.lastOk ? '⭕' : '❌'}</span>
      </a>`; }).join('') : '<p class="muted center">見つかりませんでした</p>';
  };
  $app.querySelector('#ls').value = LV.sort;
  $app.querySelector('#lq').addEventListener('input', e => { LV.q = e.target.value; draw(); });
  $app.querySelector('#ls').addEventListener('change', e => { LV.sort = e.target.value; draw(); });
  $app.querySelectorAll('.chips button').forEach(b => b.addEventListener('click', () => {
    LV.f = LV.f === b.dataset.f ? 'all' : b.dataset.f; draw();
  }));
  draw();
}

function lesson(id) {
  const m = byId[id];
  if (!m) return go('');
  setTop(true);
  const c = catColor(m);
  const s = S.stats[id];
  $app.innerHTML = `
    <div class="card lesson-head" style="--cat:${c}">
      <span class="chip" style="--cat:${c}">${CAT[m.cat].icon} ${CAT[m.cat].name}</span>
      <div class="big-icon">${m.icon}</div>
      <h2>${esc(m.title)}</h2>
      <p class="scene">📍 こんなとき：${esc(m.scene)}</p>
      ${s ? `<p class="muted">これまで ${s.n}回中 ${s.ok}回 正解</p>` : ''}
    </div>
    <div class="card">${detailHtml(m)}</div>
    <div class="card quiz"><b>✏️ クイズ</b><p class="q" style="margin-top:6px">${esc(m.quiz.q)}</p>
      <p>こたえ：<b>${esc(m.quiz.c[m.quiz.a])}</b><br><span class="muted">${esc(m.quiz.e)}</span></p></div>
    ${navHtml(id)}`;
}
// 一覧から開いたときは、一覧の順番で前後に進める
function navHtml(id) {
  if (!S.stats[id]) return '';
  const list = learnedList().map(m => m.id);
  const i = list.indexOf(id);
  if (i < 0) return '<div class="navrow"><a class="btn small" href="#learned">📚 一覧へ</a></div>';
  return `<div class="navrow">
    ${i > 0 ? `<a class="btn small" href="#m/${list[i - 1]}" data-rep>‹ 前</a>` : '<span></span>'}
    <a class="btn small" href="#learned">📚 一覧へ（${i + 1}/${list.length}）</a>
    ${i < list.length - 1 ? `<a class="btn small" href="#m/${list[i + 1]}" data-rep>次 ›</a>` : '<span></span>'}
  </div>`;
}

function settings() {
  setTop(true);
  const sp = 'speechSynthesis' in window;
  $app.innerHTML = `
    <div class="card">
      <b>⚙️ せってい</b>
      <label class="setting"><div>🔊 読み上げボタン<small>問題や解説を声で読みます${sp ? '' : '（この端末では使えません）'}</small></div>
        <input type="checkbox" class="switch" id="sSpeech" ${S.settings.speech ? 'checked' : ''} ${sp ? '' : 'disabled'}></label>
    </div>
    <div class="card">
      <b>記録</b>
      <p class="muted">学習の記録は、この端末のブラウザに保存されています。</p>
      <button class="btn small" id="reset" style="color:var(--ng)">記録をすべて消す</button>
    </div>
    <p class="muted center">全${M.length}マナー収録　バージョン ${esc(VERSION)}<br>
      <a href="https://github.com/4r4ki/manner-renshu/blob/main/CHANGELOG.md" target="_blank" rel="noopener" style="text-decoration:underline">更新りれき</a></p>`;
  $app.querySelector('#sSpeech').addEventListener('change', e => { S.settings.speech = e.target.checked; save(); });
  $app.querySelector('#reset').addEventListener('click', () => {
    if (confirm('クイズの記録をすべて消します。よろしいですか？')) {
      S = { stats: {}, days: {}, daily: null, settings: S.settings, seenVersion: VERSION }; save(); go('');
    }
  });
}

// ---------- ルーター ----------
function go(h) { if (location.hash.slice(1) === h) route(); else location.hash = h; }
function route() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  const h = location.hash.slice(1);
  let mm;
  if ((mm = h.match(/^m\/(\d+)$/))) lesson(+mm[1]);
  else if (h === 'play') play();
  else if (h === 'learned') learned();
  else if (h === 'settings') settings();
  else home();
}
document.getElementById('settingsBtn').addEventListener('click', () => go('settings'));
let depth = 0; // アプリ内で進んだ画面の数
window.addEventListener('hashchange', () => { depth++; });
$back.addEventListener('click', () => {
  const h = location.hash.slice(1);
  if (h === 'learned' || h === 'play' || h === 'settings' || !depth) return go('');
  history.back();
});
// 前後ボタンは履歴をふやさない
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-rep]');
  if (a) { e.preventDefault(); location.replace(a.getAttribute('href')); }
});
document.addEventListener('click', e => {
  const b = e.target.closest('[data-say]');
  if (b) { e.preventDefault(); speak(b.dataset.say); }
  if (e.target.id === 'newsClose') { S.seenVersion = VERSION; save(); e.target.closest('.news').remove(); }
});
window.addEventListener('hashchange', route);
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && today() !== lastDay) { lastDay = today(); route(); }
});
// テスト用：日付を指定して出題を確認（コンソールで manner.preview('2026-01-01')）
window.manner = { activeEvents, preview: (date, n = 5) => activeEvents(date).map(e => `${e.icon}${e.name}: ${e.ids.map(i => byId[i].title).join(' / ')}`) };
route();
})();
