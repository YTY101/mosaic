(function () {
  'use strict';
  var M = window.MOSAIC;
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  };

  /* ------------------------------------------------------------ hero demo */
  (function demo() {
    var D = M.demo, N = D.chunks, cols = ['red', 'green', 'blue'];
    var strip = $('#demo-strip'), labels = $('#demo-seglabels'), status = $('#demo-status'), chip = $('#demo-chip');
    var history = $('#demo-history'), read = $('#demo-read'), choices = $('.choices');
    var rollouts = {}, tiles = [], mode = 'history', raf = 0;
    cols.forEach(function (c) { rollouts[c] = $('#demo-' + c); });

    for (var i = 0; i < N; i++) {
      var t = el('span', 'tile');
      cols.forEach(function (c) {
        var s = D.rollouts[c].span;
        if (i >= s[0] && i < s[1]) t.classList.add('d-' + c);
      });
      strip.appendChild(t);
      tiles.push(t);
    }
    cols.forEach(function (c) {
      var s = D.rollouts[c].span, lab = el('span', null, c + ' block moves');
      lab.style.left = ((s[0] + s[1]) / 2 / N * 100) + '%';
      labels.appendChild(lab);
    });

    var thumbs = Array.prototype.slice.call(document.querySelectorAll('.thumbs figure'));
    function setThumb(fig, ch) {
      var sp = D.sprite, d = fig.firstElementChild;
      d.style.backgroundSize = (sp.cols * 100) + '% ' + (sp.rows * 100) + '%';
      d.style.backgroundPosition = ((ch % sp.cols) / (sp.cols - 1) * 100) + '% ' + (Math.floor(ch / sp.cols) / (sp.rows - 1) * 100) + '%';
      fig.lastElementChild.textContent = 'chunk ' + (ch + 1) + ' of ' + N;
    }
    function store(upTo) { tiles.forEach(function (t, i) { t.classList.toggle('stored', i < upTo); }); }
    function hits(sel) { tiles.forEach(function (t, i) { t.classList.toggle('hit', sel.indexOf(i) >= 0); }); }
    function show(video) {
      history.hidden = video !== history;
      cols.forEach(function (c) { rollouts[c].hidden = rollouts[c] !== video; });
    }
    function pressed(col) {
      Array.prototype.forEach.call(choices.children, function (b) {
        b.setAttribute('aria-pressed', b.dataset.col === col ? 'true' : 'false');
      });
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
        var call = Math.min(Math.floor(v.currentTime / r.seconds * r.calls.length), r.calls.length - 1);
        var sel = r.calls[Math.max(call, 0)];
        hits(sel);
        sel.forEach(function (ch, i) { setThumb(thumbs[i], ch); });
      }
      raf = requestAnimationFrame(tick);
    }
    function playHistory() {
      mode = 'history';
      pressed(null);
      hits([]);
      store(0);
      strip.className = 'strip';
      read.hidden = true;
      choices.classList.remove('ready');
      chip.textContent = 'History';
      chip.classList.remove('go');
      status.textContent = 'The robot is watching three blocks being moved. It has no task yet.';
      cols.forEach(function (c) { rollouts[c].pause(); });
      show(history);
      history.currentTime = 0;
      var p = history.play();
      if (p && p.catch) p.catch(function () {});
      tick();
    }
    function choose(col) {
      var r = D.rollouts[col], v = rollouts[col];
      mode = col;
      history.pause();
      cols.forEach(function (c) { if (c !== col) rollouts[c].pause(); });
      store(N);
      strip.className = 'strip picked p-' + col;
      pressed(col);
      choices.classList.remove('ready');
      read.hidden = false;
      chip.textContent = 'Execution';
      chip.classList.add('go');
      status.textContent = 'Executing. At each step, only three of the ' + N + ' stored chunks are read in detail.';
      show(v);
      v.currentTime = 0;
      var p = v.play();
      if (p && p.catch) p.catch(function () {});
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

    if (reduced) {
      awaitChoice();           // no autoplay: show the stored history and let the visitor choose
    } else {
      var io = new IntersectionObserver(function (es) {
        if (es[0].isIntersecting) { io.disconnect(); playHistory(); }
      }, { threshold: 0.35 });
      io.observe($('.demo-grid'));
    }
  })();

  /* ------------------------------------------------------------ task cards */
  (function tasks() {
    var INFO = [
      ['srb', 'SRB', 'Store and Retrieve Blocks', 'object–location association'],
      ['srb6', 'SRB6', 'Store and Retrieve Blocks (6)', 'object–location association, six candidates'],
      ['rbt', 'RBT', 'Replay Block Trajectory', 'a demonstrated trajectory'],
      ['kth6', 'KTH', 'Return to K-th Light', 'temporal order and location'],
      ['audit', 'ATH', 'Audit Tote History', 'a conjunction of past events'],
      ['crr', 'CRR', 'Calibrate Relay Routes', 'relational composition'],
      ['parcels', 'SRP', 'Scan and Retrieve Parcels', 'transient identity tracking']
    ];
    var root = $('#tasks');
    INFO.forEach(function (t) {
      var meta = M.tasks[t[0]];
      var fig = el('figure', 'task'), clip = el('div', 'clip'), v = el('video'), chip = el('span', 'chip', 'History');
      v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'none';
      v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('data-autoplay', '');
      v.poster = 'static/media/task_' + t[0] + '.jpg';
      v.src = 'static/media/task_' + t[0] + '.mp4';
      v.setAttribute('aria-label', t[2] + ': history, then execution');
      v.addEventListener('timeupdate', function () {
        var go = v.currentTime >= meta['switch'];
        chip.textContent = go ? 'Execution' : 'History';
        chip.classList.toggle('go', go);
      });
      clip.appendChild(v); clip.appendChild(chip);
      var h = el('h3'), ab = el('abbr', null, t[1]);
      h.appendChild(ab); h.appendChild(el('span', null, t[2]));
      fig.appendChild(clip); fig.appendChild(h);
      fig.appendChild(el('p', 'demand', 'Recall: ' + t[3]));
      fig.appendChild(el('p', 'ask', '“' + meta.prompt + '”'));
      root.appendChild(fig);
    });
    var box = el('div', 'provides');
    box.appendChild(el('h3', null, 'What every task provides'));
    var ul = el('ul');
    ['Several instructions for each history', 'One execution-start state shared by all of them', 'Keyframe annotations of the evidence each instruction needs']
      .forEach(function (s) { ul.appendChild(el('li', null, s)); });
    box.appendChild(ul);
    root.appendChild(box);
  })();

  /* ------------------------------------------------------------ play looping clips only while visible */
  (function autoplay() {
    var vids = document.querySelectorAll('video[data-autoplay]');
    if (reduced) { Array.prototype.forEach.call(vids, function (v) { v.controls = true; }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { var p = e.target.play(); if (p && p.catch) p.catch(function () {}); }
        else e.target.pause();
      });
    }, { threshold: 0.25 });
    Array.prototype.forEach.call(vids, function (v) { io.observe(v); });
  })();

  /* ------------------------------------------------------------ line charts */
  var NS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text != null) e.textContent = text;
    return e;
  }
  function lineChart(root, cfg) {
    root.textContent = '';
    var narrow = root.clientWidth < 440;
    var W = narrow ? 360 : 540, H = narrow ? 290 : 330, m = { l: narrow ? 38 : 44, r: narrow ? 64 : 146, t: 14, b: 44 };
    var pw = W - m.l - m.r, ph = H - m.t - m.b;
    var fx = function (v) { return m.l + pw * (v - cfg.x[0]) / (cfg.x[1] - cfg.x[0]); };
    var fy = function (v) { return m.t + ph * (1 - (v - cfg.y[0]) / (cfg.y[1] - cfg.y[0])); };
    var legend = el('ul', 'legend');
    cfg.series.forEach(function (s) {
      var li = el('li'), sw = el('span', 'swatch ' + s.key);
      li.appendChild(sw); li.appendChild(document.createTextNode(s.name));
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
    cfg.series.forEach(function (s) {
      var d = s.v.map(function (y, i) { return (i ? 'L' : 'M') + fx(cfg.xs[i]).toFixed(1) + ' ' + fy(y).toFixed(1); }).join(' ');
      var p = svg('path', { d: d, fill: 'none', stroke: s.color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
      if (s.dash) p.setAttribute('stroke-dasharray', '5 4');
      g.appendChild(p);
      if (!s.dash) s.v.forEach(function (y, i) {
        g.appendChild(svg('circle', { cx: fx(cfg.xs[i]), cy: fy(y), r: 4.2, fill: s.color, stroke: '#fff', 'stroke-width': 2 }));
      });
      ends.push({ s: s, y: fy(s.v[s.v.length - 1]) });
    });
    // direct labels at the line ends, nudged apart when they would collide
    ends.sort(function (a, b) { return a.y - b.y; });
    for (var i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 17) ends[i].y = ends[i - 1].y + 17;
    ends.forEach(function (e) {
      var last = e.s.v[e.s.v.length - 1];
      g.appendChild(svg('text', { 'class': 'lab', x: m.l + pw + 10, y: e.y + 4.5 }, (narrow ? '' : e.s.name + ' ') + cfg.fmt(last)));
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
      cfg.series.forEach(function (s) {
        var row = el('span'), name = el('em'), dot = el('i');
        name.style.fontStyle = 'normal';
        dot.style.background = s.color;
        name.appendChild(dot); name.appendChild(document.createTextNode(s.name));
        row.appendChild(name); row.appendChild(document.createTextNode(cfg.fmt(s.v[i])));
        tip.appendChild(row);
      });
      tip.hidden = false;
      var box = g.getBoundingClientRect(), k = box.width / W, x = fx(cfg.xs[i]) * k;
      var left = box.left - root.getBoundingClientRect().left + x + 14;
      if (left + tip.offsetWidth > root.clientWidth - 4) left -= tip.offsetWidth + 28;
      tip.style.top = (box.top - root.getBoundingClientRect().top + m.t * k + 6) + 'px';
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

  var C = { sup: '#1565c0', native: '#c62828', ink: '#161b26', muted: '#5d6676' };
  function charts() {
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
  });
  lineChart($('#chart-latency'), {
    label: 'Seconds per inference at history lengths of 8, 27, 54 and 145 chunks',
    xs: [8, 27, 54, 145], x: [0, 150], y: [6, 12], yt: [6, 8, 10, 12], xlabel: 'history length (chunks)',
    fmt: function (v) { return v.toFixed(2) + ' s'; },
    series: [
      { key: 'dense', name: 'LingBot-VA', color: C.ink, v: [6.75, 7.49, 8.35, 11.25] },
      { key: 'native', name: 'ReWAM', color: C.native, v: [6.84, 7.02, 7.01, 7.04] }
    ]
  });
  }
  charts();
  var wasNarrow = $('#chart-robust').clientWidth < 440;
  window.addEventListener('resize', function () {
    var now = $('#chart-robust').clientWidth < 440;
    if (now !== wasNarrow) { wasNarrow = now; charts(); }
  });

  /* ------------------------------------------------------------ copy BibTeX */
  var copy = $('#copy-bib');
  copy.addEventListener('click', function () {
    var text = $('#bibtex').textContent;
    var done = function () { copy.textContent = 'Copied'; setTimeout(function () { copy.textContent = 'Copy BibTeX'; }, 1800); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () {});
    else {
      var r = document.createRange(); r.selectNodeContents($('#bibtex'));
      var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      try { document.execCommand('copy'); done(); } catch (err) { /* selection stays so the user can copy by hand */ }
    }
  });
})();
