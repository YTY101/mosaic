(function () {
  'use strict';
  var M = window.MOSAIC;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  function sprite(node, ch, cols, rows) {
    node.style.backgroundSize = (cols * 100) + '% ' + (rows * 100) + '%';
    node.style.backgroundPosition = (cols > 1 ? (ch % cols) / (cols - 1) * 100 : 0) + '% '
      + (rows > 1 ? Math.floor(ch / cols) / (rows - 1) * 100 : 0) + '%';
  }
  function whenVisible(node, fn, threshold) {
    if (!('IntersectionObserver' in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { io.disconnect(); fn(); }
    }, { threshold: threshold || 0.3 });
    io.observe(node);
  }
  // a group of buttons where exactly one is chosen
  function segmented(root, attr, initial, onChange) {
    var buttons = $$('button', root);
    function set(v, silent) {
      buttons.forEach(function (b) { b.setAttribute('aria-checked', b.dataset[attr] === String(v) ? 'true' : 'false'); });
      if (!silent) onChange(v);
    }
    buttons.forEach(function (b) { b.addEventListener('click', function () { set(b.dataset[attr]); }); });
    set(initial, true);
    return set;
  }
  var COLOR = { red: '#e53935', green: '#43a047', blue: '#1e88e5', cyan: '#00acc1', magenta: '#d81b60', yellow: '#f9a825' };
  var MODELS = {
    native: { name: 'ReWAM-Native', color: '#c62828' },
    sup: { name: 'ReWAM-Sup', color: '#1565c0' },
    agent: { name: 'ReWAM-Agent', color: '#ef6c00' }
  };
  var ORDER = ['native', 'sup', 'agent'];

  /* ================================================================ hero: one history, three instructions */
  (function hero() {
    var D = M.demo, N = D.chunks, cols = ['red', 'green', 'blue'], WCOLS = 14;
    var wall = $('#wall'), status = $('#demo-status'), chip = $('#demo-chip');
    var history = $('#demo-history'), choices = $('#demo-choices');
    var rollouts = {}, tiles = [], mode = 'history', raf = 0, rowsN = Math.ceil(N / WCOLS);
    cols.forEach(function (c) { rollouts[c] = $('#demo-' + c); });

    for (var i = 0; i < N; i++) {
      var t = el('span', 'tile'), cx = i % WCOLS, cy = Math.floor(i / WCOLS);
      sprite(t, i, D.sprite.cols, D.sprite.rows);
      cols.forEach(function (c) {
        var s = D.rollouts[c].span;
        if (i >= s[0] && i < s[1]) t.classList.add('d-' + c);
      });
      // enlarged tiles grow away from the wall's edges
      t.style.transformOrigin = (cx < 2 ? 'left' : cx > WCOLS - 3 ? 'right' : 'center') + ' '
        + (cy < 1 ? 'top' : cy >= rowsN - 1 ? 'bottom' : 'center');
      wall.appendChild(t);
      tiles.push(t);
    }

    function store(upTo) { tiles.forEach(function (t, i) { t.classList.toggle('stored', i < upTo); }); }
    function hits(sel) { tiles.forEach(function (t, i) { t.classList.toggle('hit', sel.indexOf(i) >= 0); }); }
    function show(video) {
      history.hidden = video !== history;
      cols.forEach(function (c) { rollouts[c].hidden = rollouts[c] !== video; });
    }
    function pressed(col) {
      $$('.choice', choices).forEach(function (b) { b.setAttribute('aria-pressed', b.dataset.col === col ? 'true' : 'false'); });
    }
    function awaitChoice() {
      mode = 'await';
      store(N);
      chip.textContent = 'Instruction arrives';
      chip.classList.add('go');
      status.textContent = 'Now the instruction arrives. Choose one.';
      choices.classList.add('ready');
    }
    function tick() {
      cancelAnimationFrame(raf);
      if (mode === 'history') {
        store(Math.ceil(history.currentTime / (history.duration || D.history_seconds) * N));
      } else if (rollouts[mode]) {
        var r = D.rollouts[mode], v = rollouts[mode];
        var call = Math.min(Math.floor(v.currentTime / (v.duration || r.seconds) * r.calls.length), r.calls.length - 1);
        hits(r.calls[Math.max(call, 0)]);
      }
      raf = requestAnimationFrame(tick);
    }
    function playHistory() {
      mode = 'history';
      pressed(null);
      hits([]);
      store(0);
      wall.className = 'wall';
      choices.classList.remove('ready');
      chip.textContent = 'History';
      chip.classList.remove('go');
      status.textContent = 'The robot is watching three blocks being moved. It has no task yet.';
      cols.forEach(function (c) { rollouts[c].pause(); });
      show(history);
      history.currentTime = 0;
      play(history);
      tick();
    }
    function choose(col) {
      var r = D.rollouts[col], v = rollouts[col];
      mode = col;
      history.pause();
      cols.forEach(function (c) { if (c !== col) rollouts[c].pause(); });
      store(N);
      wall.className = 'wall picked p-' + col;
      pressed(col);
      choices.classList.remove('ready');
      chip.textContent = 'Execution';
      chip.classList.add('go');
      status.textContent = 'Executing. At each step, only three of the ' + N + ' stored chunks are read in detail.';
      show(v);
      v.currentTime = 0;
      play(v);
      v.onended = function () {
        var all = 0, inside = 0;
        r.calls.forEach(function (sel) { sel.forEach(function (ch) { all++; if (ch >= r.span[0] && ch < r.span[1]) inside++; }); });
        status.textContent = (r.success ? 'Done: the grey block followed the ' + col + ' block’s route. ' : 'This rollout failed. ')
          + inside + ' of ' + all + ' detailed reads came from the ' + col + ' block’s demonstration.';
      };
      tick();
    }

    history.addEventListener('ended', awaitChoice);
    choices.addEventListener('click', function (e) {
      var b = e.target.closest('.choice');
      if (b) choose(b.dataset.col);
    });
    $('#demo-replay').addEventListener('click', playHistory);
    if (reduced) awaitChoice();          // no autoplay: show the stored history and let the visitor choose
    else whenVisible($('.demo-grid'), playHistory, 0.35);
  })();

  /* ================================================================ benchmark explorer */
  (function explorer() {
    var X = M.explorer, base = 'static/media/ex/';
    var tabs = $('#ex-tabs'), video = $('#ex-video'), chip = $('#ex-chip'), verdict = $('#ex-verdict');
    var grid = $('#ex-grid'), chips = $('#ex-chips'), read = $('#ex-read');
    var S = { task: 'audit', ins: 0, model: 'sup', mode: 'idle', call: 0 };
    var raf = 0, cells = [], rows = {}, peek = null;
    function T() { return X.tasks[S.task]; }
    function I() { return T().instructions[S.ins]; }
    function R(m) { return I().runs[m || S.model]; }
    function pct(x) { return (x / T().chunks * 100) + '%'; }
    function eventAt(c) {
      var ev = T().events.filter(function (e) { return c >= e.lo && c < e.hi; })[0];
      return ev ? ev.name : null;
    }
    function needIndex(c) {
      var g = I().groups;
      for (var i = 0; i < g.length; i++) if (g[i].indexOf(c) >= 0) return i + 1;
      return 0;
    }

    X.order.forEach(function (k) {
      var t = X.tasks[k], b = el('button', 'ex-tab'), img = el('img'), txt = el('span', 'ex-tab-text');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.dataset.task = k;
      img.src = base + k + '_start.jpg';
      img.alt = '';
      img.width = 96;
      img.height = 72;
      txt.appendChild(el('b', null, t.abbr));
      txt.appendChild(el('span', null, t.name));
      b.appendChild(img);
      b.appendChild(txt);
      b.addEventListener('click', function () { setTask(k, 0, 'sup', true); });
      tabs.appendChild(b);
    });

    function row(label, cls) {
      var r = el('div', 'tl-row ' + cls), l = el('span', 'tl-label', label), tr = el('span', 'tl-track'), side = el('span', 'tl-side');
      r.appendChild(l); r.appendChild(tr); r.appendChild(side);
      grid.appendChild(r);
      return { el: r, label: l, track: tr, side: side };
    }
    function marks(m, sel) {
      var tr = rows[m].track, N = T().chunks;
      $$('.mark', tr).forEach(function (x) { x.remove(); });
      sel.forEach(function (c) {
        if (c >= N) return;                                   // written during execution, not part of the history
        var k = el('span', 'mark' + (needIndex(c) ? ' hit' : ''));
        k.style.left = pct(c + 0.5);
        tr.appendChild(k);
      });
    }
    function thumbs() {
      var t = T(), sel = R().calls[S.call] || [];
      read.textContent = '';
      $('#ex-read-label').textContent = MODELS[S.model].name + ' reads these chunks in detail'
        + (R().calls.length > 1 ? ' (decision ' + (S.call + 1) + ' of ' + R().calls.length + ')' : '');
      sel.forEach(function (c) {
        var f = el('figure'), th = el('div', 'thumb'), cap = el('figcaption');
        if (c < t.chunks) {
          th.style.backgroundImage = 'url(' + base + S.task + '_chunks.jpg)';
          sprite(th, c, t.sprite.cols, t.sprite.rows);
          cap.textContent = 'chunk ' + (c + 1) + (eventAt(c) ? ': ' + eventAt(c) : '');
          if (needIndex(c)) f.classList.add('hit');
        } else {
          th.classList.add('blank');
          cap.textContent = 'a chunk from the rollout itself';
        }
        f.appendChild(th); f.appendChild(cap);
        read.appendChild(f);
      });
    }
    function seen(n) { cells.forEach(function (c, i) { c.classList.toggle('unseen', i >= n); }); }

    function renderGrid() {
      var t = T(), ins = I(), N = t.chunks, r;
      grid.textContent = '';
      rows = {};
      // events of this history, with the ones this instruction needs numbered
      r = row('Events', 'tl-events');
      t.events.forEach(function (e) {
        var b = el('span', 'ev');
        b.style.left = pct(e.lo);
        b.style.width = pct(e.hi - e.lo);
        b.title = e.name;
        if (ins.groups.some(function (g) { return g.some(function (c) { return c >= e.lo && c < e.hi; }); })) b.classList.add('need');
        r.track.appendChild(b);
      });
      ins.groups.forEach(function (g, gi) {
        var n = el('span', 'ev-num', String(gi + 1));
        n.style.left = pct((g[0] + g[g.length - 1] + 1) / 2);
        r.track.appendChild(n);
      });
      r.side.textContent = N + ' chunks';
      // the stored history, one cell per chunk
      r = row('History', 'tl-strip');
      cells = [];
      for (var c = 0; c < N; c++) {
        var cell = el('span', 'cell' + (needIndex(c) ? ' need' : ''));
        r.track.appendChild(cell);
        cells.push(cell);
      }
      peek = el('span', 'peek');
      peek.appendChild(el('span', 'peek-img'));
      peek.appendChild(el('span', 'peek-cap'));
      peek.hidden = true;
      r.track.appendChild(peek);
      (function (track) {
        function move(e) {
          var box = track.getBoundingClientRect(), c = Math.min(N - 1, Math.max(0, Math.floor((e.clientX - box.left) / box.width * N)));
          var im = peek.firstChild;
          im.style.backgroundImage = 'url(' + base + S.task + '_chunks.jpg)';
          sprite(im, c, t.sprite.cols, t.sprite.rows);
          peek.lastChild.textContent = 'chunk ' + (c + 1) + (eventAt(c) ? ': ' + eventAt(c) : '');
          peek.style.left = Math.min(Math.max((c + 0.5) / N * box.width, 66), box.width - 66) + 'px';
          peek.hidden = false;
        }
        track.addEventListener('pointermove', move);
        track.addEventListener('pointerdown', move);
        track.addEventListener('pointerleave', function () { peek.hidden = true; });
      })(r.track);
      r.side.textContent = 'hover to look';
      // one row per model: where it looked, what it found, how the rollout ended
      ORDER.forEach(function (m) {
        var run = ins.runs[m], b = el('button', 'tl-row tl-model m-' + m);
        b.type = 'button';
        b.setAttribute('role', 'radio');
        var l = el('span', 'tl-label'), tr = el('span', 'tl-track'), side = el('span', 'tl-side');
        l.appendChild(el('span', 'swatch ' + m));
        l.appendChild(document.createTextNode(MODELS[m].name.replace('ReWAM-', '')));
        ins.groups.forEach(function (g) {
          var z = el('span', 'zone');
          z.style.left = pct(g[0]);
          z.style.width = pct(g[g.length - 1] + 1 - g[0]);
          tr.appendChild(z);
        });
        side.appendChild(el('span', 'found', run.found + ' of ' + run.of + ' found'));
        side.appendChild(el('span', 'badge ' + (run.success ? 'ok' : 'bad'), run.success ? 'Success' : 'Failed'));
        b.appendChild(l); b.appendChild(tr); b.appendChild(side);
        b.setAttribute('aria-label', MODELS[m].name + ': ' + run.found + ' of ' + run.of + ' evidence events found at the first decision, rollout '
          + (run.success ? 'succeeded' : 'failed'));
        b.addEventListener('click', function () { setModel(m, true); });
        grid.appendChild(b);
        rows[m] = { el: b, track: tr };
        marks(m, run.calls[0]);
      });
      // what the numbers on the Events row stand for
      var needs = $('#ex-needs');
      needs.textContent = '';
      needs.appendChild(el('span', 'needs-label', 'This instruction needs'));
      ins.needs.forEach(function (n, i) {
        var s = el('span', 'need-item');
        s.appendChild(el('span', 'ev-num static', String(i + 1)));
        s.appendChild(document.createTextNode(n));
        needs.appendChild(s);
      });
      if (S.task === 'rbt') needs.appendChild(el('span', 'needs-note', 'The first decision needs only stop 1; later stops are retrieved as the rollout advances.'));
    }

    function renderTask() {
      var t = T();
      $$('.ex-tab', tabs).forEach(function (b) { b.setAttribute('aria-selected', b.dataset.task === S.task ? 'true' : 'false'); });
      $('#ex-name').textContent = t.name;
      $('#ex-demand').textContent = 'Recall of ' + t.demand;
      $('#ex-blurb').textContent = t.blurb;
      chips.textContent = '';
      t.instructions.forEach(function (ins, i) {
        var b = el('button', 'chipbtn');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        if (COLOR[ins.id]) {
          var d = el('span', 'dot');
          d.style.background = COLOR[ins.id];
          b.appendChild(d);
        }
        b.appendChild(document.createTextNode(ins.chip));
        b.addEventListener('click', function () { setIns(i, true); });
        chips.appendChild(b);
      });
      renderIns();
    }
    function renderIns() {
      $$('.chipbtn', chips).forEach(function (b, i) { b.setAttribute('aria-checked', i === S.ins ? 'true' : 'false'); });
      $('#ex-prompt').textContent = '“' + I().prompt + '”';
      renderGrid();
      renderModel();
      idle();
    }
    function renderModel() {
      ORDER.forEach(function (m) {
        rows[m].el.setAttribute('aria-checked', m === S.model ? 'true' : 'false');
        marks(m, I().runs[m].calls[0]);
      });
      S.call = 0;
      thumbs();
      $('#ex-play').textContent = 'Play the ' + MODELS[S.model].name.replace('ReWAM-', '') + ' rollout';
    }

    function idle() {
      cancelAnimationFrame(raf);
      video.pause();
      video.removeAttribute('src');
      video.poster = base + S.task + '_start.jpg';
      video.load();
      S.mode = 'idle';
      chip.textContent = 'Start state';
      chip.className = 'chip';
      verdict.hidden = true;
      seen(T().chunks);
    }
    function loop() {
      cancelAnimationFrame(raf);
      (function tick() {
        var d = video.duration, N = T().chunks;
        if (S.mode === 'history') seen(d ? Math.ceil(video.currentTime / d * N) : 0);
        else if (S.mode === 'run') {
          var calls = R().calls, ci = d ? Math.min(Math.floor(video.currentTime / d * calls.length), calls.length - 1) : 0;
          if (ci !== S.call) { S.call = ci; marks(S.model, calls[ci]); thumbs(); }
        }
        raf = requestAnimationFrame(tick);
      })();
    }
    function playRun() {
      S.mode = 'run';
      S.call = 0;
      marks(S.model, R().calls[0]);
      thumbs();
      seen(T().chunks);
      verdict.hidden = true;
      chip.textContent = 'Execution, ' + MODELS[S.model].name;
      chip.className = 'chip go';
      video.src = base + S.task + '_' + S.model + '_' + I().id + '.mp4';
      play(video);
      loop();
    }
    function playHistory() {
      S.mode = 'history';
      verdict.hidden = true;
      chip.textContent = 'History';
      chip.className = 'chip';
      video.src = base + S.task + '_history.mp4';
      play(video);
      loop();
    }
    video.addEventListener('ended', function () {
      cancelAnimationFrame(raf);
      if (S.mode === 'run') {
        var ok = R().success;
        verdict.textContent = ok ? 'Success' : 'Failed';
        verdict.className = 'verdict ' + (ok ? 'ok' : 'bad');
        verdict.hidden = false;
      } else if (S.mode === 'history') {
        seen(T().chunks);
        chip.textContent = 'Instruction arrives';
        chip.className = 'chip go';
      }
    });

    function setTask(k, ins, model, go) { S.task = k; S.ins = ins || 0; S.model = model || 'sup'; renderTask(); if (go) playRun(); }
    function setIns(i, go) { S.ins = i; renderIns(); if (go) playRun(); }
    function setModel(m, go) { S.model = m; renderModel(); if (go) playRun(); }
    $('#ex-play').addEventListener('click', playRun);
    $('#ex-history').addEventListener('click', playHistory);

    renderTask();
    if (!reduced) whenVisible($('.ex-body'), function () { if (S.mode === 'idle') playRun(); }, 0.5);
    // other sections can open a specific case
    window.mosaicExplore = function (task, ins, model) {
      setTask(task, ins, model, false);
      $('#benchmark').scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
      setTimeout(playRun, reduced ? 0 : 700);
    };
  })();

  /* ================================================================ ReWAM: write, score, read */
  (function rewam() {
    var W = M.rewam, N = W.chunks, step = 0, model = 'sup', touched = false;
    var root = $('#rw-svg'), cap = $('#rw-caption'), pill = $('#rw-instruction');
    var last = W.groups[W.groups.length - 1];
    var lo = W.groups[0][0], hi = last[last.length - 1] + 1;
    var TINT = { native: '#ff8a80', sup: '#7cc0ff', agent: '#ffb74d' };
    var x0 = 104, x1 = 752, cw = (x1 - x0) / N;
    function X(c) { return x0 + c * cw; }
    function picks() { return W[model].sel.filter(function (c) { return c < N; }); }
    function add(tag, attrs, text) { var e = svg(tag, attrs, text); root.appendChild(e); return e; }

    function render() {
      var sel = picks(), readSet = sel.concat([N - 1]), tint = TINT[model], inside = sel.filter(function (c) { return c >= lo && c < hi; }).length;
      root.textContent = '';
      $$('.rw-step').forEach(function (b) { b.setAttribute('aria-selected', Number(b.dataset.step) === step ? 'true' : 'false'); });
      pill.textContent = step === 0 ? 'No instruction yet' : '“Move the grey block along the path the green block took.”';
      pill.classList.toggle('none', step === 0);

      // where the evidence for this instruction lies
      if (step > 0) {
        add('rect', { x: X(lo), y: 30, width: (hi - lo) * cw, height: 206, rx: 4, 'class': 'rw-zone' });
        add('text', { x: X((lo + hi) / 2), y: 22, 'text-anchor': 'middle', 'class': 'rw-zone-label' }, 'the green block’s demonstration');
      }
      // row labels
      add('text', { x: x0 - 12, y: 96, 'text-anchor': 'end', 'class': 'rw-label' + (step > 0 ? '' : ' off') }, 'score');
      add('text', { x: x0 - 12, y: 151, 'text-anchor': 'end', 'class': 'rw-label' }, 'registers');
      add('text', { x: x0 - 12, y: 196, 'text-anchor': 'end', 'class': 'rw-label' }, 'detailed');
      add('text', { x: x0, y: 252, 'class': 'rw-axis' }, 'oldest chunk');
      add('text', { x: step === 2 ? x1 - 14 : x1, y: 252, 'text-anchor': 'end', 'class': 'rw-axis' }, 'latest chunk');

      // scores: one bar per stored chunk (real values, rescaled to the lane)
      var S = W[model];
      if (step > 0 && S.score) {
        var mn = Math.min.apply(null, S.score), mx = Math.max.apply(null, S.score);
        S.cand.forEach(function (c, i) {
          if (c >= N) return;
          var h = 5 + (S.score[i] - mn) / (mx - mn) * 88, on = sel.indexOf(c) >= 0;
          var b = add('rect', { x: X(c) + 0.7, y: 132 - h, width: cw - 1.4, height: h, 'class': 'rw-bar' + (on ? ' on' : '') });
          if (on) b.style.fill = tint;
          b.style.animationDelay = (c * 4) + 'ms';
        });
      } else if (step > 0) {
        add('text', { x: (x0 + x1) / 2, y: 92, 'text-anchor': 'middle', 'class': 'rw-note' }, 'no scores: an external agent watches the history and names the chunks');
      }
      if (step === 0) add('text', { x: (x0 + x1) / 2, y: 92, 'text-anchor': 'middle', 'class': 'rw-note' }, 'nothing is ranked yet: the robot does not know what it will be asked');
      if (step > 0) sel.forEach(function (c) {
        add('path', { d: 'M' + (X(c) + cw / 2 - 5) + ' ' + (S.score ? 30 : 118) + ' h10 l-5 8 z', fill: tint, 'class': 'rw-pick' });
      });

      // memory: a register and the detailed features of every chunk
      for (var c = 0; c < N; c++) {
        var isRead = readSet.indexOf(c) >= 0;
        var reg = add('rect', { x: X(c) + 0.7, y: 142, width: cw - 1.4, height: 9, rx: 1, 'class': 'rw-reg' });
        var fine = add('rect', { x: X(c) + 0.7, y: 160, width: cw - 1.4, height: 62, rx: 1.5,
          'class': 'rw-fine' + (step === 2 ? (isRead ? ' read' : ' skip') : step === 1 && sel.indexOf(c) >= 0 ? ' pick' : '') });
        if (step === 2 && sel.indexOf(c) >= 0) fine.style.fill = tint;
        if (step === 0) { reg.style.animationDelay = fine.style.animationDelay = (c * 7) + 'ms'; reg.classList.add('in'); fine.classList.add('in'); }
      }

      // read: what the prediction attends to
      if (step === 2) {
        var bx = 300, bw = 300, by = 304;
        add('path', { d: 'M32 146.5 H 22 V ' + (by + 26) + ' H ' + bx, 'class': 'rw-wire all' });
        add('text', { x: 32, y: by + 18, 'class': 'rw-axis' }, 'all ' + N + ' registers');
        readSet.forEach(function (c, i) {
          var cx = X(c) + cw / 2, tx = bx + bw * (i + 1) / (readSet.length + 1), mine = sel.indexOf(c) >= 0;
          var p = add('path', { d: 'M' + cx + ' 222 C ' + cx + ' 268, ' + tx + ' 262, ' + tx + ' ' + by, 'class': 'rw-wire' });
          p.style.stroke = mine ? tint : '#ffffff';
          p.style.animationDelay = (i * 90) + 'ms';
        });
        add('rect', { x: bx, y: by, width: bw, height: 52, rx: 10, 'class': 'rw-box' });
        add('text', { x: bx + bw / 2, y: by + 23, 'text-anchor': 'middle', 'class': 'rw-box-title' }, 'Predict next frames and actions');
        add('text', { x: bx + bw / 2, y: by + 41, 'text-anchor': 'middle', 'class': 'rw-box-sub' },
          readSet.length + ' of ' + N + ' chunks read in detail');
        add('text', { x: bx + bw + 14, y: by + 30, 'class': 'rw-axis' }, 'LingBot-VA: all ' + N);
      }

      if (step < 2) {
        add('rect', { x: 300, y: 304, width: 300, height: 52, rx: 10, 'class': 'rw-box ghost' });
        add('text', { x: 450, y: 334, 'text-anchor': 'middle', 'class': 'rw-box-title ghost' }, 'Predict next frames and actions');
      }

      var who = MODELS[model].name;
      cap.textContent = step === 0
        ? 'While the robot watches, all ' + N + ' chunks are stored: a small register that summarises each one, and its detailed features. Nothing is discarded, because the task is still unknown.'
        : step === 1
          ? (model === 'agent'
            ? who + ' hands the choice to an external reasoning agent, which watches the history and names the chunks to read. '
            : who + ' scores every stored chunk through its register and keeps the top three. ')
            + 'Here ' + inside + ' of its 3 picks ' + (inside === 1 ? 'falls' : 'fall') + ' inside the green block’s demonstration.'
          : 'The prediction reads all ' + N + ' registers, the latest chunk, and the detailed features of the three picks only: '
            + readSet.length + ' of ' + N + ' chunks in detail, however long the history is.';
    }

    $$('.rw-step').forEach(function (b) {
      b.addEventListener('click', function () { touched = true; step = Number(b.dataset.step); render(); });
    });
    segmented($('#rw-model'), 'model', model, function (m) { touched = true; model = m; if (step === 0) step = 1; render(); });
    render();
    // one guided pass through the three steps the first time the diagram is seen
    if (!reduced) whenVisible($('.rw-canvas'), function () {
      [1, 2].forEach(function (s, i) {
        setTimeout(function () { if (!touched) { step = s; render(); } }, 2200 * (i + 1));
      });
    }, 0.6);
  })();

  /* ================================================================ results: tables with bars */
  var METHODS = ['FastWAM', 'Mem0', 'LingBot-VA', 'Native', 'Sup', 'Agent', 'Oracle'];
  var TASKS = [
    ['srb', 'SRB', 'Store and Retrieve Blocks'], ['srb6', 'SRB6', 'Store and Retrieve Blocks (6)'],
    ['rbt', 'RBT', 'Replay Block Trajectory'], ['kth6', 'KTH', 'Return to K-th Light'],
    ['audit', 'ATH', 'Audit Tote History'], ['crr', 'CRR', 'Calibrate Relay Routes'], ['parcels', 'SRP', 'Scan and Retrieve Parcels']
  ];
  var SUCCESS = [
    [37, 26, 98, 98, 100, 98, 100], [19, 22, 98, 87, 82, 100, 100], [0, 0, 0, 0, 74, 83, 94], [12, 11, 45, 37, 81, 96, 99],
    [25, 25, 28, 29, 65, 85, 91], [14, 16, 12, 10, 14, 97, 100], [32, 23, 28, 42, 38, 73, 98]
  ];
  var SUCCESS_AVG = [19.9, 17.6, 44.1, 43.3, 64.9, 90.3, 97.4];
  // per task: [hit, recall, full coverage] at K = 3 for Random, Native, Sup, Agent
  var RETR = [
    [[.17, .17, .17], [.03, .03, .03], [.80, .80, .80], [.52, .52, .52]],
    [[.09, .09, .09], [.03, .03, .03], [.53, .53, .53], [.41, .41, .41]],
    [[.04, .04, .04], [.00, .00, .00], [1.00, 1.00, 1.00], [1.00, 1.00, 1.00]],
    [[.53, .31, .14], [.53, .28, .08], [1.00, .99, .98], [1.00, .99, .98]],
    [[.13, .07, .01], [.00, .00, .00], [.86, .77, .68], [.94, .91, .87]],
    [[.21, .11, .01], [.11, .06, .00], [.64, .38, .12], [1.00, .99, .98]],
    [[.42, .16, .00], [.40, .13, .00], [.87, .38, .00], [1.00, .49, .00]]
  ];
  var RMB = [
    ['Put Back Block', 0, 90, 100, 100], ['Rearrange Blocks', 10, 89, 100, 100], ['Swap T', 18, 14, 88, 93],
    ['Swap Blocks', 5, 67, 93, 98], ['Battery Try', 16, 28, 39, 44], ['Observe & Pick Up', 12, 4, 19, 14],
    ['Cover Blocks', 0, 68, 86, 93], ['Press Button', 0, 0, 57, 48], ['Blocks Ranking Try', 11, 18, 100, 100]
  ];
  var RMB_AVG = [8.0, 42.0, 75.8, 76.7];

  function cell(v, max, text, cls) {
    var td = el('td', cls || ''), bar = el('span', 'bar'), num = el('span', 'num', text);
    bar.style.setProperty('--v', Math.max(0, Math.min(1, v / max)));
    td.appendChild(bar); td.appendChild(num);
    return td;
  }
  function th(text, cls, scope) {
    var h = el('th', cls || '', text);
    h.setAttribute('scope', scope || 'col');
    return h;
  }
  function bestOf(vals, skip) {
    var m = -1;
    vals.forEach(function (v, i) { if (i !== skip && v > m) m = v; });
    return m;
  }

  (function matrix() {
    var table = $('#mx'), capEl = $('#mx-cap'), metricCtl = $('#mx-metric'), view = 'success', metric = 1;
    function taskHead(tr, t) {
      var h = th('', 'l', 'row'), b = el('button', 'rowbtn');
      b.type = 'button';
      b.title = 'Open ' + t[2] + ' in the explorer';
      b.appendChild(el('abbr', null, t[1]));
      b.appendChild(el('span', 'full', t[2]));
      b.addEventListener('click', function () { window.mosaicExplore(t[0], 0, 'sup'); });
      h.appendChild(b);
      tr.appendChild(h);
    }
    function render() {
      var head = el('thead'), body = el('tbody'), tr = el('tr');
      table.textContent = '';
      metricCtl.hidden = view !== 'retrieval';
      tr.appendChild(th('Task', 'l'));
      if (view === 'success') {
        METHODS.forEach(function (m, i) { tr.appendChild(th(i >= 3 && i <= 5 ? 'ReWAM-' + m : m, i >= 3 && i <= 5 ? 'ours' : i === 6 ? 'ref' : '')); });
        head.appendChild(tr);
        TASKS.forEach(function (t, r) {
          var row = el('tr'), best = bestOf(SUCCESS[r], 6);
          taskHead(row, t);
          SUCCESS[r].forEach(function (v, i) {
            row.appendChild(cell(v, 100, String(v), (i >= 3 && i <= 5 ? 'ours' : i === 6 ? 'ref' : '') + (i !== 6 && v === best ? ' best' : '')));
          });
          body.appendChild(row);
        });
        var foot = el('tfoot'), fr = el('tr'), bestA = bestOf(SUCCESS_AVG, 6);
        fr.appendChild(th('Average', 'l', 'row'));
        SUCCESS_AVG.forEach(function (v, i) {
          fr.appendChild(cell(v, 100, v.toFixed(1), (i >= 3 && i <= 5 ? 'ours' : i === 6 ? 'ref' : '') + (i !== 6 && v === bestA ? ' best' : '')));
        });
        foot.appendChild(fr);
        table.appendChild(head); table.appendChild(body); table.appendChild(foot);
        capEl.textContent = 'Manipulation success on MOSAIC (%), 100 episodes per task. Oracle is trained and evaluated with ground-truth evidence and is a reference, not a method. Click a task to open it in the explorer.';
      } else {
        ['Random', 'ReWAM-Native', 'ReWAM-Sup', 'ReWAM-Agent'].forEach(function (m, i) { tr.appendChild(th(m, i ? 'ours' : 'ref')); });
        head.appendChild(tr);
        TASKS.forEach(function (t, r) {
          var row = el('tr'), vals = RETR[r].map(function (x) { return x[metric]; }), best = bestOf(vals, 0);
          taskHead(row, t);
          vals.forEach(function (v, i) { row.appendChild(cell(v, 1, v.toFixed(2), (i ? 'ours' : 'ref') + (i && v === best && v > 0 ? ' best' : ''))); });
          body.appendChild(row);
        });
        table.appendChild(head); table.appendChild(body);
        capEl.textContent = ['Hit: at least one required event is among the three retrieved chunks.',
          'Recall: the share of required events found by the three retrieved chunks.',
          'Full coverage: every required event is found by the three retrieved chunks.'][metric]
          + ' Measured at the first decision; Random picks three chunks uniformly.';
      }
      $('#mx-title').textContent = view === 'success' ? 'Success on MOSAIC follows how well the evidence is selected'
        : 'Supervision and an external agent find the evidence that the native selector misses';
    }
    segmented($('#mx-view'), 'view', view, function (v) { view = v; render(); });
    segmented(metricCtl, 'metric', metric, function (v) { metric = Number(v); render(); });
    render();
  })();

  (function rmbench() {
    var table = $('#rmb'), head = el('thead'), body = el('tbody'), foot = el('tfoot'), tr = el('tr'), fr = el('tr');
    tr.appendChild(th('Task', 'l'));
    ['FastWAM', 'Mem0', 'LingBot-VA', 'ReWAM-Native'].forEach(function (m, i) { tr.appendChild(th(m, i === 3 ? 'ours' : '')); });
    head.appendChild(tr);
    RMB.forEach(function (r) {
      var row = el('tr'), vals = r.slice(1), best = bestOf(vals, -1);
      row.appendChild(th(r[0], 'l', 'row'));
      vals.forEach(function (v, i) { row.appendChild(cell(v, 100, String(v), (i === 3 ? 'ours' : '') + (v === best ? ' best' : ''))); });
      body.appendChild(row);
    });
    fr.appendChild(th('Average', 'l', 'row'));
    RMB_AVG.forEach(function (v, i) { fr.appendChild(cell(v, 100, v.toFixed(1), (i === 3 ? 'ours best' : ''))); });
    foot.appendChild(fr);
    table.appendChild(head); table.appendChild(body); table.appendChild(foot);
  })();

  /* ================================================================ line charts */
  function lineChart(root, cfg) {
    var hidden = {};
    function draw() {
      root.textContent = '';
      var narrow = root.clientWidth < 440;
      var W = narrow ? 360 : 540, H = narrow ? 290 : 330, m = { l: narrow ? 38 : 44, r: narrow ? 64 : 146, t: 14, b: 44 };
      var pw = W - m.l - m.r, ph = H - m.t - m.b;
      var fx = function (v) { return m.l + pw * (v - cfg.x[0]) / (cfg.x[1] - cfg.x[0]); };
      var fy = function (v) { return m.t + ph * (1 - (v - cfg.y[0]) / (cfg.y[1] - cfg.y[0])); };
      var series = cfg.series.filter(function (s) { return !hidden[s.key]; });
      var legend = el('ul', 'legend');
      cfg.series.forEach(function (s) {
        var li = el('li'), b = el('button', 'legend-btn');
        b.type = 'button';
        b.setAttribute('aria-pressed', hidden[s.key] ? 'false' : 'true');
        b.appendChild(el('span', 'swatch ' + s.key));
        b.appendChild(document.createTextNode(s.name));
        b.addEventListener('click', function () {
          if (!hidden[s.key] && series.length === 1) return;          // keep at least one line
          hidden[s.key] = !hidden[s.key];
          draw();
        });
        li.appendChild(b);
        legend.appendChild(li);
      });
      root.appendChild(legend);
      var g = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': cfg.label });
      cfg.yt.forEach(function (v) {
        g.appendChild(svg('line', { 'class': 'grid', x1: m.l, x2: m.l + pw, y1: fy(v), y2: fy(v) }));
        g.appendChild(svg('text', { 'class': 'axis', x: m.l - 10, y: fy(v) + 4.5, 'text-anchor': 'end' }, String(v)));
      });
      cfg.xs.forEach(function (v) {
        g.appendChild(svg('text', { 'class': 'axis', x: fx(v), y: m.t + ph + 20, 'text-anchor': 'middle' }, String(v)));
      });
      g.appendChild(svg('text', { 'class': 'axis', x: m.l + pw / 2, y: H - 4, 'text-anchor': 'middle' }, cfg.xlabel));
      var cross = svg('line', { 'class': 'cross', y1: m.t, y2: m.t + ph, visibility: 'hidden' });
      g.appendChild(cross);
      var ends = [];
      series.forEach(function (s) {
        var d = s.v.map(function (y, i) { return (i ? 'L' : 'M') + fx(cfg.xs[i]).toFixed(1) + ' ' + fy(y).toFixed(1); }).join(' ');
        var p = svg('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
        if (s.dash) p.setAttribute('stroke-dasharray', '5 4');
        g.appendChild(p);
        if (!s.dash) s.v.forEach(function (y, i) {
          g.appendChild(svg('circle', { cx: fx(cfg.xs[i]), cy: fy(y), r: 4.2, fill: s.color, stroke: '#fff', 'stroke-width': 2 }));
        });
        ends.push({ s: s, y: fy(s.v[s.v.length - 1]) });
      });
      ends.sort(function (a, b) { return a.y - b.y; });                // end labels, nudged apart when they would collide
      for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 17) ends[i].y = ends[i - 1].y + 17;
      ends.forEach(function (e) {
        g.appendChild(svg('text', { 'class': 'lab', x: m.l + pw + 10, y: e.y + 4.5 },
          (narrow ? '' : e.s.name + ' ') + cfg.fmt(e.s.v[e.s.v.length - 1])));
      });
      root.appendChild(g);

      var tip = el('div', 'tip');
      tip.hidden = true;
      root.appendChild(tip);
      function at(i) {
        cross.setAttribute('x1', fx(cfg.xs[i])); cross.setAttribute('x2', fx(cfg.xs[i]));
        cross.setAttribute('visibility', 'visible');
        tip.textContent = '';
        tip.appendChild(el('b', null, cfg.xs[i] + ' chunks'));
        series.forEach(function (s) {
          var row = el('span'), name = el('em'), dot = el('i');
          dot.style.background = s.color;
          name.appendChild(dot); name.appendChild(document.createTextNode(s.name));
          row.appendChild(name); row.appendChild(document.createTextNode(cfg.fmt(s.v[i])));
          tip.appendChild(row);
        });
        tip.hidden = false;
        var box = g.getBoundingClientRect(), k = box.width / W, base = root.getBoundingClientRect();
        var left = box.left - base.left + fx(cfg.xs[i]) * k + 14;
        if (left + tip.offsetWidth > root.clientWidth - 4) left -= tip.offsetWidth + 28;
        tip.style.top = (box.top - base.top + m.t * k + 6) + 'px';
        tip.style.left = Math.max(left, 4) + 'px';
      }
      function nearest(clientX) {
        var box = g.getBoundingClientRect(), x = (clientX - box.left) / box.width * W, best = 0;
        cfg.xs.forEach(function (v, i) { if (Math.abs(fx(v) - x) < Math.abs(fx(cfg.xs[best]) - x)) best = i; });
        return best;
      }
      g.addEventListener('pointermove', function (e) { at(nearest(e.clientX)); });
      g.addEventListener('pointerleave', function () { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
    }
    draw();
    return draw;
  }
  var C = { sup: '#1565c0', native: '#c62828', ink: '#161b26', muted: '#5d6676' };
  var redraw = [
    lineChart($('#chart-robust'), {
      label: 'Success on Return to K-th Light at history lengths of 28, 44, 76 and 108 chunks',
      xs: [28, 44, 76, 108], x: [22, 112], y: [0, 100], yt: [0, 25, 50, 75, 100], xlabel: 'history length (chunks)',
      fmt: function (v) { return v + '%'; },
      series: [
        { key: 'oracle', name: 'Oracle', color: C.muted, dash: true, v: [95, 100, 100, 100] },
        { key: 'sup', name: 'ReWAM-Sup', color: C.sup, v: [80, 80, 65, 60] },
        { key: 'native', name: 'ReWAM-Native', color: C.native, v: [45, 30, 40, 40] },
        { key: 'dense', name: 'LingBot-VA', color: C.ink, v: [70, 65, 0, 0] }
      ]
    }),
    lineChart($('#chart-latency'), {
      label: 'Seconds per inference at history lengths of 8, 27, 54 and 145 chunks',
      xs: [8, 27, 54, 145], x: [0, 150], y: [6, 12], yt: [6, 8, 10, 12], xlabel: 'history length (chunks)',
      fmt: function (v) { return v.toFixed(2) + ' s'; },
      series: [
        { key: 'dense', name: 'LingBot-VA', color: C.ink, v: [6.75, 7.49, 8.35, 11.25] },
        { key: 'native', name: 'ReWAM', color: C.native, v: [6.84, 7.02, 7.01, 7.04] }
      ]
    })
  ];
  var wasNarrow = $('#chart-robust').clientWidth < 440;
  window.addEventListener('resize', function () {
    var now = $('#chart-robust').clientWidth < 440;
    if (now !== wasNarrow) { wasNarrow = now; redraw.forEach(function (f) { f(); }); }
  });

  /* ================================================================ ATH: 100 episodes, one square each */
  (function waffle() {
    var E = M.ath, root = $('#wf'), tip = $('#wf-tip'), group = 'evidence';
    var FOUND = ['neither visit found', 'one of two visits found', 'both visits found'];
    function square(e) {
      var b = el('button', 'sq ' + (e[4] ? 'ok' : 'bad') + ' f' + e[2]);
      b.type = 'button';
      var text = 'Scene ' + (e[0] + 1) + ', instruction ' + e[1] + ': ' + FOUND[e[2]] + ', ' + (e[4] ? 'success' : 'failure') + '.';
      b.setAttribute('aria-label', text);
      function show() { tip.textContent = text; }
      b.addEventListener('pointerenter', show);
      b.addEventListener('focus', show);
      b.addEventListener('click', show);
      return b;
    }
    function block(title, list, sub) {
      var g = el('div', 'wf-group'), ok = list.filter(function (e) { return e[4]; }).length;
      var head = el('div', 'wf-head');
      head.appendChild(el('span', 'wf-big', sub === 'success' ? ok + ' of ' + list.length : String(list.length)));
      head.appendChild(el('span', 'wf-title', title));
      head.appendChild(el('span', 'wf-sub', sub === 'success' ? 'episodes succeed' : 'episodes'));
      var grid = el('div', 'wf-grid');
      list.slice().sort(function (a, b) { return b[4] - a[4] || b[2] - a[2]; }).forEach(function (e) { grid.appendChild(square(e)); });
      g.appendChild(head); g.appendChild(grid);
      g.style.flexGrow = list.length;
      root.appendChild(g);
    }
    function render() {
      root.textContent = '';
      if (group === 'evidence') {
        block('Both visits found', E.filter(function (e) { return e[2] === 2; }), 'success');
        block('One found', E.filter(function (e) { return e[2] === 1; }), 'success');
        block('None found', E.filter(function (e) { return e[2] === 0; }), 'success');
      } else {
        block('Succeeded', E.filter(function (e) { return e[4]; }), 'count');
        block('Failed', E.filter(function (e) { return !e[4]; }), 'count');
      }
      tip.textContent = group === 'evidence'
        ? 'When both visits are retrieved, 64 of 68 episodes succeed. When either is missed, 1 of 32 does.'
        : 'Of the 35 failures, 31 are missing at least one of the two visits.';
    }
    segmented($('#wf-group'), 'group', group, function (v) { group = v; render(); });
    $('#wf-explore').addEventListener('click', function () { window.mosaicExplore('audit', 2, 'sup'); });
    render();
  })();

  /* ================================================================ copy BibTeX */
  var copy = $('#copy-bib');
  copy.addEventListener('click', function () {
    var text = $('#bibtex').textContent;
    var done = function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy BibTeX'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    else {
      var r = document.createRange(); r.selectNodeContents($('#bibtex'));
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      try { document.execCommand('copy'); done(); } catch (err) { /* selection stays so the visitor can copy by hand */ }
    }
  });
})();
