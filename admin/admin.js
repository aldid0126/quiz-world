/* 퀴즈 관리. 읽고 쓰는 권한은 서버(0002_live_quizzes.sql)가 판단한다. 이 화면은 보여 줄 뿐이다. */
(async () => {
  const D = window.ADMIN, $ = s => document.querySelector(s), app = $('#app'), dlg = $('#dlg');
  const sb = window.supabase.createClient(D.url, D.key, { auth: { flowType: 'pkce', storageKey: 'quizworld.admin' } });
  const LANGS = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어', es: '스페인어', de: '독일어', fr: '프랑스어', ru: '러시아어', hi: '힌디어' };
  const LV = { 1: '쉬움', 2: '보통', 3: '어려움' };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' });
  let rows = [], hidden = [], tab = 'draft', country = '', word = '', tt = 0;
  const lang = {}; // 카드마다 보고 있는 언어

  const toast = s => { $('#toast').textContent = s; clearTimeout(tt); tt = setTimeout(() => { $('#toast').textContent = ''; }, 3500); };
  const why = e => e.code === '23505' ? '같은 문제가 이미 있어요.' : e.code === '23514' ? '빈칸이 있거나 보기·날짜가 맞지 않아요.' : e.code === '42501' ? '권한이 없어요. 다시 로그인해 주세요.' : '서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.';
  const must = ({ data, error }) => { if (error) throw error; return data; };
  const place = r => r.c ? `${D.countries[r.c] || r.c}${r.city ? ' ' + (D.cities[r.city] || r.city) : ''}` : '세계 상식';
  const ended = r => r.status === 'off' || (r.ends_on && r.ends_on < today());
  const group = r => r.status === 'draft' ? 'draft' : ended(r) ? 'end' : 'live';
  const kids = r => Object.keys(LANGS).filter(l => r.tr[l]);
  const link = u => { try { const x = new URL(u); return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : ''; } catch { return ''; } };

  const warns = r => {
    const w = [], miss = Object.keys(LANGS).filter(l => !r.tr[l]), hosts = new Set((r.sources || []).map(s => link(s.u)).filter(Boolean).map(u => new URL(u).hostname));
    if (miss.length) w.push(`번역이 없는 언어: ${miss.map(l => LANGS[l]).join(', ')}. 이 언어를 쓰는 사람에게는 나오지 않아요.`);
    if (hosts.size < 2) w.push('서로 다른 출처가 두 곳보다 적어요. 정답이 맞는지 직접 확인해 주세요.');
    if (r.topic === 'trend' && !r.ends_on) w.push('유행 문제인데 끝나는 날이 없어요.');
    return w;
  };

  const card = r => {
    const l = r.tr[lang[r.id]] ? lang[r.id] : 'ko', t = r.tr[l], g = group(r), w = g === 'end' ? [] : warns(r);
    const when = r.starts_on || r.ends_on ? `${r.starts_on ? r.starts_on + '부터 ' : ''}${r.ends_on ? r.ends_on + '까지' : ''}` : '기간 없음';
    return `<article class="q" data-id="${esc(r.id)}">
      <p class="meta"><b>${esc(place(r))}</b><span>${esc(D.topics[r.topic] || r.topic)}</span><span>${LV[r.lv]}</span><span>${esc(when)}</span><span>${esc(r.id)}</span>${r.status === 'off' ? '<b>뺀 문제</b>' : g === 'live' && r.starts_on > today() ? '<b>아직 시작 전</b>' : ''}</p>
      <h2 lang="${l}">${esc(t.q)}</h2>
      ${t.opts ? `<ul class="opts" lang="${l}">${t.opts.map(o => `<li${o === t.a ? ' class="ok"' : ''}>${esc(o)}</li>`).join('')}</ul>` : ''}
      <dl>${t.opts ? '' : `<dt>정답</dt><dd lang="${l}"><b>${esc(t.a)}</b>${t.accept && t.accept.length ? ` (${t.accept.map(esc).join(', ')}도 정답)` : ''}</dd>`}
        <dt>힌트</dt><dd lang="${l}">${esc(t.hint)}</dd><dt>해설</dt><dd lang="${l}">${esc(t.ex)}</dd>
        <dt>출처</dt><dd>${(r.sources || []).map(s => link(s.u) ? `<a href="${esc(link(s.u))}" target="_blank" rel="noopener noreferrer">${esc(s.t || s.u)}</a>` : '').join('') || '없음'}</dd>
        ${r.note ? `<dt>메모</dt><dd>${esc(r.note)}</dd>` : ''}</dl>
      <div class="langs" role="group" aria-label="언어">${Object.keys(LANGS).map(k => `<button data-lang="${k}" aria-pressed="${k === l}"${r.tr[k] ? '' : ' disabled'}>${LANGS[k]}</button>`).join('')}</div>
      ${w.length ? `<div class="warn">${w.map(x => `<p>${esc(x)}</p>`).join('')}</div>` : ''}
      <div class="acts">${g === 'draft' ? '<button class="go" data-do="live">통과하고 공개</button>' : g === 'live' ? '<button data-do="off">공개 멈추기</button>' : `<button data-do="live">다시 공개</button>`}
        <button class="line" data-do="edit">고치기</button>${g === 'live' ? '' : '<button class="quiet" data-do="del">삭제</button>'}</div>
    </article>`;
  };

  const list = () => {
    const w = word.trim().toLowerCase();
    return rows.filter(r => group(r) === tab && (!country || (country === '-' ? !r.c : r.c === country)) && (!w || JSON.stringify(r.tr).toLowerCase().includes(w) || r.id.toLowerCase() === w));
  };
  const EMPTY = { draft: '확인할 문제가 없어요.', live: '공개 중인 새 문제가 없어요.', end: '끝나거나 뺀 문제가 없어요.' };
  const body = () => {
    if (tab === 'hide') return `<p class="empty">앱에 처음부터 들어 있는 문제 가운데 잘못된 것을 빼요.<br>문제 번호는 KR-seoul-01 같은 모양이에요.</p>
      <form class="addhid" data-form="hide"><input name="id" aria-label="문제 번호" placeholder="문제 번호" required><button>빼기</button></form>
      ${hidden.map(h => `<div class="hid"><b>${esc(h.id)}</b><button class="quiet" data-show="${esc(h.id)}">다시 내기</button></div>`).join('')}`;
    const l = list();
    return l.length ? l.map(card).join('') : `<p class="empty">${country || word ? '찾는 문제가 없어요.' : EMPTY[tab]}</p>`;
  };
  const drawList = () => { $('#list').innerHTML = body(); };
  const draw = () => {
    const n = k => rows.filter(r => group(r) === k).length;
    app.innerHTML = `<nav class="tabs" aria-label="문제 종류">${[['draft', '확인 대기', n('draft')], ['live', '공개 중', n('live')], ['end', '끝난 문제', n('end')], ['hide', '기본 문제 빼기', hidden.length]].map(([k, t, c]) => `<button data-tab="${k}" aria-pressed="${k === tab}"><b>${c}</b>${t}</button>`).join('')}</nav>
      ${tab === 'hide' ? '' : `<div class="bar"><select id="ct" aria-label="나라"><option value="">모든 나라</option><option value="-">세계 상식</option>${Object.entries(D.countries).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><input id="fd" type="search" aria-label="찾기" placeholder="문제 찾기"><button class="line" data-add>초안 넣기</button></div>`}
      <div id="list"></div>`;
    if ($('#ct')) { $('#ct').value = country; $('#fd').value = word; }
    drawList();
  };
  const load = async () => {
    const [a, b] = await Promise.all([sb.from('live_quizzes').select('*').order('created_at', { ascending: false }), sb.from('quiz_hidden').select('*').order('id')]);
    rows = must(a); hidden = must(b); draw();
  };
  const patch = async (id, p) => { const r = must(await sb.from('live_quizzes').update(p).eq('id', id).select()); if (!r.length) throw { code: '42501' }; rows = rows.map(x => x.id === id ? r[0] : x); draw(); };

  /* ---------- 창 ---------- */
  const open = (html, submit) => {
    dlg.innerHTML = html; dlg.showModal();
    const f = dlg.querySelector('form'), err = dlg.querySelector('.err');
    dlg.querySelectorAll('[data-close]').forEach(b => { b.onclick = () => dlg.close(); });
    f.onsubmit = async e => { e.preventDefault(); const b = f.querySelector('button:not([type=button])'); b.disabled = true; err.textContent = ''; try { if (await submit(f, err) !== false) dlg.close(); } catch (x) { err.textContent = x.say || why(x); } b.disabled = false; };
    return f;
  };
  const edit = r => {
    let l = r.tr[lang[r.id]] ? lang[r.id] : 'ko'; const tr = structuredClone(r.tr);
    const fields = () => { const t = tr[l]; return `<label>문제<textarea name="q" required maxlength="300">${esc(t.q)}</textarea></label>
      ${t.opts ? `<label>정답<input name="a" required value="${esc(t.a)}"></label><div class="two">${t.opts.filter(o => o !== t.a).map((o, i) => `<label>틀린 보기 ${i + 1}<input name="o${i}" required value="${esc(o)}"></label>`).join('')}</div>`
        : `<label>정답<input name="a" required value="${esc(t.a)}"></label><label>함께 정답으로 받을 말 (쉼표로 나눔)<input name="accept" value="${esc((t.accept || []).join(', '))}"></label>`}
      <label>힌트<textarea name="hint" required>${esc(t.hint)}</textarea></label><label>해설<textarea name="ex" required>${esc(t.ex)}</textarea></label>`; };
    const f = open(`<h2>문제 고치기</h2><form><label>언어<select name="lang">${kids(r).map(k => `<option value="${k}"${k === l ? ' selected' : ''}>${LANGS[k]}</option>`).join('')}</select></label>
      <div data-f></div><div class="two"><label>시작하는 날<input type="date" name="s" value="${esc(r.starts_on || '')}"></label><label>끝나는 날<input type="date" name="e" value="${esc(r.ends_on || '')}"></label></div>
      <p>한 언어를 고쳐도 다른 언어는 바뀌지 않아요. 정답이 달라지면 모든 언어를 고쳐 주세요.</p><p class="err" role="alert"></p>
      <div class="acts"><button>저장</button><button type="button" class="quiet" data-close>닫기</button></div></form>`, async f => {
      keep(); await patch(r.id, { tr, starts_on: f.s.value || null, ends_on: f.e.value || null }); lang[r.id] = l; drawList(); toast('저장했어요.');
    });
    const box = f.querySelector('[data-f]'); box.style.display = 'grid'; box.style.gap = '12px'; box.innerHTML = fields();
    const keep = () => { const t = tr[l], v = n => f.elements[n].value.trim(), a = v('a');
      if (t.opts) { let i = 0; t.opts = t.opts.map(o => o === t.a ? a : v('o' + i++)); } else t.accept = v('accept').split(',').map(x => x.trim()).filter(Boolean);
      Object.assign(t, { q: v('q'), a, hint: v('hint'), ex: v('ex') }); };
    f.elements.lang.onchange = e => { keep(); l = e.target.value; box.innerHTML = fields(); };
  };
  const add = () => open(`<h2>초안 넣기</h2><form><p>만들어 둔 초안 파일을 고르거나 내용을 붙여 넣으세요. 넣은 문제는 확인 대기에 들어가고, 통과하기 전에는 공개되지 않아요.</p>
      <label>파일<input type="file" name="file" accept=".json,application/json"></label><label>또는 내용<textarea name="text" rows="6"></textarea></label><p class="err" role="alert"></p>
      <div class="acts"><button>넣기</button><button type="button" class="quiet" data-close>닫기</button></div></form>`, async (f, err) => {
    let l; try { l = JSON.parse(f.file.files[0] ? await f.file.files[0].text() : f.text.value); } catch { throw { say: '초안 파일을 읽을 수 없어요. 내용이 잘리지 않았는지 확인해 주세요.' }; }
    if (!Array.isArray(l) || !l.length) throw { say: '문제가 들어 있지 않아요.' };
    let ok = 0; const bad = [];
    for (const [i, x] of l.entries()) { // 하나가 잘못돼도 나머지는 들어가게 하나씩 넣는다. 공개 여부는 파일이 정할 수 없다
      const row = { status: 'draft', c: x.c || null, city: x.city || null, topic: x.topic, lv: x.lv || 1, starts_on: x.starts_on || null, ends_on: x.ends_on || null, tr: x.tr, sources: x.sources || [], note: x.note || '' };
      const r = await sb.from('live_quizzes').insert(row); if (r.error) bad.push(`${i + 1}번째: ${why(r.error)}`); else ok++;
    }
    tab = 'draft'; country = word = ''; await load(); toast(`${ok}개를 넣었어요.`);
    if (bad.length) { err.innerText = `${ok}개를 넣었고 ${bad.length}개는 넣지 못했어요.\n${bad.join('\n')}`; return false; }
  });
  const ask = (title, text, yes, fn) => open(`<h2>${title}</h2><form><p>${text}</p><p class="err" role="alert"></p><div class="acts"><button class="go">${yes}</button><button type="button" class="quiet" data-close>취소</button></div></form>`, fn);

  /* ---------- 누르기 ---------- */
  const act = async (r, what) => {
    if (what === 'edit') return edit(r);
    if (what === 'del') return ask('이 문제를 삭제할까요?', `${esc(r.tr.ko.q)}<br><br>삭제하면 되돌릴 수 없어요.`, '삭제', async () => { must(await sb.from('live_quizzes').delete().eq('id', r.id)); rows = rows.filter(x => x.id !== r.id); draw(); toast('삭제했어요.'); });
    if (what === 'live' && r.ends_on && r.ends_on < today()) { toast('끝나는 날이 지났어요. 고치기에서 날짜를 먼저 바꿔 주세요.'); return; }
    await patch(r.id, { status: what }); toast(what === 'live' ? '공개했어요. 다음에 게임을 켜는 사람부터 나와요.' : '공개를 멈췄어요. 각 휴대폰에는 다음에 게임을 켤 때 반영돼요.');
  };
  app.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b || b.type === 'submit' && b.form) return;
    const id = b.closest('.q')?.dataset.id, r = rows.find(x => x.id === id);
    try {
      if (b.dataset.tab) { tab = b.dataset.tab; draw(); }
      else if (b.dataset.lang) { lang[id] = b.dataset.lang; b.closest('.q').outerHTML = card(r); }
      else if ('add' in b.dataset) add();
      else if (b.dataset.show) { must(await sb.from('quiz_hidden').delete().eq('id', b.dataset.show)); hidden = hidden.filter(h => h.id !== b.dataset.show); draw(); toast('다시 나오게 했어요.'); }
      else if (b.dataset.do) { b.disabled = true; await act(r, b.dataset.do); b.disabled = false; }
      else if ('login' in b.dataset) { const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname } }); if (error) throw error; }
    } catch (x) { b.disabled = false; toast(why(x)); }
  });
  app.addEventListener('submit', async e => {
    e.preventDefault(); const v = e.target.elements.id.value.trim();
    try { const r = must(await sb.from('quiz_hidden').insert({ id: v }).select()); hidden.push(r[0]); draw(); toast('뺐어요. 다음에 게임을 켤 때부터 나오지 않아요.'); } catch (x) { toast(x.code === '23505' ? '이미 뺀 문제예요.' : why(x)); }
  });
  app.addEventListener('input', e => { if (e.target.id === 'fd') { word = e.target.value; drawList(); } });
  app.addEventListener('change', e => { if (e.target.id === 'ct') { country = e.target.value; drawList(); } });
  $('#out').onclick = async () => { await sb.auth.signOut({ scope: 'local' }); location.reload(); };

  /* ---------- 시작 ---------- */
  const gate = (h, p, btn) => { app.innerHTML = `<div class="gate"><h2>${h}</h2><p>${p}</p>${btn}</div>`; };
  const { data } = await sb.auth.getSession();
  if (!data.session) return gate('관리자 로그인', '등록된 구글 계정으로만 볼 수 있어요.', '<button data-login>구글로 로그인</button>');
  $('#out').hidden = false;
  try {
    if (!must(await sb.rpc('is_quiz_admin'))) return gate('볼 수 없는 계정이에요', `${esc(data.session.user.email)} 계정은 관리자로 등록되어 있지 않아요. 로그아웃한 뒤 다른 계정으로 들어와 주세요.`, '');
    await load();
  } catch (e) { gate('불러오지 못했어요', '인터넷 연결을 확인하고 새로고침해 주세요.', ''); }
})();
