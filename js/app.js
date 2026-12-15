(() => {
'use strict';

const M = window.MANNERS;
const CAT = window.CATEGORIES;
const byId = Object.fromEntries(M.map(m => [m.id, m]));
const KEY = 'manner-renshu-v1';
const $app = document.getElementById('app');
const $back = document.getElementById('backBtn');

// ---------- 保存データ ----------
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.learned) return Object.assign({ settings: {} }, s);
  } catch (e) { /* こわれていたら作り直す */ }
  return { learned: {}, settings: {} };
}
let S = load();
S.settings = Object.assign({ speech: true, unlimited: false }, S.settings);
const save = () => localStorage.setItem(KEY, JSON.stringify(S));

function dstr(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
const today = () => dstr();
const isLearned = id => !!S.learned[id];
const learnedIds = () => M.filter(m => isLearned(m.id)).map(m => m.id);
const learnedToday = () => M.filter(m => S.learned[m.id] === today());
const nextManner = () => M.find(m => !isLearned(m.id)) || null;

// きょう新しく学べるか（1日1つ）
function canLearnNew() {
  if (!nextManner()) return false;
  return S.settings.unlimited || learnedToday().length === 0;
}
// 見てもいいマナー：おぼえたもの＋きょう学べる次のマナー
function isOpen(id) {
  if (isLearned(id)) return true;
  const n = nextManner();
  return !!n && n.id === id && canLearnNew();
}

function streak() {
  const days = new Set(Object.values(S.learned));
  const d = new Date();
  if (!days.has(dstr(d))) d.setDate(d.getDate() - 1); // きょうまだでも、きのうまで続いていればOK
  let n = 0;
  while (days.has(dstr(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

// ---------- 小道具 ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const catColor = m => CAT[m.cat].color;

let voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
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
  ? `<button class="btn small say" data-say="${esc(text)}">🔊 よむ</button>` : '';

// ---------- 画面 ----------
function setTop(showBack) { $back.hidden = !showBack; window.scrollTo(0, 0); }

function home() {
  setTop(false);
  const total = M.length;
  const done = learnedIds().length;
  const next = nextManner();
  const todays = learnedToday();
  let main;

  if (next && canLearnNew()) {
    main = `
      <div class="card today" style="--cat:${catColor(next)}">
        <div class="label">きょうのマナー　#${next.id}</div>
        <div class="big-icon">${next.icon}</div>
        <span class="chip" style="--cat:${catColor(next)}">${CAT[next.cat].icon} ${CAT[next.cat].name}</span>
        <h2>${esc(next.title)}</h2>
        <p class="scene">📍 ${esc(next.scene)}</p>
        <a class="btn pri wide" href="#m/${next.id}">▶ きょうのマナーを学ぶ</a>
      </div>`;
  } else if (next) {
    const t = todays[todays.length - 1];
    main = `
      <div class="card today" style="--cat:${catColor(t)}">
        <span class="done-badge">✔ きょうはクリア！</span>
        <div class="big-icon">${t.icon}</div>
        <h2>${esc(t.title)}</h2>
        <p class="scene">きょう学んだマナーを、さっそく使ってみよう。</p>
        <a class="btn wide" href="#m/${t.id}">もう一度よむ</a>
        <div class="tomorrow">🌙 あしたのマナーは <b>#${next.id}</b>。なにが出るかは、あしたのおたのしみ！</div>
      </div>`;
  } else {
    // ぜんぶおぼえたら、日がわりでふりかえり
    const n = Math.floor(new Date(today()).getTime() / 86400000);
    const r = M[n % M.length];
    main = `
      <div class="card today" style="--cat:${catColor(r)}">
        <span class="done-badge">🏆 ${total}こ ぜんぶクリア！</span>
        <div class="label" style="margin-top:8px">きょうのふりかえり</div>
        <div class="big-icon">${r.icon}</div>
        <h2>${esc(r.title)}</h2>
        <p class="scene">📍 ${esc(r.scene)}</p>
        <a class="btn pri wide" href="#m/${r.id}">ふりかえる</a>
      </div>`;
  }

  const stamps = M.map(m => {
    if (isLearned(m.id)) return `<a class="stamp on" style="--c:${catColor(m)}" href="#m/${m.id}" title="${esc(m.title)}">${m.icon}</a>`;
    const isNext = next && next.id === m.id && canLearnNew();
    return isNext ? `<a class="stamp next" href="#m/${m.id}">${m.id}</a>` : `<span class="stamp">${m.id}</span>`;
  }).join('');

  $app.innerHTML = `
    <div class="hello">
      <div class="stat"><b>${done}<small style="font-size:14px">/${total}</small></b><span>おぼえたマナー</span></div>
      <div class="stat"><b>${streak()}</b><span>れんぞく日数🔥</span></div>
      <div class="stat"><b>${S.bestQuiz != null ? S.bestQuiz + '点' : '—'}</b><span>クイズさいこう</span></div>
    </div>
    ${newsHtml()}
    ${main}
    <div class="menu">
      <a class="btn" href="#list"><i>📖</i>マナーずかん</a>
      <a class="btn" href="#quiz"><i>✏️</i>ふりかえりクイズ</a>
    </div>
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:8px">
        <b>スタンプカード</b><span class="muted">1日1こ、スタンプをあつめよう</span>
      </div>
      <div class="stamps">${stamps}</div>
    </div>`;
}

// アップデートのおしらせ（はじめて使う人には出さない）
const VERSION = window.APP_VERSION || '';
if (!S.seenVersion) {
  S.seenVersion = Object.keys(S.learned).length ? '' : VERSION;
  save();
}
function newsHtml() {
  if (!VERSION || S.seenVersion === VERSION) return '';
  return `<div class="card news"><p>🆕 <b>バージョン ${esc(VERSION)} になりました</b><br>${esc(window.APP_NEWS || '')}</p>
    <button id="newsClose" aria-label="とじる">✕</button></div>`;
}
document.addEventListener('click', e => {
  if (e.target.id !== 'newsClose') return;
  S.seenVersion = VERSION; save();
  e.target.closest('.news').remove();
});

function lesson(id) {
  const m = byId[id];
  if (!m) return go('');
  setTop(true);
  if (!isOpen(id)) {
    $app.innerHTML = `
      <div class="card center">
        <div style="font-size:64px">🔒</div>
        <h2>#${id} はまだひみつ</h2>
        <p class="muted">マナーは1日1つずつ。<br>順番に学んでいくと、ここが開くよ。</p>
        <a class="btn pri" href="#">ホームへ</a>
      </div>`;
    return;
  }
  const c = catColor(m);
  const isNew = !isLearned(id);
  const quizOrder = shuffle(m.quiz.c.map((t, i) => ({ t, i })));
  const learned = learnedIds();
  const pos = learned.indexOf(id);
  const prev = !isNew && pos > 0 ? learned[pos - 1] : null;
  const nxt = !isNew && pos >= 0 && pos < learned.length - 1 ? learned[pos + 1] : null;

  $app.innerHTML = `
    <div class="card lesson-head" style="--cat:${c}">
      <span class="chip" style="--cat:${c}">${CAT[m.cat].icon} ${CAT[m.cat].name}</span>
      <span class="muted">　#${m.id}</span>
      <div class="big-icon">${m.icon}</div>
      <h2>${esc(m.title)}</h2>
      <p class="scene">📍 こんなとき：${esc(m.scene)}</p>
    </div>

    <section class="card sec why">
      <h3><span class="tag">？</span>なぜ必要なの？${sayBtn('なぜ必要なの？ ' + m.why.join(' '))}</h3>
      <ul>${m.why.map(t => `<li>${esc(t)}</li>`).join('')}</ul>
    </section>

    <section class="card sec how">
      <h3><span class="tag">✓</span>どうすればいい？${sayBtn('どうすればいい？ ' + m.how.map((t, i) => (i + 1) + '。' + t).join(' '))}</h3>
      <ol class="steps">${m.how.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
    </section>

    <section class="card sec ng">
      <h3><span class="tag">✕</span>こんなのはNG${sayBtn('こんなのはエヌジー。' + m.ng)}</h3>
      <p>${esc(m.ng)}</p>
    </section>

    <section class="card sec point">
      <h3><span class="tag">💡</span>ワンポイント${sayBtn('ワンポイント。' + m.point)}</h3>
      <p>${esc(m.point)}</p>
    </section>

    <section class="card quiz" id="quiz">
      <h3>✏️ かくにんクイズ</h3>
      <p class="q">${esc(m.quiz.q)}</p>
      <div class="choices">
        ${quizOrder.map((o, k) => `<button class="choice" data-i="${o.i}"><span class="mk">${'ABC'[k]}</span><span>${esc(o.t)}</span></button>`).join('')}
      </div>
      <div id="fb"></div>
    </section>

    <div class="navrow">
      ${prev ? `<a class="btn small" href="#m/${prev}">← #${prev}</a>` : '<span></span>'}
      <a class="btn small" href="#list">📖 ずかん</a>
      ${nxt ? `<a class="btn small" href="#m/${nxt}">#${nxt} →</a>` : '<span></span>'}
    </div>`;

  const fb = $app.querySelector('#fb');
  $app.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.i;
    const right = i === m.quiz.a;
    if (right) {
      $app.querySelectorAll('.choice').forEach(x => {
        x.disabled = true;
        if (+x.dataset.i === m.quiz.a) x.classList.add('ok');
      });
      fb.innerHTML = `
        <div class="feedback ok"><b>⭕ せいかい！</b><br>${esc(m.quiz.e)}</div>
        <div style="margin-top:12px">
          ${isNew ? `<button class="btn green wide" id="stampBtn">🌸 おぼえた！スタンプをおす</button>`
                  : `<a class="btn wide" href="#">ホームへ</a>`}
        </div>`;
      const sb = fb.querySelector('#stampBtn');
      if (sb) sb.addEventListener('click', () => learn(m));
    } else {
      b.classList.add('ng'); b.disabled = true;
      fb.innerHTML = `<div class="feedback ng"><b>❌ ざんねん</b><br>上の説明をもう一度読んで、ほかのこたえをえらんでみよう。</div>`;
    }
  }));
}

function learn(m) {
  S.learned[m.id] = today();
  save();
  const done = learnedIds().length;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `
    <div class="box">
      <div class="big-stamp" style="border-color:${catColor(m)};color:${catColor(m)}">${m.icon}<small>${today().slice(5).replace('-', '/')}</small></div>
      <h2 style="margin:6px 0">よくできました！</h2>
      <p>「${esc(m.title)}」をおぼえたよ。<br>これで <b>${done}</b> / ${M.length} こ！</p>
      <p class="muted">${done === M.length ? '🏆 ぜんぶのマナーをおぼえたね！すごい！' : 'きょう家族に、学んだマナーを話してみよう。'}</p>
      <button class="btn pri wide">ホームへ</button>
    </div>`;
  document.body.appendChild(ov);
  if (S.settings.speech) speak('よくできました！');
  ov.querySelector('button').addEventListener('click', () => { ov.remove(); go(''); });
}

let listFilter = 'all';
function list() {
  setTop(true);
  const done = learnedIds().length;
  const filt = Object.entries(CAT).map(([k, c]) =>
    `<button data-f="${k}" class="${listFilter === k ? 'on' : ''}">${c.icon} ${c.name}</button>`).join('');
  const items = M.filter(m => listFilter === 'all' || m.cat === listFilter).map(m => {
    const c = catColor(m);
    if (isOpen(m.id)) {
      return `<a class="item" style="--c:${c};text-decoration:none;color:inherit" href="#m/${m.id}">
        <span class="ic">${m.icon}</span>
        <span class="tt">${esc(m.title)}<small>#${m.id}・${CAT[m.cat].name}${isLearned(m.id) ? '　🌸 ' + S.learned[m.id].replace(/-/g, '/') : '　✨ きょうのマナー'}</small></span>
      </a>`;
    }
    return `<div class="item locked"><span class="ic">🔒</span><span class="tt">？？？<small>#${m.id}・${CAT[m.cat].name}</small></span></div>`;
  }).join('');
  $app.innerHTML = `
    <div class="card">
      <b>📖 マナーずかん</b>
      <div class="progress"><div style="width:${done / M.length * 100}%"></div></div>
      <span class="muted">${done} / ${M.length} こ おぼえた</span>
    </div>
    <div class="filters"><button data-f="all" class="${listFilter === 'all' ? 'on' : ''}">ぜんぶ</button>${filt}</div>
    <div class="list">${items}</div>`;
  $app.querySelectorAll('.filters button').forEach(b => b.addEventListener('click', () => { listFilter = b.dataset.f; list(); }));
}

function quiz() {
  setTop(true);
  const pool = learnedIds();
  if (pool.length === 0) {
    $app.innerHTML = `
      <div class="card center">
        <div style="font-size:56px">✏️</div>
        <h2>ふりかえりクイズ</h2>
        <p class="muted">おぼえたマナーから出題されるよ。<br>まずは「きょうのマナー」を学んでみよう！</p>
        <a class="btn pri" href="#">ホームへ</a>
      </div>`;
    return;
  }
  const qs = shuffle(pool).slice(0, 5).map(id => byId[id]);
  let k = 0, score = 0;
  const miss = [];

  function show() {
    const m = qs[k];
    const order = shuffle(m.quiz.c.map((t, i) => ({ t, i })));
    $app.innerHTML = `
      <div class="card quiz" style="border-top:8px solid ${catColor(m)}">
        <div class="muted">ふりかえりクイズ　${k + 1} / ${qs.length}</div>
        <h3 style="margin-top:6px">${m.icon} ${esc(m.title)}</h3>
        <p class="q">${esc(m.quiz.q)}</p>
        <div class="choices">
          ${order.map((o, j) => `<button class="choice" data-i="${o.i}"><span class="mk">${'ABC'[j]}</span><span>${esc(o.t)}</span></button>`).join('')}
        </div>
        <div id="fb"></div>
      </div>`;
    const fb = $app.querySelector('#fb');
    $app.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => {
      const right = +b.dataset.i === m.quiz.a;
      if (right) score++; else miss.push(m);
      $app.querySelectorAll('.choice').forEach(x => {
        x.disabled = true;
        if (+x.dataset.i === m.quiz.a) x.classList.add('ok');
      });
      if (!right) b.classList.add('ng');
      fb.innerHTML = `
        <div class="feedback ${right ? 'ok' : 'ng'}"><b>${right ? '⭕ せいかい！' : '❌ ざんねん'}</b><br>${esc(m.quiz.e)}</div>
        <button class="btn blue wide" style="margin-top:12px" id="nx">${k + 1 < qs.length ? 'つぎへ →' : 'けっかを見る'}</button>`;
      fb.querySelector('#nx').addEventListener('click', () => { k++; k < qs.length ? show() : result(); });
    }));
  }

  function result() {
    const pt = Math.round(score / qs.length * 100);
    if (qs.length >= 5 && (S.bestQuiz == null || pt > S.bestQuiz)) { S.bestQuiz = pt; save(); }
    const msg = pt === 100 ? '🎉 パーフェクト！マナー名人だね！' : pt >= 60 ? '👍 よくできました！' : '📖 まちがえたマナーを読みなおそう！';
    $app.innerHTML = `
      <div class="card center">
        <div class="muted">ふりかえりクイズ けっか</div>
        <div style="font-size:56px;font-weight:800;line-height:1.3">${score} / ${qs.length}</div>
        <p><b>${msg}</b></p>
        ${qs.length < 5 ? '<p class="muted">（マナーを5こおぼえると、さいこう点が記録されるよ）</p>' : ''}
      </div>
      ${miss.length ? `<div class="card"><b>読みなおそう</b><div class="list" style="margin-top:8px">${miss.map(m => `
        <a class="item" style="--c:${catColor(m)};text-decoration:none;color:inherit" href="#m/${m.id}"><span class="ic">${m.icon}</span><span class="tt">${esc(m.title)}</span></a>`).join('')}</div></div>` : ''}
      <div class="row"><button class="btn blue" id="again">もう一回</button><a class="btn" href="#">ホームへ</a></div>`;
    $app.querySelector('#again').addEventListener('click', quiz);
  }
  show();
}

function settings() {
  setTop(true);
  const sp = 'speechSynthesis' in window;
  $app.innerHTML = `
    <div class="card">
      <b>⚙️ せってい</b>
      <label class="setting"><div>🔊 読み上げボタン<small>説明を声で読んでくれます${sp ? '' : '（この端末では使えません）'}</small></div>
        <input type="checkbox" class="switch" id="sSpeech" ${S.settings.speech ? 'checked' : ''} ${sp ? '' : 'disabled'}></label>
      <label class="setting"><div>⏩ 1日に何こでも進める<small>おうちの人向け。オフにすると「1日1つ」になります</small></div>
        <input type="checkbox" class="switch" id="sUnl" ${S.settings.unlimited ? 'checked' : ''}></label>
    </div>
    <div class="card">
      <b>きろく</b>
      <p class="muted">学習の記録は、この端末のブラウザに保存されています。</p>
      <button class="btn small" id="reset" style="color:var(--ng)">きろくをすべて消す</button>
    </div>
    <p class="muted center">全${M.length}マナー収録　バージョン ${esc(VERSION)}<br>
      <a href="https://github.com/4r4ki/manner-renshu/blob/main/CHANGELOG.md" target="_blank" rel="noopener" style="text-decoration:underline">更新りれき</a></p>`;
  $app.querySelector('#sSpeech').addEventListener('change', e => { S.settings.speech = e.target.checked; save(); });
  $app.querySelector('#sUnl').addEventListener('change', e => { S.settings.unlimited = e.target.checked; save(); });
  $app.querySelector('#reset').addEventListener('click', () => {
    if (confirm('おぼえたマナーとクイズの記録をすべて消します。よろしいですか？')) {
      S = { learned: {}, settings: S.settings, seenVersion: VERSION }; save(); go('');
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
  else if (h === 'list') list();
  else if (h === 'quiz') quiz();
  else if (h === 'settings') settings();
  else home();
}
document.getElementById('settingsBtn').addEventListener('click', () => go('settings'));
$back.addEventListener('click', () => (history.length > 1 ? history.back() : go('')));
$app.addEventListener('click', e => {
  const b = e.target.closest('[data-say]');
  if (b) speak(b.dataset.say);
});
window.addEventListener('hashchange', route);
// 日付がかわったら（アプリを開きっぱなしでも）ホームを更新
let lastDay = today();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && today() !== lastDay) { lastDay = today(); route(); }
});
route();
})();
