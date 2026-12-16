/*
 * 우이동부 봉사 계획표
 * 구글 시트를 그때그때 읽어서 화면에 그립니다. 이름 같은 내용은 이 저장소에 들어 있지 않습니다.
 * 오래된 폰의 브라우저에서도 돌아가도록 옛 문법(var, function)만 씁니다.
 */
(function () {
  'use strict';

  var CFG = window.UID_CONFIG || {};
  var PLACES = window.UID_PLACES || {};
  var SH = CFG.sheets || {};
  var WD = '일월화수목금토';
  var TABS = ['home', 'cart', 'group'];
  var KEY = { cache: 'uid.cache.v1', me: 'uid.me', mine: 'uid.mine', fs: 'uid.fs', fsi: 'uid.fsi', fspx: 'uid.fspx' };
  /*
   * 글씨 크기 여덟 단계 (html 의 font-size, px). FS_DEF 번째가 기본입니다.
   * 2026-12-16 전의 보통, 크게, 아주 크게(16, 18.5, 21)는 지금의 셋째, 다섯째, 일곱째 칸에 해당합니다.
   */
  var FS = [14, 15, 16, 17, 18.5, 20, 21.5, 23], FS_DEF = 1;
  var KEYS = ['week', 'exc', 'cart', 'grp', 'cards'];
  if (SH.roster && SH.roster.id) KEYS.push('roster');
  if (SH.weekend && SH.weekend.id) KEYS.push('wkend');
  if (SH.events && SH.events.id) KEYS.push('evt');

  /* ---------- 작은 도구들 ---------- */
  function $(id) { return document.getElementById(id); }
  var store = {
    get: function (k) { try { return window.localStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  };
  function esc(s) {
    return String(s == null ? '' : s).replace(/\s*·\s*/g, ', ').replace(/[&<>"']/g, function (m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }
  function closest(el, attr) {
    while (el && el !== document) {
      if (el.getAttribute && el.getAttribute(attr) != null) return el;
      el = el.parentNode;
    }
    return null;
  }
  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  /* 날짜: 한국 시간 기준 "시트 날짜 번호"로 다룹니다 (1970-01-01 = 25569) */
  function todayN() { return Math.floor((Date.now() + 9 * 3600000) / 86400000) + 25569; }
  function info(n) {
    var d = new Date(Date.UTC(1899, 11, 30) + n * 86400000);
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: d.getUTCDay() };
  }
  function ser(x) {
    if (typeof x === 'number') return Math.round(x);
    var m = String(x).match(/Date\((\d+),\s*(\d+),\s*(\d+)/);
    return m ? Math.round(Date.UTC(+m[1], +m[2], +m[3]) / 86400000) + 25569 : NaN;
  }
  function clock(ms) {
    var d = new Date(ms), now = new Date();
    var h = d.getHours(), t = (h < 12 ? '오전 ' : '오후 ') + (h % 12 === 0 ? 12 : h % 12) + ':' + pad(d.getMinutes());
    var same = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
    return same ? t : (d.getMonth() + 1) + '/' + d.getDate() + ' ' + t;
  }

  /* 시트 칸 읽기 */
  function cv(c) { return c && c.v != null ? c.v : ''; }
  function ct(c) {
    if (!c) return '';
    if (typeof c.v === 'string') return /^Date\(/.test(c.v) && c.f != null ? String(c.f) : c.v;
    if (c.f != null) return String(c.f);
    return c.v != null ? String(c.v) : '';
  }
  function trim(s) { return String(s == null ? '' : s).replace(/^\s+|\s+$/g, ''); }
  function splitNames(s) {
    var out = [];
    String(s || '').split(',').forEach(function (x) { x = trim(x); if (x) out.push(x); });
    return out;
  }

  /* ---------- 상태 ---------- */
  var S = { week: null, exc: null, cart: null, grp: null, cards: null, roster: null, wkend: null, evt: null };
  var META = { week: {}, exc: {}, cart: {}, grp: {}, cards: {}, roster: {}, wkend: {}, evt: {} };
  var UI = { tab: 'home', sel: 0, mine: false, me: '', fs: FS_DEF, pick: false, open: {}, sheet: false };
  var loading = 0, lastLoad = 0, deferred = null, CD = null;

  var cache = {};
  try { cache = JSON.parse(store.get(KEY.cache) || '{}') || {}; } catch (e) { cache = {}; }
  KEYS.forEach(function (k) {
    if (cache[k] && cache[k].d) { S[k] = cache[k].d; META[k] = { t: cache[k].t || 0 }; }
  });
  function saveCache() { store.set(KEY.cache, JSON.stringify(cache)); }

  /* ---------- 시트 읽기 (JSONP) ---------- */
  var cbN = 0;
  function gviz(id, q, done) {
    var name = '__uid' + (++cbN) + '_' + Date.now().toString(36);
    var s = document.createElement('script'), fin = false;
    var timer = setTimeout(function () { finish(new Error('timeout')); }, 15000);
    function finish(err, x) {
      if (fin) return;
      fin = true;
      clearTimeout(timer);
      window[name] = function () {};
      if (s.parentNode) s.parentNode.removeChild(s);
      done(err, x);
    }
    window[name] = function (x) {
      if (!x || x.status === 'error' || !x.table) finish(new Error('gviz')); else finish(null, x);
    };
    s.onerror = function () { finish(new Error('network')); };
    s.async = true;
    s.src = 'https://docs.google.com/spreadsheets/d/' + id + '/gviz/tq?' + q + '&tqx=responseHandler:' + name + '&t=' + Date.now();
    document.head.appendChild(s);
  }

  /* 시트 응답을 화면에 쓰기 좋은 모양으로 바꾸기 */
  function pWeek(x) {
    var out = [];
    x.table.rows.forEach(function (r) {
      var c = r.c || [], wd = trim(ct(c[0]));
      if (wd) out.push({ wd: wd.charAt(0), t: ct(c[1]), k: ct(c[2]), p: ct(c[3]), l: trim(ct(c[4])) });
    });
    return out;
  }
  function pExc(x) {
    var out = [];
    x.table.rows.forEach(function (r) {
      var c = r.c || [], n = ser(cv(c[0])), t = trim(ct(c[1]));
      if (n && t) out.push({ n: n, t: t });
    });
    return out;
  }
  function pCart(x) {
    var out = [];
    x.table.rows.forEach(function (r) {
      var c = r.c || [], k = trim(ct(c[0])), n = ser(cv(c[1]));
      if (!k || !n) return;
      out.push({ k: k, n: n, t: ct(c[2]), p: ct(c[3]), l: trim(ct(c[4])), f: ct(c[5]) });
    });
    return out;
  }
  function pGrp(x) {
    var r = x.table.rows, rows = [];
    var head = r[0] ? ct((r[0].c || [])[0]) : '', ord = r[1] ? ct((r[1].c || [])[0]) : '';
    for (var i = 2; i < r.length; i++) {
      var c = r[i].c || [], place = trim(ct(c[1]));
      if (place) rows.push({ no: trim(String(ct(c[0])).replace('집단', '')) + '집단', place: place });
    }
    var parts = head.split(': '), m = head.match(/(\d+)\s*월\s*(\d+)\s*일/);
    return {
      dateText: parts[1] || parts[0],
      date: m ? { m: +m[1], d: +m[2] } : null,
      orderText: ord ? ord.replace('이번 순서: ', '') + ' 순서' : '',
      rows: rows
    };
  }
  function pCards(x) {
    var r = x.table.rows, map = {};
    for (var k = 1; k < r.length; k++) {
      var c = r[k].c || [];
      if (String(ct(c[0])).indexOf('카드') === 0) {
        var prev = r[k - 1].c || [];
        for (var j = 1; j < c.length; j++) {
          var n = trim(ct(prev[j]));
          if (n) map[n] = ct(c[j]);
        }
        break;
      }
    }
    return map;
  }

  /* 회중 명단: A 이름, B 전시대 승인 표시(O). 비어 있거나 X 면 승인되지 않은 것으로 봅니다 */
  function pRoster(x) {
    var all = [], cart = [], seen = {};
    x.table.rows.forEach(function (r) {
      var c = r.c || [], n = trim(ct(c[0])), v = c[1] ? c[1].v : null, t = trim(ct(c[1])).toLowerCase();
      if (!n || n === '이름' || seen[n]) return;
      seen[n] = 1;
      all.push(n);
      if (v === true || (t && v !== false && !/^(x|n|no|false|아니오|-|✕|×)$/.test(t))) cart.push(n);
    });
    return { all: all, cart: cart };
  }

  /* 주말 인도자: A 날짜, C 인도자. 날짜가 적혀 있으면 인도자 칸이 비어 있어도 '아직 미정'으로 기억합니다 */
  function pWkend(x) {
    var map = {};
    x.table.rows.forEach(function (r) {
      var c = r.c || [], n = ser(cv(c[0]));
      if (n) map[n] = trim(ct(c[1]));
    });
    return map;
  }

  /*
   * 신권 행사: A 시작 날짜, B 끝 날짜(하루짜리면 비움), C 행사 이름, D 시간, E 장소, F 메모.
   * 날짜와 이름이 있는 줄만 씁니다.
   */
  function pEvt(x) {
    var out = [];
    x.table.rows.forEach(function (r) {
      var c = r.c || [], a = ser(cv(c[0])), b = ser(cv(c[1])), t = trim(ct(c[2]));
      if (!a || !t) return;
      out.push({ a: a, b: b && b > a ? b : a, t: t, tm: trim(ct(c[3])), p: trim(ct(c[4])), m: trim(ct(c[5])) });
    });
    out.sort(function (p, q) { return p.a - q.a; });
    return out;
  }

  function fromDate() {
    var t0 = new Date(Date.now() + 9 * 3600000 - 7 * 86400000);
    return t0.getUTCFullYear() + '-' + pad(t0.getUTCMonth() + 1) + '-' + pad(t0.getUTCDate());
  }
  function sources() {
    var g = SH.general, c = SH.cart, p = SH.group, r = SH.roster || {}, w = SH.weekend || {}, ev = SH.events || {};
    return {
      evt: { id: ev.id, q: 'headers=1&tq=' + encodeURIComponent('select A,B,C,D,E,F'), parse: pEvt },
      wkend: { id: w.id, q: 'headers=1&tq=' + encodeURIComponent('select A,C'), parse: pWkend },
      roster: { id: r.id, q: 'headers=1&tq=' + encodeURIComponent('select A,B'), parse: pRoster },
      week: { id: g.id, q: 'sheet=' + encodeURIComponent(g.weekTab) + '&headers=1', parse: pWeek },
      exc: { id: g.id, q: 'sheet=' + encodeURIComponent(g.excTab) + '&headers=1', parse: pExc },
      cart: { id: c.id, q: 'gid=' + c.inputGid + '&headers=0&tq=' + encodeURIComponent("select A,B,C,D,E,F where B >= date '" + fromDate() + "' limit 300"), parse: pCart },
      grp: { id: p.id, q: 'gid=' + p.mainGid + '&range=' + p.mainRange + '&headers=0', parse: pGrp },
      cards: { id: p.id, q: 'gid=' + p.cardsGid + '&range=' + p.cardsRange + '&headers=0', parse: pCards }
    };
  }
  function loadAll() {
    if (loading) return;
    lastLoad = Date.now();
    var src = sources();
    KEYS.forEach(function (k) {
      var s = src[k];
      loading++;
      META[k].err = false;
      gviz(s.id, s.q, function (err, x) {
        var d = null;
        loading--;
        if (!err) { try { d = s.parse(x); } catch (e) { err = e; } }
        if (err) {
          META[k].err = true;
        } else {
          S[k] = d;
          META[k] = { t: Date.now() };
          cache[k] = { t: META[k].t, d: d };
          saveCache();
        }
        render();
      });
    });
    render();
  }

  /* ---------- 이름 맞추기 ---------- */
  /* 띄어쓰기와 영문 대소문자 차이는 같은 이름으로 봅니다 (김순옥a = 김순옥A) */
  function nk(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toUpperCase(); }
  var RXC = null, RXS = null;
  function rx() {
    if (RXC && RXS === S.roster) return RXC;
    var r = S.roster, o = { ok: !!(r && r.all && r.all.length), all: [], name: {}, cart: {}, memo: {} };
    if (o.ok) {
      r.all.forEach(function (n) { var k = nk(n); if (k && !o.name[k]) { o.name[k] = n; o.all.push(n); } });
      (r.cart || []).forEach(function (n) { o.cart[nk(n)] = 1; });
    }
    RXS = S.roster; RXC = o;
    return o;
  }
  /*
   * 배정표에 적힌 이름을 명단의 이름과 잇습니다.
   * 명단에는 '김순옥A', '김순옥B' 처럼 영문자로 구분해 두었는데 배정표에는 '김순옥'이라고만 적힌 경우,
   * 그 이름으로 전시대 승인된 분이 한 분뿐이면 그분으로 봅니다.
   */
  function ckey(n) {
    var o = rx(), k = nk(n);
    if (!k || !o.ok || o.name[k]) return k;
    if (o.memo[k] != null) return o.memo[k];
    var cand = [], ok = [];
    for (var x in o.name) {
      if (x.length === k.length + 1 && x.indexOf(k) === 0 && /[A-Z]$/.test(x)) { cand.push(x); if (o.cart[x]) ok.push(x); }
    }
    return (o.memo[k] = ok.length === 1 ? ok[0] : (cand.length === 1 ? cand[0] : k));
  }
  function isMe(n) { return !!UI.me && !!n && ckey(n) === ckey(UI.me); }
  function shown(n) { return rx().name[ckey(n)] || trim(n); }
  /* 인도자 칸에 이름을 둘 이상 적은 경우(쉼표, 가운뎃점, 빗금)에도 내 이름을 찾습니다 */
  function leadMine(s) {
    return !!UI.me && String(s || '').split(/[,·\/]/).some(function (n) { return isMe(trim(n)); });
  }

  /* ---------- 계산 ---------- */
  function has(d) { return isMe(d.lead) || d.ppl.some(function (n) { return isMe(n); }); }

  /* 오늘부터 마지막으로 배정된 날까지의 전시대 일정 */
  function cartDays() {
    if (CD) return CD;
    var T = todayN(), wk = '', out = [], last = -1;
    (S.cart || []).forEach(function (c) {
      if (c.k === '주차') { wk = c.p; return; }
      if (c.n < T) return;
      var I = info(c.n);
      out.push({ k: c.k, n: c.n, wk: wk, today: c.n === T, m: I.m, d: I.d, w: WD.charAt(I.w), t: c.t, p: c.p, lead: c.l, ppl: splitNames(c.f) });
    });
    out.forEach(function (d, i) {
      if ((d.k === '일반' && (d.lead || d.ppl.length)) || d.k === '취소' || (d.k === '특별' && d.p !== '집단 봉사의 날')) last = i;
    });
    CD = out.slice(0, last + 1);
    return CD;
  }
  function sortKo(a) { return a.sort(function (x, y) { return x.localeCompare(y, 'ko'); }); }
  /* 배정표에 실제로 이름이 올라 있는 분들 */
  function schedNames() {
    var seen = {}, out = [];
    cartDays().forEach(function (d) {
      (d.lead ? [d.lead] : []).concat(d.ppl).forEach(function (n) {
        var k = ckey(n);
        if (k && !seen[k]) { seen[k] = 1; out.push(shown(n)); }
      });
    });
    return out;
  }
  function withSched(out, seen) {
    schedNames().forEach(function (n) { var k = ckey(n); if (!seen[k]) { seen[k] = 1; out.push(n); } });
    return sortKo(out);
  }
  /* 전시대 탭의 이름 목록: 명단에서 전시대 승인된 분. 배정표에 이미 이름이 올라 있는 분도 넣습니다 */
  function cartNames() {
    var o = rx(), seen = {}, out = [];
    if (o.ok) o.all.forEach(function (n) { var k = nk(n); if (o.cart[k]) { seen[k] = 1; out.push(n); } });
    return withSched(out, seen);
  }
  /* 설정 창의 이름 목록: 회중 전체. 명단을 아직 못 읽었으면 배정표에 있는 이름만 */
  function allNames() {
    var o = rx(), seen = {}, out = [];
    if (o.ok) o.all.forEach(function (n) { seen[nk(n)] = 1; out.push(n); });
    return withSched(out, seen);
  }

  /*
   * 그날의 호별 봉사.
   * 토요일과 일요일은 '주말 인도자' 시트에 그 날짜가 있으면 거기 적힌 인도자를 씁니다 (비어 있으면 아직 미정).
   * 시트에 그 날짜가 없을 때만 주간 표의 인도자를 씁니다.
   */
  function genItems(n, I) {
    var out = [], w = S.wkend;
    var listed = (I.w === 0 || I.w === 6) && !!w && Object.prototype.hasOwnProperty.call(w, n);
    (S.week || []).forEach(function (r) {
      if (r.wd === WD.charAt(I.w)) out.push({ type: 'gen', tag: '호별 봉사', tm: r.t, h: r.k, place: r.p, lead: listed ? w[n] : r.l });
    });
    return out;
  }
  function second(I) { return I.w === 0 && I.d >= 8 && I.d <= 14; }
  /* 내가 인도하는 호별 봉사: 오늘부터 60일 안에서 가까운 순서로 세 번까지 */
  function myLeads() {
    var out = [], T = todayN();
    if (!UI.me || !S.week) return out;
    for (var k = 0; k < 60 && out.length < 3; k++) {
      var I = info(T + k);
      if (second(I)) continue;
      genItems(T + k, I).forEach(function (x) {
        if (out.length < 3 && leadMine(x.lead)) out.push({ k: k, n: T + k, I: I, x: x });
      });
    }
    return out;
  }

  /* 오늘부터 7일 치 전체 봉사 */
  function homeDays() {
    var T = todayN(), days = [];
    for (var k = 0; k < 7; k++) {
      (function (n) {
        var I = info(n), items = [], notes = [];
        (S.exc || []).forEach(function (e) { if (e.n === n) notes.push(e.t); });
        /* 신권 행사: 그날이 행사 기간 안이면 맨 위에 카드로. 여러 날 행사는 기간을 함께 보여 줍니다 */
        (S.evt || []).forEach(function (e) {
          if (n < e.a || n > e.b) return;
          items.push({ type: 'evt', tag: '신권 행사', tm: e.tm, h: e.t, place: e.p, s: e.b > e.a ? dayTxt(info(e.a)) + ' ~ ' + dayTxt(info(e.b)) : '', memo: e.m });
        });
        if (second(I)) {
          var g = S.grp, txt = '';
          if (g && g.date && g.date.m === I.m && g.date.d === I.d) {
            txt = g.rows.map(function (r) { return r.no + ' ' + r.place; }).join(', ');
          }
          items.push({ type: 'grp', tag: '집단 봉사', tm: '집회 후', h: '집단별 장소로', s: txt, go: 'group' });
        } else {
          items = items.concat(genItems(n, I));
        }
        (S.cart || []).forEach(function (c) {
          if (c.n !== n || c.k === '주차') return;
          if (c.k === '특별') {
            /* 쉬는 날: 사유(순회 대회 등)를 첫 화면에도 보여 줍니다. 둘째 주 일요일의 '집단 봉사의 날'은 집단 봉사 카드가 따로 있어 뺍니다 */
            if (c.p && c.p !== '집단 봉사의 날') items.push({ type: 'cart', tag: '전시대', tm: '쉼', h: c.p, sp: 1 });
            return;
          }
          if (c.k === '취소') items.push({ type: 'cart', tag: '전시대', tm: '취소', h: c.p, cx: 1 });
          else items.push({ type: 'cart', tag: '전시대', tm: c.t, h: c.p, lead: c.l, ppl: splitNames(c.f) });
        });
        days.push({ n: n, I: I, items: items, notes: notes });
      })(T + k);
    }
    return days;
  }

  /* ---------- 그리기 ---------- */
  function stateHtml(keys) {
    var err = false;
    keys.forEach(function (k) { if (META[k].err && !S[k]) err = true; });
    if (err && !loading) {
      return '<div class="none">불러오지 못했습니다.<br>인터넷 연결을 확인해 주세요.<br><button type="button" class="btn" data-act="refresh">다시 시도</button></div>';
    }
    return '<div class="load">불러오는 중…</div>';
  }

  function renderTabs() {
    var bs = $('tabs').getElementsByTagName('button');
    for (var i = 0; i < bs.length; i++) {
      var on = bs[i].getAttribute('data-tab') === UI.tab;
      bs[i].className = on ? 'on' : '';
      if (on) bs[i].setAttribute('aria-current', 'page'); else bs[i].removeAttribute('aria-current');
    }
    TABS.forEach(function (t) { $('v-' + t).className = 'view' + (t === UI.tab ? ' on' : ''); });
  }

  var heroShown = '';
  function renderHero(days) {
    var small, big, sub = '';
    if (UI.tab === 'home') {
      var T = info(todayN());
      small = CFG.title || '';
      big = T.m + '월 ' + T.d + '일 ' + WD.charAt(T.w) + '요일';
    } else if (UI.tab === 'cart') {
      small = '';
      big = '전시대 배정';
      sub = CFG.cartContact ? '변동 사항은 ' + CFG.cartContact + ' 형제에게 말씀해 주세요' : '';
    } else {
      small = '다음 집단 봉사';
      big = S.grp ? S.grp.dateText : '불러오는 중…';
      sub = S.grp ? S.grp.orderText : '';
    }
    $('hSmall').textContent = small;
    $('hBig').textContent = big;
    $('hSub').textContent = sub;
    if (heroShown !== UI.tab) {
      heroShown = UI.tab;
      var hb = (CFG.hero || {})[UI.tab], el = $('hero');
      el.style.backgroundImage = hb && hb.img ? 'url("' + hb.img + '")' : 'none';
      el.style.backgroundPosition = hb && hb.pos ? hb.pos : 'center';
    }
  }

  function itemHtml(x) {
    var h = '<div class="c ' + x.type + (x.cx ? ' cx' : '') + (x.sp ? ' sp' : '') + '"><span class="tg ' + x.type + '">' + x.tag + '</span><span class="tm">' + esc(x.tm) + '</span><div class="h">' + esc(x.h) + '</div>';
    var s = [];
    /* 장소와 인도자는 쉼표로 잇지 않고 한 줄에 한 가지씩, 앞에 무엇인지 이름을 붙입니다. 이름들은 전시대 탭과 같은 이름표로 */
    if (x.place) s.push((x.type === 'gen' ? '모임 장소' : '장소') + ' <em>' + esc(x.place) + '</em>');
    if (x.lead) s.push('인도 <em' + (leadMine(x.lead) ? ' class="me"' : '') + '>' + esc(x.lead) + '</em>');
    if (x.s) s.push(esc(x.s));
    if (s.length) h += '<div class="s">' + s.map(function (t) { return '<div>' + t + '</div>'; }).join('') + '</div>';
    if (x.memo) h += '<div class="s">' + esc(x.memo) + '</div>';
    if (x.ppl && x.ppl.length) {
      h += '<div class="ppl">' + x.ppl.map(function (n) { return '<span' + (isMe(n) ? ' class="me"' : '') + '>' + esc(n) + '</span>'; }).join('') + '</div>';
    } else if (x.type === 'cart' && !x.cx && !x.sp && !x.lead) {
      h += '<div class="em">배정 준비 중</div>';
    }
    if (x.go === 'group') h += '<button type="button" class="lnk" data-tab="group">집단 봉사 정보 확인</button>';
    return h + '</div>';
  }

  function dayTxt(I) { return I.m + '/' + I.d + ' (' + WD.charAt(I.w) + ')'; }
  /*
   * 내 다음 배정: 한 상자 안에 배정마다 한 묶음씩 (날짜가 빠른 것이 위).
   * 한 묶음은 두 줄: 왼쪽에 종류 꼬리표(인도, 전시대), 그 옆에 날짜와 시간, 그 아래 한 줄 (전시대는 장소, 인도는 이후 인도 날짜).
   * 인도 묶음에는 봉사 내용과 모임 장소를 넣지 않습니다: 인도자는 자기 요일의 내용을 알고, 장소는 거의 늘 왕국회관이며, 묶음을 누르면 그날 카드에 다 나옵니다 (2026-12-16, 빽빽하다는 의견으로 뺌).
   * 오늘, 내일, 며칠 후 표시도 같은 날 뺐습니다.
   * 인도는 그 뒤 두 번의 날짜도 '이후 인도'라는 말과 함께 이름표로 보여 줍니다 (평일 인도자가 주말 인도를 놓치지 않게).
   * o: { kind: 'l' 인도 | 'c' 전시대, act 또는 day (누르면 할 일), dt, main (전시대 장소), next (이후 인도 날짜들) }
   */
  function myRow(o) {
    var open = o.act ? '<button type="button" class="mn-r k' + o.kind + '" data-act="' + o.act + '">'
      : (o.day != null ? '<button type="button" class="mn-r k' + o.kind + '" data-i="' + o.day + '">' : '<div class="mn-r k' + o.kind + '">');
    var h = open + '<span class="mn-k"><span class="tg ' + (o.kind === 'c' ? 'cart' : 'gen') + '">' + (o.kind === 'c' ? '전시대' : '인도') + '</span></span>';
    h += '<span class="mn-m"><b>' + esc(o.dt) + '</b>' + (o.main ? '<span class="mn-p">' + esc(o.main) + '</span>' : '');
    if (o.next && o.next.length) h += '<span class="mn-n"><i>이후 인도</i>' + o.next.map(function (d) { return '<span class="cp">' + esc(d) + '</span>'; }).join('') + '</span>';
    return h + '</span>' + (open.charAt(1) === 'b' ? '</button>' : '</div>');
  }
  /* 다음 전시대. 누르면 전시대 탭의 내 일정으로 갑니다 */
  function myCartCard() {
    if (!UI.me || !S.cart) return null;
    var list = cartDays();
    for (var i = 0; i < list.length; i++) {
      var d = list[i];
      if (d.k === '일반' && has(d)) {
        return { n: d.n, o: 1, h: myRow({ kind: 'c', act: 'gomine', dt: d.m + '/' + d.d + ' (' + d.w + ') ' + d.t, main: d.p }) };
      }
    }
    return null;
  }
  /* 다음 인도. 일주일 안이면 누를 때 그날 일정으로 갑니다 */
  function myLeadCard() {
    var L = myLeads();
    if (!L.length) return null;
    var a = L[0];
    return { n: a.n, o: 0, h: myRow({ kind: 'l', day: a.k < 7 ? a.k : null, dt: dayTxt(a.I) + ' ' + a.x.tm, next: L.slice(1).map(function (b) { return dayTxt(b.I); }) }) };
  }
  function myBoxHtml() {
    var cs = [];
    [myLeadCard(), myCartCard()].forEach(function (c) { if (c) cs.push(c); });
    if (!cs.length) return '';
    cs.sort(function (a, b) { return a.n - b.n || a.o - b.o; });
    return '<div class="mn"><div class="mn-t">' + esc(UI.me) + ' 님의 다음 배정</div>' + cs.map(function (c) { return c.h; }).join('') + '</div>';
  }

  function renderHome(days) {
    $('mybox').innerHTML = myBoxHtml();
    if (!days) {
      var T = todayN(), sh = '';
      for (var k = 0; k < 7; k++) {
        var I = info(T + k);
        sh += '<button type="button" data-i="' + k + '" class="' + (k === UI.sel ? 'on' : '') + '"><small>' + (k === 0 ? '오늘' : WD.charAt(I.w)) + '</small><b>' + I.d + '</b></button>';
      }
      $('strip').innerHTML = sh;
      $('ttl').textContent = '';
      $('hlist').innerHTML = stateHtml(['week', 'exc', 'cart']);
      return;
    }
    if (UI.sel > 6) UI.sel = 0;
    $('strip').innerHTML = days.map(function (d, i) {
      return '<button type="button" data-i="' + i + '" class="' + (i === UI.sel ? 'on' : '') + '"><small>' + (i === 0 ? '오늘' : WD.charAt(d.I.w)) + '</small><b>' + d.I.d + '</b></button>';
    }).join('');
    var d = days[UI.sel];
    $('ttl').textContent = d.I.m + '/' + d.I.d + ' (' + WD.charAt(d.I.w) + ')' + (UI.sel === 0 ? ' 오늘' : UI.sel === 1 ? ' 내일' : '');
    var h = d.notes.map(function (x) { return '<div class="nt">' + esc(x) + '</div>'; }).join('');
    d.items.forEach(function (x) { h += itemHtml(x); });
    if (!h) h = '<div class="none">이날은 회중 봉사 마련이 없습니다.</div>';
    $('hlist').innerHTML = h;
  }

  /* 이름 단추들. 이름이 많으면 첫소리(ㄱ, ㄴ, ㅂ…)별로 묶어서 찾기 쉽게 합니다 */
  var CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
  function cho(n) {
    var c = String(n).charCodeAt(0) - 0xAC00;
    return c >= 0 && c < 11172 ? CHO.charAt(Math.floor(c / 588)) : '그 밖';
  }
  function chipsHtml(list) {
    var h = '', last = null, grp = list.length > 24;
    list.forEach(function (n) {
      if (grp) { var g = cho(n); if (g !== last) { h += '<i>' + g + '</i>'; last = g; } }
      h += '<button type="button" class="' + (isMe(n) ? 'on' : '') + '" data-n="' + esc(n) + '">' + esc(n) + '</button>';
    });
    return h;
  }

  function renderCart() {
    $('bAll').className = UI.mine ? '' : 'on';
    $('bMine').className = UI.mine ? 'on' : '';
    if (!S.cart) { $('mineBox').innerHTML = ''; $('clist').innerHTML = stateHtml(['cart']); return; }
    var days = cartDays(), mineList = UI.me ? days.filter(has) : [], mb = '';
    if (UI.mine) {
      if (UI.me && !UI.pick) {
        mb = '<div class="sum two"><span class="sum-n">' + esc(UI.me) + ' 님,</span><span class="sum-t">' + (mineList.length ? '앞으로 ' + mineList.length + '번 배정되어 있습니다.' : '앞으로 배정이 없습니다.') + '</span><button type="button" data-act="pick">이름 바꾸기</button></div>';
      } else {
        mb = '<div class="hint">이름을 선택해 주세요</div><div class="names">' + chipsHtml(cartNames()) + '</div>';
      }
    }
    $('mineBox').innerHTML = mb;
    var list = UI.mine ? mineList : days, h = '', lastWk = '';
    list.forEach(function (d) {
      if (!UI.mine && d.wk !== lastWk) { h += '<div class="wk"><span>' + esc(d.wk) + '</span><i></i></div>'; lastWk = d.wk; }
      var cls = 'day' + (d.today ? ' today' : '') + (d.k === '특별' ? ' sp' : '') + (d.k === '취소' ? ' cx' : '');
      var tag = d.today ? '오늘' : '';
      /* 취소 꼬리표를 없앴으므로, 사유 없이 구분만 취소로 고른 날은 장소 뒤에 '취소'를 붙여 알립니다 */
      var ptxt = d.k === '취소' && String(d.p).indexOf('취소') < 0 ? (d.p ? d.p + ' 취소' : '취소') : d.p;
      h += '<div class="' + cls + '"><div class="top"><span class="date">' + d.m + '/' + d.d + ' (' + d.w + ')</span>' + (d.k === '일반' ? '<span class="time">' + esc(d.t) + '</span>' : '') + (tag ? '<span class="tag">' + tag + '</span>' : '') + '</div><div class="place">' + esc(ptxt) + '</div>';
      if (d.k === '일반') {
        if (d.lead) h += '<div class="lead">인도 <em' + (isMe(d.lead) ? ' class="me"' : '') + '>' + esc(d.lead) + '</em></div>';
        h += d.ppl.length ? '<div class="ppl">' + d.ppl.map(function (n) { return '<span' + (isMe(n) ? ' class="me"' : '') + '>' + esc(n) + '</span>'; }).join('') + '</div>' : '<div class="em">배정 준비 중</div>';
      }
      h += '</div>';
    });
    if (!h) {
      var msg = UI.mine ? (UI.me ? '' : '위에서 내 이름을 눌러 주세요.') : '다음 배정이 정해지면 여기에 나옵니다.';
      h = msg ? '<div class="load">' + msg + '</div>' : '';
    }
    $('clist').innerHTML = h;
  }

  function placeHtml(place) {
    var p = PLACES[place];
    if (!p) return '<p>이 장소의 안내는 준비 중입니다.</p>';
    /* 카카오맵 장소 화면 주소 (places.js 의 kakao 번호). 앱이 없어도 인터넷 화면으로 열리고, 그 화면에 길찾기 버튼이 있습니다. 번호가 없으면 빈 값 */
    function mapUrl(x) {
      return x.kakao ? 'https://place.map.kakao.com/' + encodeURIComponent(x.kakao) : '';
    }
    /* 한마디(note)는 이름 옆에 들어가면 옆에, 길어서 안 들어가면 통째로 이름 아랫줄로 내려갑니다 (app.css 의 .pb) */
    function line(icon, x) {
      var name = esc(x.name), u = mapUrl(x);
      return '<div class="pl"><i>' + icon + '</i><div class="pb">' + (u ? '<a class="nm" href="' + u + '" target="_blank" rel="noopener">' + name + '</a>' : '<span class="nm">' + name + '</span>') + (x.note ? '<small>' + esc(x.note) + '</small>' : '') + '</div></div>';
    }
    var h = '';
    if (p.parks && p.parks.length) h += '<h3>근처 공원 <small>(누르면 카카오맵이 열립니다)</small></h3>' + p.parks.map(function (x) { return line('📍', x); }).join('');
    if (p.toilets && p.toilets.length) h += '<h3>가까운 화장실</h3>' + p.toilets.map(function (x) { return line('🚻', x); }).join('') + '<p class="fine">(개방화장실은 건물 사정에 따라 닫혀 있을 수 있습니다.)</p>';
    return h;
  }

  function renderGroup() {
    var g = S.grp;
    if (!g) { $('grows').innerHTML = stateHtml(['grp']); return; }
    var h = '';
    g.rows.forEach(function (r) {
      var cards = S.cards && S.cards[r.place] ? S.cards[r.place] : '', open = !!UI.open[r.place];
      h += '<div class="grow' + (open ? ' on' : '') + '"><button type="button" class="ghead" data-place="' + esc(r.place) + '" aria-expanded="' + (open ? 'true' : 'false') + '"><span class="no">' + esc(r.no) + '</span><span class="gplace">' + esc(r.place) + (cards ? '<small>카드 ' + esc(cards) + '</small>' : '') + '</span><span class="chev"></span></button>';
      if (open) h += '<div class="det">' + placeHtml(r.place) + '</div>';
      h += '</div>';
    });
    $('grows').innerHTML = h || '<div class="none">집단 봉사 순서가 아직 없습니다.</div>';
  }

  function renderFoot() {
    var anyErr = false, have = 0, oldest = Infinity;
    KEYS.forEach(function (k) {
      if (META[k].err) anyErr = true;
      if (S[k]) { have++; if ((META[k].t || 0) < oldest) oldest = META[k].t || 0; }
    });
    var txt = '';
    if (loading) txt = have ? '새 내용을 확인하는 중…' : '';
    else if (anyErr && have) txt = '연결이 원활하지 않아 ' + clock(oldest) + '에 받은 내용을 보여 드립니다';
    else if (have) txt = clock(oldest) + ' 기준';
    var f = $('foot');
    f.className = 'foot' + (anyErr && !loading ? ' warn' : '');
    f.innerHTML = have ? (txt ? '<span>' + txt + '</span>' : '') + '<button type="button" data-act="refresh">새로고침</button>' : '';
  }

  function render() {
    CD = null;
    var days = (S.week && S.exc && S.cart) ? homeDays() : null;
    renderTabs();
    renderHero(days);
    if (UI.tab === 'home') renderHome(days);
    else if (UI.tab === 'cart') renderCart();
    else renderGroup();
    renderFoot();
    if (UI.sheet) renderSheet();
  }

  /* ---------- 설정 창 ---------- */
  function isStandalone() {
    return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
  }
  /* ---------- 홈 화면에 추가 ----------
   * 크롬 계열은 버튼 한 번으로 설치 창을 띄울 수 있습니다 (beforeinstallprompt).
   * 사파리, 그리고 카카오톡이나 네이버 같은 앱 속 화면은 사이트가 설치 창을 띄울 수 없습니다.
   * 그래서 그 브라우저에 맞는 순서를 보여 주거나, 바깥 브라우저로 여는 버튼을 보여 줍니다.
   */
  var SV = '<svg viewBox="0 0 24 24" aria-hidden="true">', ST = ' fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
  var IC = {
    share: SV + '<path d="M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2"' + ST + '</svg>',
    dots: SV + '<g fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></g></svg>',
    vdots: SV + '<g fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></g></svg>',
    lines: SV + '<path d="M4 7h16M4 12h16M4 17h16"' + ST + '</svg>',
    plus: SV + '<path d="M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zM12 8.5v7M8.5 12h7"' + ST + '</svg>'
  };
  function envInfo() {
    var ua = navigator.userAgent || '';
    var ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var and = /Android/i.test(ua);
    var app = '', br = '';
    if (/KAKAOTALK/i.test(ua)) app = 'kakao';
    else if (/NAVER\(inapp/i.test(ua)) app = 'naver';
    else if (/\bLine\/|FBAN|FBAV|FB_IAB|Instagram|BAND\/|DaumApps/i.test(ua)) app = 'inapp';
    else if (and && /; wv\)/.test(ua)) app = 'inapp';
    else if (ios && !/Safari\//i.test(ua)) app = 'inapp';      /* 아이폰 앱 속 화면은 Safari 표시가 없습니다 */
    if (!app) {
      if (ios) br = /CriOS|FxiOS|EdgiOS|Whale|OPiOS|OPT\//i.test(ua) ? 'other' : 'safari';
      else if (and) br = /SamsungBrowser/i.test(ua) ? 'samsung' : /Chrome\//i.test(ua) && !/Whale\/|OPR\/|EdgA\//i.test(ua) ? 'chrome' : 'other';
    }
    var m = ua.match(/Version\/(\d+)/);
    return { os: ios ? 'ios' : and ? 'and' : 'pc', app: app, br: br, sv: m ? +m[1] : 0 };
  }
  /* 바깥 브라우저로 여는 주소. 열린 뒤 바로 추가 방법이 보이도록 install=1 을 붙입니다 */
  function extUrl(E) {
    var sch = location.protocol.replace(':', ''), u = location.host + location.pathname + '?install=1';
    if (E.app === 'kakao') return 'kakaotalk://web/openExternal?url=' + encodeURIComponent(sch + '://' + u);
    if (E.os === 'and') return 'intent://' + u + '#Intent;scheme=' + sch + ';package=com.android.chrome;end';
    return 'x-safari-' + sch + '://' + u;
  }
  function installGuide(E) {
    function Q(t) { return '<b>' + t + '</b>'; }
    var add = Q('홈 화면에 추가') + ' ' + IC.plus + '를 누릅니다.';
    if (E.app) {
      var who = E.app === 'kakao' ? '카카오톡' : E.app === 'naver' ? '네이버 앱' : '이 앱';
      var to = E.os === 'ios' ? '사파리' : E.app === 'kakao' ? '다른 브라우저' : '크롬';
      var tail = E.app === 'kakao' && E.os === 'ios' ? '버튼이 안 되면 화면 아래 오른쪽의 공유 버튼 ' + IC.share + '을 누르고 ' + Q('Safari') + '를 고릅니다.'
        : E.app === 'kakao' ? '버튼이 안 되면 화면의 점 세 개 ' + IC.vdots + '를 누르고 ' + Q('다른 브라우저로 열기') + '를 고릅니다.'
        : '버튼이 안 되면 이 화면의 메뉴에서 ' + Q('다른 브라우저로 열기') + '를 찾아 눌러 주세요.';
      return {
        note: who + ' 안에서는 홈 화면에 추가할 수 없습니다. 아래 버튼으로 ' + to + '에서 연 다음 추가해 주세요.',
        ext: { label: to + (to === '크롬' ? '으로 열기' : '로 열기'), href: extUrl(E) },
        tail: tail
      };
    }
    var chrome = { label: '크롬으로 열기', href: extUrl(E), line: true };
    if (E.os === 'ios' && E.br === 'safari') {
      return {
        steps: [
          E.sv >= 26 ? '주소창 오른쪽의 점 세 개 ' + IC.dots + '를 누르고 ' + Q('공유') + '를 누릅니다. 공유 버튼 ' + IC.share + '이 바로 보이면 그것을 누릅니다.'
            : '화면 아래의 공유 버튼 ' + IC.share + '을 누릅니다.',
          '목록을 위로 밀어 ' + add,
          '오른쪽 위의 ' + Q('추가') + '를 누릅니다.'
        ],
        tail: '목록에 "홈 화면에 추가"가 없으면 사파리 앱에서 이 주소를 직접 열어 주세요.'
      };
    }
    if (E.os === 'ios') {
      return {
        steps: ['주소창 옆의 공유 버튼 ' + IC.share + '을 누릅니다.', '목록을 위로 밀어 ' + add, Q('추가') + '를 누릅니다.'],
        tail: '잘 안 되면 사파리에서 이 주소를 열어 주세요.'
      };
    }
    if (E.br === 'samsung') {
      return {
        steps: ['화면 아래 오른쪽의 메뉴 ' + IC.lines + '를 누릅니다.', Q('현재 페이지 추가') + '를 누릅니다.', Q('홈 화면') + '을 고르고 ' + Q('추가') + '를 누릅니다.'],
        tail: '쉬운 사용 모드에서는 이 메뉴가 나오지 않을 수 있습니다. 그럴 때는 크롬에서 열어 추가해 주세요.',
        ext: chrome
      };
    }
    if (E.br === 'chrome') {
      return {
        steps: ['화면 위 오른쪽의 점 세 개 ' + IC.vdots + '를 누릅니다.', add, Q('설치') + '를 누릅니다.'],
        tail: '이미 추가했다면 홈 화면이나 앱 목록에서 "봉사 계획표"를 찾아 보세요.'
      };
    }
    if (E.os === 'and') {
      return { steps: ['브라우저의 메뉴를 누릅니다.', add], tail: '메뉴에 없으면 크롬에서 열어 추가해 주세요.', ext: chrome };
    }
    return { steps: ['주소창 오른쪽 끝의 설치 아이콘을 누르거나, 브라우저 메뉴에서 ' + Q('앱 설치') + '를 고릅니다.'] };
  }
  function extBtn(x) { return '<a class="btn' + (x.line ? ' line' : '') + '" href="' + esc(x.href) + '">' + x.label + '</a>'; }
  function installHtml() {
    if (isStandalone()) return '';
    var h = '<div class="sh-s" id="a2hs"><div class="sh-t">홈 화면에 추가</div>';
    if (deferred) {
      h += '<button type="button" class="btn" data-act="install" style="margin-top:0">홈 화면에 추가하기</button><p class="sh-d">누르면 앱처럼 아이콘이 생깁니다.</p>';
      return h + '</div>';
    }
    var g = installGuide(envInfo());
    if (g.note) {
      h += '<p class="sh-n">' + g.note + '</p>' + extBtn(g.ext) + '<p class="sh-d">' + g.tail + '</p>';
      return h + '</div>';
    }
    h += '<button type="button" class="btn" data-act="guide" style="margin-top:0" aria-expanded="' + (UI.guide ? 'true' : 'false') + '">' + (UI.guide ? '방법 접기' : '추가하는 방법 보기') + '</button>';
    if (!UI.guide) return h + '<p class="sh-d">이 브라우저에서는 메뉴에서 직접 추가합니다. 버튼을 누르면 순서를 보여 드립니다.</p></div>';
    h += '<ol class="steps">';
    g.steps.forEach(function (t, i) { h += '<li><span class="n">' + (i + 1) + '</span><div>' + t + '</div></li>'; });
    h += '</ol>';
    if (g.tail) h += '<p class="sh-d">' + g.tail + '</p>';
    if (g.ext) h += extBtn(g.ext);
    return h + '</div>';
  }
  function showGuide() { var el = $('a2hs'); if (el && el.scrollIntoView) { try { el.scrollIntoView({ block: 'nearest' }); } catch (e) { el.scrollIntoView(); } } }
  function renderSheet() {
    var h = '<div class="sh-h"><b>설정</b><button type="button" data-act="close">닫기</button></div>';
    /* 글씨 크기 막대. 막대를 밀거나 점을 누르거나, 양쪽의 작은 '가'와 큰 '가'를 눌러 한 단계씩 바꿉니다. 진한 점이 기본 크기 */
    var dots = '';
    FS.forEach(function (px, i) { dots += i === FS_DEF ? '<i class="d"></i>' : '<i></i>'; });
    h += '<div class="sh-s fzs"><div class="sh-t">글씨 크기</div><div class="fz"><button type="button" class="fz-a sm" data-act="fdn" aria-label="글씨 작게">가</button><div class="fz-t"><div class="fz-d">' + dots + '</div><input type="range" id="fz" min="0" max="' + (FS.length - 1) + '" step="1" value="' + UI.fs + '" aria-label="글씨 크기" aria-valuetext="' + fsLabel(UI.fs) + '"></div><button type="button" class="fz-a lg" data-act="fup" aria-label="글씨 크게">가</button></div><p class="sh-d fz-l" id="fzl">' + fsLabel(UI.fs) + '</p></div>';
    h += '<div class="sh-s"><div class="sh-t">내 이름</div>';
    if (UI.me && !UI.pick) {
      h += '<div class="sum"><span>' + esc(UI.me) + '</span><button type="button" data-act="pick">바꾸기</button><button type="button" data-act="clearme">지우기</button></div>';
    } else if (allNames().length) {
      h += '<div class="names">' + chipsHtml(allNames()) + '</div>';
    } else {
      h += '<p class="sh-d">명단을 불러오면 이름을 고를 수 있습니다.</p>';
    }
    h += '<p class="sh-d">이름을 골라 두면 일정에서 내 이름이 진하게 표시됩니다. 배정이 있는 분은 첫 화면에 다음 배정이 나옵니다. 이름은 이 폰에만 저장됩니다.</p></div>';
    h += installHtml();
    h += '<div class="sh-s"><button type="button" class="btn" data-act="share" style="margin-top:0">주소 보내기</button><button type="button" class="btn line" data-act="refresh" style="margin-top:0">새로고침</button></div>';
    $('sheet').innerHTML = h;
  }
  function openSheet() { UI.sheet = true; renderSheet(); $('ov').hidden = false; document.documentElement.className += ' lock'; }
  function closeSheet() {
    UI.sheet = false; UI.pick = false;
    $('ov').hidden = true;
    $('sheet').style.height = '';
    document.documentElement.className = document.documentElement.className.replace(/\s*lock/g, '');
    render();
  }

  var toastTimer = 0;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2200);
  }
  function applyFs() { document.documentElement.style.fontSize = FS[UI.fs] + 'px'; }
  function fsLabel(i) {
    var d = i - FS_DEF;
    return d === 0 ? '기본 크기' : (d > 0 ? '기본보다 ' + d + '단계 크게' : '기본보다 ' + (-d) + '단계 작게');
  }
  /* 글씨 크기를 i 번째 단계로. 화면은 다시 그리지 않고(막대를 미는 중에 막대가 새로 그려지면 손에서 놓치므로) 크기와 막대 표시만 바꿉니다 */
  function setFs(i) {
    i = Math.round(+i);
    if (i !== i) i = FS_DEF;
    i = Math.max(0, Math.min(FS.length - 1, i));
    /* 설정 창의 높이를 지금 높이로 묶어 둡니다. 창은 아래에 붙어 있어서, 글씨가 커져 내용이 늘면 창 윗변과 함께 막대도 위로 밀려나기 때문 (닫을 때 풉니다) */
    var sh = $('sheet');
    if (UI.sheet && sh && !sh.style.height) sh.style.height = sh.getBoundingClientRect().height + 'px';
    UI.fs = i;
    store.set(KEY.fsi, String(i)); store.set(KEY.fspx, String(FS[i]));
    applyFs();
    var r = $('fz'), l = $('fzl');
    if (r) { if (+r.value !== i) r.value = String(i); r.setAttribute('aria-valuetext', fsLabel(i)); }
    if (l) l.textContent = fsLabel(i);
  }
  function share() {
    var url = location.origin + location.pathname;
    if (navigator.share) {
      try { var p = navigator.share({ title: CFG.title, url: url }); if (p && p['catch']) p['catch'](function () {}); return; } catch (e) {}
    }
    var ok = false;
    try {
      var ta = document.createElement('textarea');
      ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, 999);
      ok = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e2) {}
    toast(ok ? '주소를 복사했습니다' : url);
  }

  /* ---------- 동작 ---------- */
  function setTab(t, fromHash) {
    if (TABS.indexOf(t) < 0) t = 'home';
    var changed = t !== UI.tab;
    UI.tab = t;
    if (!fromHash) {
      try { history.replaceState(null, '', t === 'home' ? location.pathname + location.search : '#' + t); } catch (e) {}
    }
    render();
    if (changed) window.scrollTo(0, 0);
  }
  function setMe(n) {
    UI.me = n; UI.pick = false;
    store.set(KEY.me, n);
    render();
  }
  function act(a, el) {
    if (a === 'all') { UI.mine = false; UI.pick = false; store.set(KEY.mine, '0'); render(); }
    else if (a === 'mine') { UI.mine = true; store.set(KEY.mine, '1'); render(); }
    else if (a === 'pick') { UI.pick = true; render(); }
    else if (a === 'clearme') { UI.me = ''; UI.pick = false; store.set(KEY.me, ''); render(); }
    else if (a === 'gomine') { UI.mine = true; store.set(KEY.mine, '1'); setTab('cart'); }
    else if (a === 'refresh') { if (!loading) { loadAll(); toast('새 내용을 확인합니다'); } }
    else if (a === 'settings') openSheet();
    else if (a === 'close') closeSheet();
    else if (a === 'fdn') setFs(UI.fs - 1);
    else if (a === 'fup') setFs(UI.fs + 1);
    else if (a === 'share') share();
    else if (a === 'install') {
      if (deferred) { try { deferred.prompt(); } catch (e) {} deferred = null; closeSheet(); }
    }
    else if (a === 'guide') { UI.guide = !UI.guide; renderSheet(); if (UI.guide) showGuide(); }
  }
  document.addEventListener('click', function (e) {
    var el;
    if ((el = closest(e.target, 'data-act'))) { act(el.getAttribute('data-act'), el); return; }
    if ((el = closest(e.target, 'data-tab'))) { setTab(el.getAttribute('data-tab')); return; }
    if ((el = closest(e.target, 'data-i'))) { UI.sel = +el.getAttribute('data-i') || 0; render(); return; }
    if ((el = closest(e.target, 'data-n'))) { setMe(el.getAttribute('data-n')); return; }
    if ((el = closest(e.target, 'data-place'))) { var p = el.getAttribute('data-place'); UI.open[p] = !UI.open[p]; render(); return; }
    if (e.target === $('ov')) closeSheet();
  });
  /* 글씨 크기 막대를 밀 때 (input 은 미는 동안, change 는 손을 뗄 때) */
  function onFz(e) { if (e.target && e.target.id === 'fz') setFs(e.target.value); }
  document.addEventListener('input', onFz);
  document.addEventListener('change', onFz);
  document.addEventListener('keydown', function (e) { if (UI.sheet && (e.key === 'Escape' || e.keyCode === 27)) closeSheet(); });
  window.addEventListener('hashchange', function () {
    var t = location.hash.replace('#', '');
    if (TABS.indexOf(t) < 0) t = 'home';
    if (t !== UI.tab) setTab(t, true);
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (Date.now() - lastLoad > (CFG.refreshMinutes || 5) * 60000) loadAll(); else render();
  });
  window.addEventListener('pageshow', function (e) { if (e.persisted) render(); });
  window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferred = e; if (UI.sheet) renderSheet(); });
  window.addEventListener('appinstalled', function () { deferred = null; toast('홈 화면에 추가했습니다'); if (UI.sheet) closeSheet(); });

  /* ---------- 시작 ---------- */
  UI.me = store.get(KEY.me) || '';
  UI.mine = !!UI.me && store.get(KEY.mine) === '1';
  /* 글씨 크기: 새 단계 번호가 없으면 예전 설정(크게 1, 아주 크게 2)을 가까운 단계로 옮기고, 그것도 없으면 기본 */
  (function () {
    var v = store.get(KEY.fsi), old = store.get(KEY.fs), i = FS_DEF;
    if (v !== null && v !== '') i = Math.round(+v);
    else if (old === '1') i = 4;
    else if (old === '2') i = 6;
    if (!(i >= 0 && i < FS.length)) i = FS_DEF;
    UI.fs = i;
    applyFs();
    store.set(KEY.fspx, String(FS[i]));
  })();
  var h0 = location.hash.replace('#', '');
  if (TABS.indexOf(h0) >= 0) UI.tab = h0;
  render();
  loadAll();

  /* 앱 속 화면에서 "사파리로 열기" 등을 눌러 넘어온 경우: 설정을 열고 추가 방법을 바로 보여 줍니다 */
  if (/[?&]install=1/.test(location.search)) {
    UI.guide = true;
    try { history.replaceState(null, '', location.pathname + location.hash); } catch (e) {}
    setTimeout(function () { if (!isStandalone() && !UI.sheet) { openSheet(); showGuide(); } }, 500);
  }

  /* 다른 탭 머리 사진을 미리 받아 두어 전환할 때 깜빡이지 않게 합니다 */
  setTimeout(function () {
    TABS.forEach(function (t) { var hb = (CFG.hero || {})[t]; if (hb && hb.img && t !== UI.tab) { var im = new Image(); im.src = hb.img; } });
  }, 1500);

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    window.addEventListener('load', function () {
      try { var r = navigator.serviceWorker.register('sw.js'); if (r && r['catch']) r['catch'](function () {}); } catch (e) {}
    });
  }
})();
