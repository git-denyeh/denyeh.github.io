/* DENYEH recipes index: chips, sort, URL state, and fridge/name search.
   Vanilla JS, no libraries, no outside requests. The full table of contents
   is static HTML and works without this file. */
(function () {
  'use strict';
  var finder = document.getElementById('finder');
  var toc = document.getElementById('toc');
  if (!finder || !toc || !window.fetch) return;

  var fridge = document.getElementById('fridge');
  var countEl = document.getElementById('count');
  var noMatch = document.getElementById('noMatch');
  var resetBtn = document.getElementById('reset');
  var resultsSec = document.getElementById('fridgeResults');
  var resultsList = document.getElementById('fridgeList');
  var resultsNote = document.getElementById('fridgeNote');
  var resultsTitle = document.getElementById('frT');
  var sortSelect = document.getElementById('sortSelect');
  var pillsEl = document.getElementById('activePills');
  var filtersOpen = document.getElementById('filtersOpen');
  var filterPanel = document.getElementById('filterPanel');
  var filterSheet = document.getElementById('filterSheet');
  var sheetBody = document.getElementById('sheetBody');
  var sheetClose = document.getElementById('sheetClose');
  var sheetBackdrop = document.getElementById('sheetBackdrop');
  var courseChips = document.getElementById('courseChips');
  var mainChips = document.getElementById('mainChips');
  var moreChips = document.getElementById('moreChips');
  var entries = Array.prototype.slice.call(toc.querySelectorAll('.toc-entry'));
  var chapters = Array.prototype.slice.call(toc.querySelectorAll('.chapter'));
  var total = entries.length;
  var data = {};
  var applyingUrl = false;
  var searchTimer = null;

  var COURSES = [
    { id: 'breakfast', label: 'Breakfast' },
    { id: 'starters-and-dips', label: 'Starters and Dips' },
    { id: 'mains', label: 'Mains' },
    { id: 'soups-and-stews', label: 'Soups and Stews' },
    { id: 'sauces', label: 'Sauces' },
    { id: 'breads-and-sides', label: 'Breads and Sides' },
    { id: 'basics', label: 'Basics' },
    { id: 'desserts', label: 'Desserts' },
    { id: 'drinks', label: 'Drinks' }
  ];
  var MAINS = [
    { id: 'chicken', label: 'Chicken' },
    { id: 'beef', label: 'Beef' },
    { id: 'pork', label: 'Pork' },
    { id: 'pasta', label: 'Pasta' },
    { id: 'seafood', label: 'Seafood' }
  ];
  var MORE = [
    { id: 'under30', label: 'Under 30 min' },
    { id: 'makeahead', label: 'Make-ahead' },
    { id: 'vegetarian', label: 'Vegetarian' },
    { id: 'glutenfree', label: 'Gluten-free' }
  ];
  var SORTS = { course: 1, quickest: 1, newest: 1, az: 1 };

  var state = emptyState();

  function emptyState() {
    return { q: '', course: [], main: [], under30: false, makeahead: false, vegetarian: false, glutenfree: false, sort: 'course' };
  }

  function fold(w) {
    w = w.toLowerCase().replace(/[^a-z0-9' -]/g, '').replace(/\s+/g, ' ').trim();
    return w.split(' ').map(function (x) {
      if (x.length > 4 && /oes$/.test(x)) return x.slice(0, -2);
      if (x.length > 4 && /ies$/.test(x)) return x.slice(0, -3) + 'y';
      if (x.length > 3 && /s$/.test(x) && !/(ss|us|is)$/.test(x)) return x.slice(0, -1);
      return x;
    }).join(' ');
  }

  function foldTitle(s) {
    return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function tokensFrom(text) {
    var seen = {}, out = [];
    text.split(/[,\n;]+/).forEach(function (t) {
      var f = fold(t);
      if (f && !seen[f]) { seen[f] = 1; out.push({ raw: t.trim(), f: f }); }
    });
    return out;
  }

  function hits(token, ing) {
    var terms = ing[1];
    if (terms.indexOf(token.f) >= 0) return true;
    var words = token.f.split(' ');
    if (words.length < 2) return false;
    var pool = {};
    terms.forEach(function (t) { t.split(' ').forEach(function (w) { pool[w] = 1; }); });
    return words.every(function (w) { return pool[w]; });
  }

  function scoreRecipe(r, tokens) {
    var matched = [], missing = [];
    tokens.forEach(function (t) {
      var ok = r.ingredients.some(function (ing) { return hits(t, ing); });
      (ok ? matched : missing).push(t.raw);
    });
    var core = r.ingredients.filter(function (i) { return i[2]; });
    var covered = core.filter(function (ing) { return tokens.some(function (t) { return hits(t, ing); }); }).length;
    return { matched: matched, missing: missing, left: core.length - covered };
  }

  function nameMatches(r, query, tokens) {
    var title = foldTitle(r.title);
    var q = foldTitle(query);
    if (q && title.indexOf(q) >= 0) return true;
    return tokens.some(function (t) { return title.indexOf(foldTitle(t.raw)) >= 0 || title.indexOf(t.f) >= 0; });
  }

  function clone(s) {
    return {
      q: s.q, course: s.course.slice(), main: s.main.slice(),
      under30: s.under30, makeahead: s.makeahead, vegetarian: s.vegetarian, glutenfree: s.glutenfree,
      sort: s.sort
    };
  }

  function passes(r, skip) {
    skip = skip || {};
    if (!skip.course && state.course.length && state.course.indexOf(r.chapter) < 0) return false;
    if (!skip.main && state.main.length) {
      var hit = state.main.some(function (m) { return (r.main || []).indexOf(m) >= 0; });
      if (!hit) return false;
    }
    if (!skip.under30 && state.under30 && !r.under30) return false;
    if (!skip.makeahead && state.makeahead && !r.makeAhead) return false;
    if (!skip.vegetarian && state.vegetarian && !r.vegetarian) return false;
    if (!skip.glutenfree && state.glutenfree && !r.glutenFree) return false;
    return true;
  }

  function matchesQuery(r, tokens, query) {
    if (!tokens.length && !query) return { ok: true, score: null, name: false };
    var s = tokens.length ? scoreRecipe(r, tokens) : { matched: [], missing: [], left: 0 };
    var name = nameMatches(r, query, tokens);
    if (s.matched.length || name) return { ok: true, score: s, name: name };
    return { ok: false, score: s, name: false };
  }

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function recipeList() {
    return Object.keys(data).map(function (slug) { return data[slug]; });
  }

  function countFor(kind, id) {
    var skip = {};
    skip[kind] = true;
    var n = 0;
    recipeList().forEach(function (r) {
      if (!passes(r, skip)) return;
      if (kind === 'course' && r.chapter !== id) return;
      if (kind === 'main' && (r.main || []).indexOf(id) < 0) return;
      if (kind === 'under30' && !r.under30) return;
      if (kind === 'makeahead' && !r.makeAhead) return;
      if (kind === 'vegetarian' && !r.vegetarian) return;
      if (kind === 'glutenfree' && !r.glutenFree) return;
      n++;
    });
    return n;
  }

  function globalCount(kind, id) {
    var n = 0;
    recipeList().forEach(function (r) {
      if (kind === 'course' && r.chapter === id) n++;
      if (kind === 'main' && (r.main || []).indexOf(id) >= 0) n++;
      if (kind === 'under30' && r.under30) n++;
      if (kind === 'makeahead' && r.makeAhead) n++;
      if (kind === 'vegetarian' && r.vegetarian) n++;
      if (kind === 'glutenfree' && r.glutenFree) n++;
    });
    return n;
  }

  function chipButton(kind, id, label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.setAttribute('data-kind', kind);
    b.setAttribute('data-value', id);
    b.innerHTML = label + ' <span class="n"></span>';
    b.addEventListener('click', function () {
      toggleChip(kind, id);
    });
    return b;
  }

  function toggleChip(kind, id) {
    if (kind === 'course' || kind === 'main') {
      var arr = state[kind];
      var i = arr.indexOf(id);
      if (i >= 0) arr.splice(i, 1); else arr.push(id);
    } else {
      state[kind] = !state[kind];
    }
    writeUrl(true);
    apply();
  }

  function buildChips() {
    courseChips.innerHTML = '';
    mainChips.innerHTML = '';
    moreChips.innerHTML = '';
    COURSES.forEach(function (c) {
      if (globalCount('course', c.id)) courseChips.appendChild(chipButton('course', c.id, c.label));
    });
    MAINS.forEach(function (c) {
      if (globalCount('main', c.id)) mainChips.appendChild(chipButton('main', c.id, c.label));
    });
    MORE.forEach(function (c) {
      if (globalCount(c.id, c.id)) moreChips.appendChild(chipButton(c.id, c.id, c.label));
    });
  }

  function refreshChips() {
    Array.prototype.forEach.call(finder.querySelectorAll('.chip[data-kind]'), function (b) {
      var kind = b.getAttribute('data-kind');
      var id = b.getAttribute('data-value');
      var on = (kind === 'course' || kind === 'main') ? state[kind].indexOf(id) >= 0 : !!state[kind];
      b.setAttribute('aria-pressed', String(on));
      var n = countFor(kind === 'course' || kind === 'main' ? kind : kind, kind === 'course' || kind === 'main' ? id : kind);
      b.querySelector('.n').textContent = '(' + n + ')';
    });
  }

  function sortRecipes(list) {
    var sort = state.sort;
    list.sort(function (a, b) {
      if (sort === 'quickest') return (a.r.totalMin - b.r.totalMin) || a.r.title.localeCompare(b.r.title);
      if (sort === 'newest') return String(b.r.added).localeCompare(String(a.r.added)) || a.r.title.localeCompare(b.r.title);
      if (sort === 'az') return a.r.title.localeCompare(b.r.title);
      return 0;
    });
    return list;
  }

  function entryClone(slug, extra) {
    var src = toc.querySelector('.toc-entry[data-slug="' + slug + '"]');
    if (!src) return null;
    var li = src.cloneNode(true);
    li.hidden = false;
    if (extra) li.querySelector('.toc-text').appendChild(extra);
    return li;
  }

  function renderPills() {
    pillsEl.innerHTML = '';
    var pills = [];
    state.course.forEach(function (id) {
      var c = COURSES.filter(function (x) { return x.id === id; })[0];
      pills.push({ kind: 'course', id: id, label: c ? c.label : id });
    });
    state.main.forEach(function (id) {
      var c = MAINS.filter(function (x) { return x.id === id; })[0];
      pills.push({ kind: 'main', id: id, label: c ? c.label : id });
    });
    MORE.forEach(function (c) {
      if (state[c.id]) pills.push({ kind: c.id, id: c.id, label: c.label });
    });
    if (state.q) pills.push({ kind: 'q', id: 'q', label: 'Search: ' + state.q });
    pills.forEach(function (p) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'pill';
      b.setAttribute('aria-label', 'Remove ' + p.label);
      b.innerHTML = p.label + ' <span aria-hidden="true">×</span>';
      b.addEventListener('click', function () {
        if (p.kind === 'q') { state.q = ''; if (fridge) fridge.value = ''; }
        else if (p.kind === 'course' || p.kind === 'main') {
          state[p.kind] = state[p.kind].filter(function (x) { return x !== p.id; });
        } else state[p.kind] = false;
        writeUrl(true);
        apply();
      });
      pillsEl.appendChild(b);
    });
    pillsEl.hidden = !pills.length;
  }

  function apply() {
    var query = fridge ? fridge.value.trim() : '';
    state.q = query;
    var tokens = query ? tokensFrom(query) : [];
    var visible = 0;
    var searching = !!query;
    var flat = searching || state.sort !== 'course';

    if (!flat) {
      resultsSec.hidden = true;
      toc.hidden = false;
      entries.forEach(function (li) {
        var slug = li.getAttribute('data-slug');
        var r = data[slug];
        var show = !r || passes(r);
        li.hidden = !show;
        if (show) visible++;
      });
      chapters.forEach(function (ch) {
        ch.hidden = !ch.querySelector('.toc-entry:not([hidden])');
      });
    } else {
      var scored = [];
      recipeList().forEach(function (r) {
        if (!passes(r)) return;
        var m = matchesQuery(r, tokens, query);
        if (!m.ok) return;
        scored.push({ slug: r.slug, r: r, s: m.score, name: m.name });
      });
      if (searching) {
        scored.sort(function (a, b) {
          var am = a.s ? a.s.matched.length : 0;
          var bm = b.s ? b.s.matched.length : 0;
          if (bm !== am) return bm - am;
          if (a.s && b.s && a.s.left !== b.s.left) return a.s.left - b.s.left;
          if (state.sort === 'quickest') return (a.r.totalMin - b.r.totalMin) || a.r.title.localeCompare(b.r.title);
          if (state.sort === 'newest') return String(b.r.added).localeCompare(String(a.r.added)) || a.r.title.localeCompare(b.r.title);
          if (state.sort === 'az') return a.r.title.localeCompare(b.r.title);
          return a.r.title.localeCompare(b.r.title);
        });
      } else {
        sortRecipes(scored);
      }
      toc.hidden = true;
      resultsSec.hidden = false;
      resultsList.innerHTML = '';
      scored.forEach(function (x) {
        var extra = null;
        if (searching && x.s && x.s.matched.length) {
          extra = document.createElement('span');
          extra.className = 'toc-match';
          extra.appendChild(document.createTextNode('Has ' + x.s.matched.join(', ') + ' (' + x.s.matched.length + ' of ' + tokens.length + ')'));
          if (x.s.missing.length) {
            var miss = document.createElement('span');
            miss.className = 'miss';
            miss.textContent = ' · no ' + x.s.missing.join(', ');
            extra.appendChild(miss);
          }
        } else if (searching && x.name) {
          extra = document.createElement('span');
          extra.className = 'toc-match';
          extra.textContent = 'Name match';
        }
        var li = entryClone(x.slug, extra);
        if (!li) return;
        resultsList.appendChild(li);
        visible++;
      });
      if (searching) {
        resultsTitle.textContent = 'Best matches';
        resultsNote.textContent = visible ? 'Most of what you typed first.' : '';
      } else {
        resultsTitle.textContent = state.sort === 'quickest' ? 'Quickest first' : state.sort === 'newest' ? 'Newest first' : 'A–Z';
        resultsNote.textContent = '';
      }
    }

    if (searching) {
      countEl.textContent = visible + ' ' + (visible === 1 ? 'recipe matches' : 'recipes match') + ' ' + query;
    } else {
      countEl.textContent = (visible === total) ? plural(total, 'recipe', 'recipes') : visible + ' of ' + plural(total, 'recipe', 'recipes');
    }
    noMatch.hidden = visible > 0;
    var active = searching || state.course.length || state.main.length || state.under30 || state.makeahead || state.vegetarian || state.glutenfree || state.sort !== 'course';
    resetBtn.hidden = !active;
    refreshChips();
    renderPills();
    if (filtersOpen) {
      var n = state.course.length + state.main.length + (state.under30 ? 1 : 0) + (state.makeahead ? 1 : 0) + (state.vegetarian ? 1 : 0) + (state.glutenfree ? 1 : 0);
      filtersOpen.textContent = n ? 'Filters (' + n + ')' : 'Filters';
    }
  }

  function paramsFromState() {
    var p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.course.length) p.set('course', state.course.join(','));
    if (state.main.length) p.set('main', state.main.join(','));
    if (state.under30) p.set('under30', '1');
    if (state.makeahead) p.set('makeahead', '1');
    if (state.vegetarian) p.set('vegetarian', '1');
    if (state.glutenfree) p.set('glutenfree', '1');
    if (state.sort && state.sort !== 'course') p.set('sort', state.sort);
    return p;
  }

  function writeUrl(push) {
    if (applyingUrl) return;
    var p = paramsFromState();
    var qs = p.toString();
    var url = location.pathname + (qs ? '?' + qs : '') + location.hash;
    if (push) history.pushState(null, '', url);
    else history.replaceState(null, '', url);
  }

  function readUrl() {
    applyingUrl = true;
    state = emptyState();
    var p = new URLSearchParams(location.search);
    state.q = p.get('q') || '';
    state.course = (p.get('course') || '').split(',').filter(Boolean);
    state.main = (p.get('main') || '').split(',').filter(Boolean);
    state.under30 = p.get('under30') === '1';
    state.makeahead = p.get('makeahead') === '1';
    state.vegetarian = p.get('vegetarian') === '1';
    state.glutenfree = p.get('glutenfree') === '1';
    var sort = p.get('sort') || 'course';
    state.sort = SORTS[sort] ? sort : 'course';
    // Old preview hook: ?f=main:chicken,course:mains
    var legacy = p.get('f');
    if (legacy) {
      legacy.split(',').forEach(function (pair) {
        var kv = pair.split(':');
        if (kv[0] === 'course' && kv[1]) state.course = [kv[1]];
        if (kv[0] === 'main' && kv[1] && kv[1] !== 'vegetarian') state.main = [kv[1]];
        if (kv[0] === 'main' && kv[1] === 'vegetarian') state.vegetarian = true;
      });
    }
    if (fridge) fridge.value = state.q;
    if (sortSelect) sortSelect.value = state.sort;
    applyingUrl = false;
  }

  function isNarrow() {
    return window.matchMedia('(max-width: 720px)').matches;
  }

  function placeFilters() {
    if (!filterPanel || !sheetBody) return;
    var sortInline = finder.querySelector('.sort-inline') || sheetBody.querySelector('.sort-inline');
    if (isNarrow()) {
      if (sortInline && sortInline.parentNode !== sheetBody) sheetBody.appendChild(sortInline);
      if (filterPanel.parentNode !== sheetBody) sheetBody.appendChild(filterPanel);
    } else {
      closeSheet();
      var bar = finder.querySelector('.filter-bar');
      if (sortInline && bar && sortInline.parentNode !== bar) bar.appendChild(sortInline);
      if (filterPanel.parentNode !== finder) finder.insertBefore(filterPanel, document.querySelector('.status-row'));
    }
  }

  function openSheet() {
    if (!filterSheet) return;
    placeFilters();
    filterSheet.hidden = false;
    sheetBackdrop.hidden = false;
    document.body.classList.add('sheet-open');
    filtersOpen.setAttribute('aria-expanded', 'true');
    sheetClose.focus();
  }

  function closeSheet() {
    if (!filterSheet) return;
    filterSheet.hidden = true;
    sheetBackdrop.hidden = true;
    document.body.classList.remove('sheet-open');
    if (filtersOpen) filtersOpen.setAttribute('aria-expanded', 'false');
  }

  function openHash() {
    var id = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (!id) return;
    var known = COURSES.some(function (c) { return c.id === id; });
    if (!known) return;
    if (state.course.indexOf(id) < 0) state.course = [id];
    apply();
    writeUrl(false);
    var target = document.getElementById(id);
    if (target && target.scrollIntoView) target.scrollIntoView();
  }

  var form = document.getElementById('fridgeForm');
  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); if (fridge) fridge.blur(); });
  if (fridge) fridge.addEventListener('input', function () {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(function () {
      state.q = fridge.value.trim();
      writeUrl(false);
      apply();
    }, 80);
  });

  if (sortSelect) sortSelect.addEventListener('change', function () {
    state.sort = SORTS[sortSelect.value] ? sortSelect.value : 'course';
    writeUrl(true);
    apply();
  });

  resetBtn.addEventListener('click', function () {
    state = emptyState();
    if (fridge) fridge.value = '';
    if (sortSelect) sortSelect.value = 'course';
    writeUrl(true);
    apply();
    if (fridge) fridge.focus();
  });

  if (filtersOpen) filtersOpen.addEventListener('click', openSheet);
  if (sheetClose) sheetClose.addEventListener('click', closeSheet);
  if (sheetBackdrop) sheetBackdrop.addEventListener('click', closeSheet);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && filterSheet && !filterSheet.hidden) closeSheet();
  });
  window.addEventListener('resize', placeFilters);
  window.addEventListener('popstate', function () {
    readUrl();
    apply();
  });

  fetch('recipes.json?v=14', { credentials: 'same-origin' }).then(function (r) {
    if (!r.ok) throw new Error('load');
    return r.json();
  }).then(function (list) {
    list.forEach(function (r) { data[r.slug] = r; });
    finder.hidden = false;
    buildChips();
    readUrl();
    placeFilters();
    apply();
    openHash();
  }).catch(function () { /* the static table of contents stays as is */ });
})();
