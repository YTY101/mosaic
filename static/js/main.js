(function () {
  'use strict';
  const M = window.MOSAIC;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (x, a, b) => Math.min(Math.max(x, a), b);
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, text) {
    const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function button(cls, text) { const b = el('button', cls, text); b.type = 'button'; return b; }
  function play(v) { const p = v.play(); if (p && p.catch) p.catch(() => {}); }
  // show one whole frame of a sprite sheet
  function sprite(node, ch, cols, rows) {
    node.style.backgroundSize = cols * 100 + '% ' + rows * 100 + '%';
    node.style.backgroundPosition = (cols > 1 ? ch % cols / (cols - 1) * 100 : 0) + '% ' + (rows > 1 ? Math.floor(ch / cols) / (rows - 1) * 100 : 0) + '%';
  }
  // show the middle of a frame in a box that is w wide and h high (frames are 4:3)
  function slice(node, ch, cols, rows, w, h) {
    const fw = h * 4 / 3;
    node.style.backgroundSize = cols * fw + 'px ' + rows * h + 'px';
    node.style.backgroundPosition = -(ch % cols * fw + (fw - w) / 2) + 'px ' + -Math.floor(ch / cols) * h + 'px';
  }
  function onVisible(node, fn, threshold) {
    new IntersectionObserver((es) => fn(es[es.length - 1].isIntersecting), { threshold: threshold || 0.3 }).observe(node);
  }
  function once(node, fn, threshold) {
    let done = false;
    onVisible(node, (v) => { if (v && !done) { done = true; fn(); } }, threshold);
  }
  function onWidth(node, fn) {
    let w = 0;
    new ResizeObserver(() => { const n = node.clientWidth; if (n && n !== w) { w = n; fn(n); } }).observe(node);
  }
  // a group of buttons where exactly one is chosen
  function segmented(root, attr, initial, onChange) {
    const set = (v, silent) => {
      $$('button', root).forEach((b) => b.setAttribute('aria-checked', String(b.dataset[attr] === String(v))));
      if (!silent) onChange(v);
    };
    root.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) set(b.dataset[attr]); });
    set(initial, true);
    return set;
  }
  const COLOR = { red: '#e53935', green: '#43a047', blue: '#1e88e5', cyan: '#00acc1', magenta: '#d81b60', yellow: '#f9a825' };
  const ORDER = ['native', 'sup', 'agent'];
  const NAME = { native: 'ReWAM-Native', sup: 'ReWAM-Sup', agent: 'ReWAM-Agent' };

  /* ================================================================ hero: the stored history spells the name */
  (function hero() {
    const D = M.demo, N = D.chunks, COLS = ['red', 'green', 'blue'], SEQ = ['history'].concat(COLS);
    // 123 cells, one for each stored chunk; time runs left to right, top to bottom in each column
    const GLYPH = {
      M: ['XX...XX', 'XXX.XXX', 'XX.X.XX', 'XX...XX', 'XX...XX', 'XX...XX'],
      O: ['.XXXX.', 'XX..XX', 'XX..XX', 'XX..XX', 'XX..XX', '.XXXX.'],
      S: ['.XXXX', 'XX...', 'XXXX.', '.XXXX', '...XX', 'XXXX.'],
      A: ['..XX..', '.XXXX.', 'XX..XX', 'XXXXXX', 'XX..XX', 'XX..XX'],
      I: ['XX', 'XX', 'XX', 'XX', 'XX', 'XX'],
      C: ['.XXXX', 'XX...', 'XX...', 'XX...', 'XX...', '.XXXX']
    };
    function cells(lines) {
      const out = [];
      let wide = 0;
      lines.forEach((word, li) => {
        let x = 0;
        word.split('').forEach((ch) => {
          const g = GLYPH[ch];
          for (let cx = 0; cx < g[0].length; cx++) for (let cy = 0; cy < 6; cy++) if (g[cy][cx] === 'X') out.push([x + cx, cy + li * 7]);
          x += g[0].length + 1;
        });
        wide = Math.max(wide, x - 1);
      });
      return { at: out, wide: wide, high: lines.length * 7 - 1 };
    }
    const field = $('#field'), slots = $$('.slot'), status = $('#demo-status'), chip = $('#demo-chip'), pauseBtn = $('#demo-pause');
    const video = {};
    SEQ.forEach((k) => { video[k] = $('#demo-' + k); });
    const base = [], tiles = [];
    for (let i = 0; i < N; i++) {
      const b = el('span', 'cell'), t = el('span', 'tile');
      COLS.forEach((c) => { const s = D.rollouts[c].span; if (i >= s[0] && i < s[1]) { b.classList.add(c); t.classList.add(c); } });
      base.push(b); tiles.push(t);
    }
    field.append.apply(field, base.concat(tiles));

    let pos = [], size = 0, mode = 'history', auto = !reduced, paused = reduced, seen = false, next = 0, holding = [null, null, null];
    function layout() {
      const g = cells(field.clientWidth < 620 ? ['MOS', 'AIC'] : ['MOSAIC']);
      const pitch = field.clientWidth / g.wide;
      size = pitch - Math.max(1.5, pitch * 0.07);
      field.style.height = pitch * g.high + 'px';
      pos = g.at.map((p) => [p[0] * pitch, p[1] * pitch]);
      tiles.forEach((t, i) => {
        [base[i], t].forEach((e) => { e.style.width = e.style.height = size + 'px'; });
        base[i].style.transform = 'translate(' + pos[i][0] + 'px,' + pos[i][1] + 'px)';
        slice(t, i, D.sprite.cols, D.sprite.rows, size, size);
        place(i);
      });
    }
    function place(i) {
      const s = holding.indexOf(i);
      if (s < 0) { tiles[i].style.transform = 'translate(' + pos[i][0] + 'px,' + pos[i][1] + 'px)'; return; }
      const f = field.getBoundingClientRect(), r = slots[s].getBoundingClientRect();
      tiles[i].style.transform = 'translate(' + (r.left - f.left) + 'px,' + (r.top - f.top) + 'px) scale(' + r.width / size + ')';
    }
    // the chunks being read leave the word and fly to the three slots; a chunk that stays keeps its slot
    function read(sel) {
      const kept = holding.map((i) => (sel.indexOf(i) >= 0 ? i : null));
      sel.filter((i) => kept.indexOf(i) < 0).forEach((i) => { kept[kept.indexOf(null)] = i; });
      if (kept.join() === holding.join()) return;
      const old = holding;
      holding = kept;
      old.concat(kept).forEach((i) => {
        if (i == null) return;
        const out = kept.indexOf(i) >= 0;
        tiles[i].classList.toggle('out', out);
        base[i].classList.toggle('src', out);
        place(i);
      });
    }
    function store(n) { tiles.forEach((t, i) => t.classList.toggle('stored', i < n)); }

    function start(k) {
      clearTimeout(next);
      mode = k;
      const v = video[k], r = D.rollouts[k];
      SEQ.forEach((m) => { video[m].hidden = m !== k; if (m !== k) video[m].pause(); });
      $$('.pick').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.col === k)));
      field.className = 'field' + (r ? ' picked ' + k : '');
      chip.textContent = r ? 'Execution' : 'History';
      status.textContent = r ? 'Now it retrieves the ' + k + ' block’s demonstration and repeats the route.' : 'A robot watches first. The instruction comes later.';
      if (r) { store(N); read(r.calls[0]); } else { read([]); store(0); }
      v.currentTime = 0;
      sync();
    }
    function sync() {
      const go = !paused && seen;
      if (go && !video[mode].ended) play(video[mode]); else video[mode].pause();
      pauseBtn.classList.toggle('is-paused', paused);
      pauseBtn.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    }
    function tick() {
      const v = video[mode], d = v.duration;
      if (d && seen && !paused) {
        if (mode === 'history') store(v.ended ? N : Math.ceil(v.currentTime / d * N));
        else { const c = D.rollouts[mode].calls; read(c[Math.min(Math.floor(v.currentTime / d * c.length), c.length - 1)]); }
      }
      requestAnimationFrame(tick);
    }
    SEQ.forEach((k, i) => video[k].addEventListener('ended', () => {
      if (k === 'history') status.textContent = 'All 123 moments are kept. Now the instruction arrives.';
      if (auto) next = setTimeout(() => { if (auto && mode === k) start(SEQ[(i + 1) % SEQ.length]); }, 1500);
    }));
    $$('.pick').forEach((b) => b.addEventListener('click', () => { auto = false; paused = false; start(b.dataset.col); }));
    pauseBtn.addEventListener('click', () => {
      paused = !paused;
      if (paused) { auto = false; clearTimeout(next); } else { auto = true; if (video[mode].ended) { start(SEQ[(SEQ.indexOf(mode) + 1) % SEQ.length]); return; } }
      sync();
    });
    onWidth(field, layout);
    layout();
    if (reduced) { store(N); status.textContent = 'All 123 moments are kept. Choose an instruction.'; }
    onVisible($('.play'), (v) => { seen = v; sync(); }, 0.15);
    sync();
    requestAnimationFrame(tick);
  })();

  /* ================================================================ benchmark: three models answer together */
  (function explorer() {
    const X = M.explorer, dir = 'static/media/ex/';
    const tabs = $('#ex-tabs'), chips = $('#ex-chips'), film = $('#ex-film'), need = $('#ex-need'), peek = $('#ex-peek');
    let task = 'audit', ins = 0, started = false;
    const T = () => X.tasks[task], I = () => T().instructions[ins];

    X.order.forEach((k) => {
      const b = button('ex-tab'), img = el('img');
      b.setAttribute('role', 'tab');
      b.dataset.task = k;
      img.src = dir + k + '_start.jpg';
      img.alt = '';
      b.append(img, el('span', null, X.tasks[k].name));
      b.addEventListener('click', () => { started = true; task = k; ins = 0; renderTask(); run(); });
      tabs.append(b);
    });
    const cards = {};
    ORDER.forEach((m) => {
      const c = el('article', 'run ' + m), stage = button('stage'), v = el('video'), badge = el('span', 'verdict'), lane = el('div', 'lane');
      const found = el('span', 'found'), foot = el('div', 'run-foot');
      v.muted = true; v.playsInline = true; v.preload = 'none';
      stage.setAttribute('aria-label', 'Replay ' + NAME[m]);
      stage.append(v, badge);
      foot.append(el('b', null, NAME[m]), found);
      c.append(foot, lane, stage);
      stage.addEventListener('click', () => { started = true; runOne(m); });
      $('#ex-runs').append(c);
      v.addEventListener('ended', () => c.classList.add('done'));
      cards[m] = { el: c, v: v, badge: badge, lane: lane, found: found, call: -1 };
    });

    function ticks(m, call) {
      const c = cards[m], N = T().chunks, want = [].concat.apply([], I().groups);
      if (c.call === call) return;
      c.call = call;
      // three ticks that slide from one decision to the next
      const sel = I().runs[m].calls[call].filter((x) => x < N).sort((a, b) => a - b);
      $$('.tick', c.lane).forEach((t, i) => {
        t.style.opacity = i < sel.length ? 1 : 0;
        if (i < sel.length) { t.style.left = (sel[i] + 0.5) / N * 100 + '%'; t.classList.toggle('hit', want.indexOf(sel[i]) >= 0); }
      });
    }
    function drawFilm() {
      const N = T().chunks, w = film.clientWidth / N, h = film.clientHeight, want = [].concat.apply([], I().groups);
      film.textContent = '';
      film.setAttribute('aria-label', 'History of ' + N + ' chunks: ' + T().events.map((e) => e.name).join(', ') + '. Evidence needed: ' + I().needs.join(', ') + '.');
      for (let i = 0; i < N; i++) {
        const s = el('span', want.indexOf(i) >= 0 ? 'need' : '');
        s.style.backgroundImage = 'url(' + dir + task + '_chunks.jpg)';
        slice(s, i, T().sprite.cols, T().sprite.rows, w, h);
        film.append(s);
      }
      need.textContent = '';
      I().groups.forEach((g) => {
        const b = el('span');
        b.style.left = g[0] / N * 100 + '%';
        b.style.width = (g[g.length - 1] + 1 - g[0]) / N * 100 + '%';
        need.append(b);
      });
    }
    function renderTask() {
      $$('.ex-tab', tabs).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.task === task)));
      chips.textContent = '';
      T().instructions.forEach((x, i) => {
        const b = button('chipbtn');
        b.setAttribute('role', 'radio');
        if (COLOR[x.id]) { const d = el('span', 'dot'); d.style.background = COLOR[x.id]; b.append(d); }
        b.append(x.chip);
        b.addEventListener('click', () => { started = true; ins = i; renderIns(); run(); });
        chips.append(b);
      });
      renderIns();
    }
    function renderIns() {
      $$('.chipbtn', chips).forEach((b, i) => b.setAttribute('aria-checked', String(i === ins)));
      $('#ex-prompt').textContent = '“' + I().prompt + '”';
      drawFilm();
      ORDER.forEach((m) => {
        const c = cards[m], r = I().runs[m], N = T().chunks;
        c.lane.textContent = '';
        I().groups.forEach((g) => {
          const z = el('span', 'zone');
          z.style.left = g[0] / N * 100 + '%';
          z.style.width = (g[g.length - 1] + 1 - g[0]) / N * 100 + '%';
          c.lane.append(z);
        });
        for (let i = 0; i < 3; i++) c.lane.append(el('span', 'tick'));
        c.call = -1;
        ticks(m, 0);
        c.el.classList.remove('done');
        c.badge.textContent = r.success ? 'Success' : 'Failed';
        c.badge.className = 'verdict ' + (r.success ? 'ok' : 'bad');
        c.found.textContent = r.found + ' of ' + r.of + ' evidence found';
        c.v.pause();
        c.v.poster = dir + task + '_start.jpg';
        c.v.src = dir + task + '_' + m + '_' + I().id + '.mp4';
      });
    }
    function runOne(m) { const c = cards[m]; c.el.classList.remove('done'); c.v.currentTime = 0; play(c.v); }
    function run() { ORDER.forEach(runOne); }
    (function tick() {
      ORDER.forEach((m) => {
        const v = cards[m].v, n = I().runs[m].calls.length;
        if (v.duration) ticks(m, Math.min(Math.floor(v.currentTime / v.duration * n), n - 1));
      });
      requestAnimationFrame(tick);
    })();

    // move over the strip to look back through the history
    const wrap = $('.film-wrap');
    function look(e) {
      const box = film.getBoundingClientRect(), t = T(), N = t.chunks;
      const c = clamp(Math.floor((e.clientX - box.left) / box.width * N), 0, N - 1);
      const ev = t.events.filter((x) => c >= x.lo && c < x.hi)[0], im = peek.firstChild;
      im.style.backgroundImage = 'url(' + dir + task + '_chunks.jpg)';
      sprite(im, c, t.sprite.cols, t.sprite.rows);
      peek.lastChild.textContent = ev ? ev.name : 'chunk ' + (c + 1) + ' of ' + N;
      peek.style.left = clamp((c + 0.5) / N * box.width, 84, box.width - 84) + 'px';
      peek.hidden = false;
    }
    film.addEventListener('pointermove', look);
    film.addEventListener('pointerdown', look);
    film.addEventListener('pointerleave', () => { peek.hidden = true; });
    $('#ex-replay').addEventListener('click', run);

    renderTask();
    onWidth(wrap, drawFilm);
    if (!reduced) once($('#ex-runs'), () => { if (!started) run(); }, 0.5);
  })();

  /* ================================================================ ReWAM: scrolling drives write, score, read */
  (function rewam() {
    const W = M.rewam, N = W.chunks, S = M.demo.sprite, sec = $('#rewam'), root = $('#rw');
    const bars = $('.rw-bars'), regs = $('.rw-regs'), film = $('.rw-film'), wires = $('.rw-wires'), reader = $('.rw-reader'), zone = $('.rw-zone');
    const lo = W.groups[0][0], hi = W.groups[W.groups.length - 1].slice(-1)[0] + 1;
    const WHO = {
      native: 'Learns what to select from the prediction objective alone.',
      sup: 'Adds supervision from MOSAIC’s evidence annotations.',
      agent: 'Lets an external reasoning agent choose the moments.'
    };
    let step = -1, model = 'sup', stored = -1;
    const B = [], R = [], F = [];
    for (let i = 0; i < N; i++) {
      B.push(el('span')); R.push(el('span')); F.push(el('span'));
      B[i].style.transitionDelay = i * 3 + 'ms';
    }
    bars.append.apply(bars, B); regs.append.apply(regs, R); film.append.apply(film, F);
    zone.style.left = lo / N * 100 + '%';
    zone.style.width = (hi - lo) / N * 100 + '%';

    const picks = () => W[model].sel.filter((c) => c < N).slice().sort((a, b) => a - b);
    function state() {
      const sel = picks(), all = sel.concat([N - 1]), inside = sel.filter((c) => c >= lo && c < hi).length, score = W[model].score;
      root.className = 'rw s' + step + ' m-' + model;
      $$('.step').forEach((b, i) => b.setAttribute('aria-selected', String(i === step)));
      const h = new Array(N).fill(0);
      if (step > 0 && score) {
        const mn = Math.min.apply(null, score), mx = Math.max.apply(null, score);
        W[model].cand.forEach((c, i) => { if (c < N) h[c] = 0.06 + (score[i] - mn) / (mx - mn) * 0.94; });
      } else if (step > 0) sel.forEach((c) => { h[c] = 1; });
      for (let i = 0; i < N; i++) {
        const on = step > 0 && sel.indexOf(i) >= 0;
        B[i].style.transform = 'scaleY(' + h[i] + ')';
        B[i].classList.toggle('on', on);
        F[i].classList.toggle('on', on || (step === 2 && i === N - 1));
        F[i].classList.toggle('latest', i === N - 1);
      }
      $('#rw-caption').textContent = step === 0 ? 'While the task is unknown, store every moment in full, with a small register that summarises it.'
        : step === 1 ? '“Move the grey block along the path the green block took.” ' + (score ? 'Rank every moment through its register.' : 'The agent names the moments to read.')
          + ' ' + inside + ' of the top 3 ' + (inside === 1 ? 'is' : 'are') + ' real evidence.'
          : 'Predict from all registers, but only ' + all.length + ' of ' + N + ' moments in detail.';
      $('#rw-who').textContent = WHO[model];
      const ww = wires.clientWidth, wh = wires.clientHeight;      // drawn in real pixels so the dash covers each line exactly
      wires.setAttribute('viewBox', '0 0 ' + ww + ' ' + wh);
      wires.textContent = '';
      reader.textContent = '';
      all.forEach((c, i) => {
        const x = (c + 0.5) / N * ww, t = (i + 0.5) / all.length * ww;
        const p = svg('path', { d: 'M' + x + ' 0 C ' + x + ' ' + wh * 0.6 + ', ' + t + ' ' + wh * 0.4 + ', ' + t + ' ' + wh, pathLength: 1, 'class': i === all.length - 1 ? 'latest' : '' });
        p.style.animationDelay = i * 90 + 'ms';
        wires.append(p);
        const f = el('figure'), im = el('span'), box = el('div');
        sprite(im, c, S.cols, S.rows);
        im.style.animationDelay = 250 + i * 90 + 'ms';
        if (i === all.length - 1) f.className = 'latest';
        box.append(im);
        f.append(box, el('figcaption', null, i === all.length - 1 ? 'latest' : 'chunk ' + (c + 1)));
        reader.append(f);
      });
    }
    function slices() {
      const w = film.clientWidth / N, h = film.clientHeight;
      F.forEach((f, i) => slice(f, i, S.cols, S.rows, w, h));
    }
    function progress() {
      const r = sec.getBoundingClientRect(), p = clamp(-r.top / (r.height - window.innerHeight), 0, 0.9999) * 3;
      const s = Math.floor(p), f = p - s;
      $$('.step i').forEach((b, i) => { b.style.transform = 'scaleX(' + (i < s ? 1 : i > s ? 0 : f) + ')'; });
      const n = reduced || s > 0 ? N : Math.round(clamp(0.12 + f * 1.15, 0, 1) * N);
      if (n !== stored) { stored = n; for (let i = 0; i < N; i++) { R[i].classList.toggle('in', i < n); F[i].classList.toggle('in', i < n); } }
      if (s !== step) { step = s; state(); }
    }
    $$('.step').forEach((b) => b.addEventListener('click', () => {
      const top = sec.getBoundingClientRect().top + window.scrollY, span = sec.offsetHeight - window.innerHeight;
      window.scrollTo({ top: top + span * (Number(b.dataset.step) + 0.55) / 3, behavior: reduced ? 'auto' : 'smooth' });
    }));
    segmented($('#rw-model'), 'model', model, (m) => { model = m; state(); });
    window.addEventListener('scroll', progress, { passive: true });
    window.addEventListener('resize', progress);
    onWidth(film, () => { slices(); if (step >= 0) state(); });
    slices();
    progress();
  })();

  /* ================================================================ results: one chart for every task */
  (function race() {
    const METHODS = [['FastWAM', ''], ['Mem0', ''], ['LingBot-VA', ''], ['ReWAM-Native', 'native'], ['ReWAM-Sup', 'sup'], ['ReWAM-Agent', 'agent'], ['Oracle', 'oracle']];
    const DATA = {
      mosaic: {
        n: 7,
        title: 'Choosing the right evidence separates the methods',
        rows: [
          ['Average', 19.9, 17.6, 44.1, 43.3, 64.9, 90.3, 97.4],
          ['Store and Retrieve Blocks', 37, 26, 98, 98, 100, 98, 100], ['Store and Retrieve Blocks (6)', 19, 22, 98, 87, 82, 100, 100],
          ['Replay Block Trajectory', 0, 0, 0, 0, 74, 83, 94], ['Return to K-th Light', 12, 11, 45, 37, 81, 96, 99],
          ['Audit Tote History', 25, 25, 28, 29, 65, 85, 91], ['Calibrate Relay Routes', 14, 16, 12, 10, 14, 97, 100],
          ['Scan and Retrieve Parcels', 32, 23, 28, 42, 38, 73, 98]
        ]
      },
      rmbench: {
        n: 4,
        title: 'When the goal is known from the start, ReWAM stays on par with LingBot-VA',
        rows: [
          ['Average', 8.0, 42.0, 75.8, 76.7], ['Put Back Block', 0, 90, 100, 100], ['Rearrange Blocks', 10, 89, 100, 100], ['Swap T', 18, 14, 88, 93],
          ['Swap Blocks', 5, 67, 93, 98], ['Battery Try', 16, 28, 39, 44], ['Observe & Pick Up', 12, 4, 19, 14],
          ['Cover Blocks', 0, 68, 86, 93], ['Press Button', 0, 0, 57, 48], ['Blocks Ranking Try', 11, 18, 100, 100]
        ]
      }
    };
    const RECALL = [['Store and Retrieve Blocks', .17, .03, .80, .52], ['Store and Retrieve Blocks (6)', .09, .03, .53, .41], ['Replay Block Trajectory', .04, .00, 1.00, 1.00],
      ['Return to K-th Light', .31, .28, .99, .99], ['Audit Tote History', .07, .00, .77, .91], ['Calibrate Relay Routes', .11, .06, .38, .99], ['Scan and Retrieve Parcels', .16, .13, .38, .49]];
    const root = $('#race'), pills = $('#race-tasks');
    let bench = 'mosaic', row = 0, live = reduced;
    const R = METHODS.map((m) => {
      const d = el('div', 'bar-row ' + m[1]), bar = el('span', 'bar'), fill = el('i'), num = el('span', 'num', '0%');
      bar.append(fill);
      d.append(el('span', 'who', m[0]), bar, num);
      root.append(d);
      return { el: d, fill: fill, num: num, v: 0, raf: 0 };
    });
    function count(r, to, text) {
      cancelAnimationFrame(r.raf);
      const from = r.v, t0 = performance.now();
      if (reduced) { r.v = to; r.num.textContent = text; return; }
      (function f(t) {
        const p = clamp((t - t0) / 700, 0, 1), e = 1 - Math.pow(1 - p, 3);
        r.v = from + (to - from) * e;
        r.num.textContent = p < 1 ? Math.round(r.v) + '%' : text;
        if (p < 1) r.raf = requestAnimationFrame(f);
      })(t0);
    }
    function draw() {
      const D = DATA[bench], vals = D.rows[row].slice(1);
      $('#race-title').textContent = D.title;
      $$('button', pills).forEach((b, i) => b.setAttribute('aria-checked', String(i === row)));
      R.forEach((r, i) => {
        const on = i < D.n, v = on ? vals[i] : 0;
        r.el.classList.toggle('gone', !on);
        r.el.setAttribute('aria-hidden', String(!on));
        if (!live) return;
        r.fill.style.transform = 'scaleX(' + v / 100 + ')';
        count(r, v, (row === 0 ? v.toFixed(1) : v) + '%');
      });
    }
    function tasks() {
      pills.textContent = '';
      DATA[bench].rows.forEach((r, i) => {
        const b = button('chipbtn', r[0]);
        b.setAttribute('role', 'radio');
        b.addEventListener('click', () => { row = i; live = true; draw(); });
        pills.append(b);
      });
    }
    segmented($('#race-bench'), 'bench', bench, (b) => { bench = b; row = 0; live = true; tasks(); draw(); });
    tasks();
    draw();
    once(root, () => { live = true; draw(); }, 0.4);

    function table(caption, heads, rows, digits) {
      const w = el('div', 'tablewrap'), t = el('table', 'data'), h = el('tr'), th = el('thead'), tb = el('tbody');
      t.append(el('caption', null, caption));
      ['Task'].concat(heads).forEach((x) => { const c = el('th', null, x); c.scope = 'col'; h.append(c); });
      th.append(h);
      rows.forEach((r) => {
        const tr = el('tr', r[0] === 'Average' ? 'avg' : ''), c = el('th', null, r[0]);
        c.scope = 'row';
        tr.append(c);
        r.slice(1).forEach((v) => tr.append(el('td', null, digits(v, r[0]))));
        tb.append(tr);
      });
      t.append(th, tb);
      w.append(t);
      $('#tables').append(w);
    }
    const avgLast = (d) => d.rows.slice(1).concat([d.rows[0]]), pc = (v, n) => (n === 'Average' ? v.toFixed(1) : String(v)), names = METHODS.map((m) => m[0]);
    table('Success on MOSAIC (%), 100 episodes per task. Oracle uses ground-truth evidence and is a reference, not a method.', names, avgLast(DATA.mosaic), pc);
    table('Evidence recall at the first decision: share of required events found by the three retrieved chunks.', ['Random', 'ReWAM-Native', 'ReWAM-Sup', 'ReWAM-Agent'], RECALL, (v) => v.toFixed(2));
    table('Success on RMBench (%), where the goal is known from the start.', names.slice(0, 4), avgLast(DATA.rmbench), pc);
  })();

  /* ================================================================ line charts that draw themselves */
  function lineChart(root, cfg) {
    let live = reduced;
    function draw() {
      root.textContent = '';
      const narrow = root.clientWidth < 440, W = narrow ? 360 : 540, H = narrow ? 260 : 300;
      const m = { l: 40, r: narrow ? 62 : 148, t: 14, b: 42 }, pw = W - m.l - m.r, ph = H - m.t - m.b;
      const fx = (v) => m.l + pw * (v - cfg.x[0]) / (cfg.x[1] - cfg.x[0]), fy = (v) => m.t + ph * (1 - (v - cfg.y[0]) / (cfg.y[1] - cfg.y[0]));
      if (narrow) {                                            // wide charts name each line at its end instead
        const lg = el('ul', 'legend');
        cfg.series.forEach((s) => { const li = el('li'), k = el('i'); k.style.background = s.color; li.append(k, s.name); lg.append(li); });
        root.append(lg);
      }
      const g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': cfg.label, 'class': live ? 'live' : '' });
      cfg.yt.forEach((v) => g.append(svg('line', { 'class': 'grid', x1: m.l, x2: m.l + pw, y1: fy(v), y2: fy(v) }), svg('text', { 'class': 'axis', x: m.l - 10, y: fy(v) + 4.5, 'text-anchor': 'end' }, v)));
      cfg.xs.forEach((v) => g.append(svg('text', { 'class': 'axis', x: fx(v), y: m.t + ph + 20, 'text-anchor': 'middle' }, v)));
      g.append(svg('text', { 'class': 'axis', x: m.l + pw / 2, y: H - 3, 'text-anchor': 'middle' }, 'history length (chunks)'));
      const cross = svg('line', { 'class': 'cross', y1: m.t, y2: m.t + ph, visibility: 'hidden' });
      g.append(cross);
      const ends = cfg.series.map((s) => {
        const d = s.v.map((y, i) => (i ? 'L' : 'M') + fx(cfg.xs[i]).toFixed(1) + ' ' + fy(y).toFixed(1)).join(' ');
        g.append(svg('path', { d: d, stroke: s.color, 'class': s.dash ? 'ln dash' : 'ln', pathLength: s.dash ? null : 1 }));
        if (!s.dash) s.v.forEach((y, i) => { const c = svg('circle', { cx: fx(cfg.xs[i]), cy: fy(y), r: 4.2, fill: s.color, 'class': 'pt' }); c.style.transitionDelay = 250 + i * 260 + 'ms'; g.append(c); });
        return { s: s, y: fy(s.v[s.v.length - 1]) };
      }).sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 17) ends[i].y = ends[i - 1].y + 17;
      ends.forEach((e) => g.append(svg('text', { 'class': 'lab', x: m.l + pw + 10, y: e.y + 4.5 }, (narrow ? '' : e.s.name + ' ') + cfg.fmt(e.s.v[e.s.v.length - 1]))));
      const tip = el('div', 'tip');
      tip.hidden = true;
      root.append(g, tip);
      g.addEventListener('pointermove', (e) => {
        const box = g.getBoundingClientRect(), k = box.width / W, px = (e.clientX - box.left) / k, host = root.getBoundingClientRect();
        let i = 0;
        cfg.xs.forEach((v, j) => { if (Math.abs(fx(v) - px) < Math.abs(fx(cfg.xs[i]) - px)) i = j; });
        cross.setAttribute('x1', fx(cfg.xs[i])); cross.setAttribute('x2', fx(cfg.xs[i])); cross.setAttribute('visibility', 'visible');
        tip.textContent = '';
        tip.append(el('b', null, cfg.xs[i] + ' chunks'));
        cfg.series.forEach((s) => { const r = el('span'), n = el('em'), dot = el('i'); dot.style.background = s.color; n.append(dot, s.name); r.append(n, cfg.fmt(s.v[i])); tip.append(r); });
        tip.hidden = false;
        let left = box.left - host.left + fx(cfg.xs[i]) * k + 14;
        if (left + tip.offsetWidth > root.clientWidth - 4) left -= tip.offsetWidth + 28;
        tip.style.left = Math.max(left, 4) + 'px';
        tip.style.top = box.top - host.top + m.t * k + 6 + 'px';
      });
      g.addEventListener('pointerleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
    }
    onWidth(root, draw);
    draw();
    once(root, () => { live = true; $('svg', root).classList.add('live'); }, 0.4);
  }
  lineChart($('#chart-robust'), {
    label: 'Success on Return to K-th Light at history lengths of 28, 44, 76 and 108 chunks',
    xs: [28, 44, 76, 108], x: [22, 112], y: [0, 100], yt: [0, 25, 50, 75, 100], fmt: (v) => v + '%',
    series: [
      { name: 'Oracle', color: '#5d6676', dash: true, v: [95, 100, 100, 100] }, { name: 'ReWAM-Sup', color: '#1565c0', v: [80, 80, 65, 60] },
      { name: 'ReWAM-Native', color: '#c62828', v: [45, 30, 40, 40] }, { name: 'LingBot-VA', color: '#161b26', v: [70, 65, 0, 0] }
    ]
  });
  lineChart($('#chart-latency'), {
    label: 'Seconds per inference at history lengths of 8, 27, 54 and 145 chunks',
    xs: [8, 27, 54, 145], x: [0, 150], y: [6, 12], yt: [6, 8, 10, 12], fmt: (v) => v.toFixed(2) + ' s',
    series: [{ name: 'LingBot-VA', color: '#161b26', v: [6.75, 7.49, 8.35, 11.25] }, { name: 'ReWAM', color: '#c62828', v: [6.84, 7.02, 7.01, 7.04] }]
  });

  /* ================================================================ ATH: 100 episodes that regroup */
  (function episodes() {
    const root = $('#wf'), tip = $('#wf-tip'), GAP = 5;
    const E = M.ath.slice().sort((a, b) => b[4] - a[4] || b[2] - a[2]);
    const NOTE = 'Each mark is one Audit Tote History episode with ReWAM-Sup; squares succeeded, circles failed. The task needs evidence from two past visits.';
    let group = 'outcome';
    const heads = [el('p', 'wf-cap'), el('p', 'wf-cap')];
    const marks = E.map((e) => {
      const b = el('span', 'sq ' + (e[4] ? 'ok' : 'bad'));
      b.addEventListener('pointerenter', () => { tip.textContent = 'Scene ' + (e[0] + 1) + ', instruction ' + e[1] + ': ' + e[2] + ' of 2 visits found, ' + (e[4] ? 'success' : 'failure') + '.'; });
      b.addEventListener('pointerleave', () => { tip.textContent = NOTE; });
      return b;
    });
    root.append.apply(root, heads.concat(marks));
    function cap(h, big, text, x, y) {
      h.textContent = '';
      if (big) h.append(el('b', null, big), text);
      h.style.transform = 'translate(' + x + 'px,' + y + 'px)';
      h.style.opacity = big ? 1 : 0;
    }
    function layout() {
      const W = root.clientWidth, narrow = W < 640, size = narrow ? 18 : 26, p = size + GAP, top = 58;
      const spot = (list, x, y, w) => {
        const n = Math.floor((w + GAP) / p);
        list.forEach((m, i) => { m.style.width = m.style.height = size + 'px'; m.style.transform = 'translate(' + (x + i % n * p) + 'px,' + (y + Math.floor(i / n) * p) + 'px)'; m.style.transitionDelay = i * 5 + 'ms'; });
        return Math.ceil(list.length / n) * p;
      };
      if (group === 'outcome') {
        cap(heads[0], '65 of 100', 'succeed', 0, 0);
        cap(heads[1], '', '', 0, 0);
        root.style.height = top + spot(marks, 0, top, W) + 'px';
        return;
      }
      const full = marks.filter((m, i) => E[i][2] === 2), miss = marks.filter((m, i) => E[i][2] < 2), gap = 48;
      cap(heads[0], '64 of 68', 'succeed when both visits are found', 0, 0);
      if (narrow) {
        const h = top + spot(full, 0, top, W) + 22;
        cap(heads[1], '1 of 32', 'succeeds when either is missed', 0, h);
        root.style.height = h + top + spot(miss, 0, h + top, W) + 'px';
      } else {
        const w1 = (W - gap) * 0.64, w2 = W - gap - w1;
        cap(heads[1], '1 of 32', 'succeeds when either is missed', w1 + gap, 0);
        root.style.height = top + Math.max(spot(full, 0, top, w1), spot(miss, w1 + gap, top, w2)) + 'px';
      }
    }
    let touched = false;
    const set = segmented($('#wf-group'), 'group', group, (g) => { touched = true; group = g; layout(); });
    tip.textContent = NOTE;
    onWidth(root, layout);
    layout();
    once(root, () => setTimeout(() => { if (!touched) set('evidence'); }, reduced ? 0 : 900), 0.6);
  })();

  /* ================================================================ copy BibTeX */
  const copy = $('#copy-bib');
  copy.addEventListener('click', () => {
    const done = () => { copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy BibTeX'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText($('#bibtex').textContent).then(done, () => {});
    else {
      const r = document.createRange(), s = window.getSelection();
      r.selectNodeContents($('#bibtex')); s.removeAllRanges(); s.addRange(r);
      try { document.execCommand('copy'); done(); } catch (err) { /* the text stays selected to copy by hand */ }
    }
  });
})();
