/* DENYEH recipes index: filters + "What's in my fridge?" search.
   Vanilla JS, no libraries, no outside requests. The full table of contents
   is static HTML and works without this file. Each filter is a single-choice
   dropdown; they combine with each other and with the fridge search. */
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
  var selects = Array.prototype.slice.call(finder.querySelectorAll('select[data-filter]'));
  var entries = Array.prototype.slice.call(toc.querySelectorAll('.toc-entry'));
  var chapters = Array.prototype.slice.call(toc.querySelectorAll('.chapter'));
  var total = entries.length;
  var data = {};
  var state = { course: '', main: '', cuisine: '', nutrition: '' };
  var courseOf = {};
  entries.forEach(function (li) {
    var ch = li.closest('.chapter');
    if (ch) courseOf[li.getAttribute('data-slug')] = ch.id;
  });

  // Same folding rule as the build script: lower-case, singular.
  function fold(w) {
    w = w.toLowerCase().replace(/[^a-z0-9' -]/g, '').replace(/\s+/g, ' ').trim();
    return w.split(' ').map(function (x) {
      if (x.length > 4 && /oes$/.test(x)) return x.slice(0, -2);
      if (x.length > 4 && /ies$/.test(x)) return x.slice(0, -3) + 'y';
      if (x.length > 3 && /s$/.test(x) && !/(ss|us|is)$/.test(x)) return x.slice(0, -1);
      return x;
    }).join(' ');
  }

  function passes(r, slug) {
    if (state.course && courseOf[slug] !== state.course) return false;
    if (state.main && r.main.indexOf(state.main) < 0) return false;
    if (state.cuisine && r.cuisine.indexOf(state.cuisine) < 0) return false;
    if (state.nutrition && r.nutrition.indexOf(state.nutrition) < 0) return false;
    return true;
  }

  function tokensFrom(text) {
    var seen = {}, out = [];
    text.split(/[,\n;]+/).forEach(function (t) {
      var f = fold(t);
      if (f && !seen[f]) { seen[f] = 1; out.push({ raw: t.trim(), f: f }); }
    });
    return out;
  }

  // Does a typed ingredient match one ingredient of a recipe?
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

  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  function apply() {
    var tokens = fridge ? tokensFrom(fridge.value) : [];
    var visible = 0;

    if (!tokens.length) {
      resultsSec.hidden = true; toc.hidden = false;
      entries.forEach(function (li) {
        var r = data[li.getAttribute('data-slug')];
        var show = !r || passes(r, li.getAttribute('data-slug'));
        li.hidden = !show;
        if (show) visible++;
      });
      chapters.forEach(function (ch) {
        ch.hidden = !ch.querySelector('.toc-entry:not([hidden])');
      });
      countEl.textContent = (visible === total) ? plural(total, 'recipe', 'recipes') : visible + ' of ' + plural(total, 'recipe', 'recipes');
      noMatch.hidden = visible > 0;
    } else {
      var scored = [];
      Object.keys(data).forEach(function (slug) {
        var r = data[slug];
        if (!passes(r, slug)) return;
        var s = scoreRecipe(r, tokens);
        if (s.matched.length) scored.push({ slug: slug, r: r, s: s });
      });
      scored.sort(function (a, b) {
        return (b.s.matched.length - a.s.matched.length) || (a.s.left - b.s.left) || a.r.title.localeCompare(b.r.title);
      });
      toc.hidden = true;
      resultsSec.hidden = false;
      resultsList.innerHTML = '';
      scored.forEach(function (x) {
        var src = toc.querySelector('.toc-entry[data-slug="' + x.slug + '"]');
        if (!src) return;
        var li = src.cloneNode(true);
        li.hidden = false;
        var m = document.createElement('span');
        m.className = 'toc-match';
        m.appendChild(document.createTextNode('Has ' + x.s.matched.join(', ') + ' (' + x.s.matched.length + ' of ' + tokens.length + ')'));
        if (x.s.missing.length) {
          var miss = document.createElement('span');
          miss.className = 'miss';
          miss.textContent = ' · no ' + x.s.missing.join(', ');
          m.appendChild(miss);
        }
        li.querySelector('.toc-text').appendChild(m);
        resultsList.appendChild(li);
        visible++;
      });
      resultsNote.textContent = visible ? 'Most of what you typed first.' : '';
      countEl.textContent = visible + ' ' + (visible === 1 ? 'recipe uses' : 'recipes use') + ' ' + tokens.map(function (t) { return t.raw; }).join(', ');
      noMatch.hidden = visible > 0;
    }
    var active = tokens.length || state.course || state.main || state.cuisine || state.nutrition;
    resetBtn.hidden = !active;
  }

  selects.forEach(function (sel) {
    sel.addEventListener('change', function () {
      state[sel.getAttribute('data-filter')] = sel.value;
      apply();
    });
  });

  // Set one dropdown by key and value. Ignores unknown or disabled options.
  function setFilter(key, val) {
    var sel = finder.querySelector('select[data-filter="' + key + '"]');
    if (!sel) return false;
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].value === val && !sel.options[i].disabled) {
        sel.value = val;
        state[key] = val;
        return true;
      }
    }
    return false;
  }

  // A link to a section (#mains) opens the page on that course.
  function openHash() {
    var id = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    if (!id || !setFilter('course', id)) return;
    apply();
    var target = document.getElementById(id);
    if (target && target.scrollIntoView) target.scrollIntoView();
  }

  var form = document.getElementById('fridgeForm');
  if (form) form.addEventListener('submit', function (e) { e.preventDefault(); if (fridge) fridge.blur(); });
  if (fridge) fridge.addEventListener('input', apply);

  resetBtn.addEventListener('click', function () {
    state = { course: '', main: '', cuisine: '', nutrition: '' };
    selects.forEach(function (sel) { sel.value = ''; });
    if (fridge) fridge.value = '';
    apply();
    if (fridge) fridge.focus();
  });

  fetch('recipes.json?v=12', { credentials: 'same-origin' }).then(function (r) {
    if (!r.ok) throw new Error('load');
    return r.json();
  }).then(function (list) {
    list.forEach(function (r) { data[r.slug] = r; });
    finder.hidden = false;
    // A browser may restore dropdown choices on reload; start from what they show.
    selects.forEach(function (sel) { state[sel.getAttribute('data-filter')] = sel.value; });
    apply();
    // Preview hook: ?q=chicken,peppers&f=main:chicken,course:mains fills the controls.
    var qs = (location.search || '').replace(/^\?/, '').split('&');
    qs.forEach(function (kv) {
      var p = kv.split('=');
      var k = decodeURIComponent(p[0] || ''), v = decodeURIComponent((p[1] || '').replace(/\+/g, ' '));
      if (k === 'q' && fridge) { fridge.value = v; }
      if (k === 'f') {
        v.split(',').forEach(function (pair) {
          var kvp = pair.split(':');
          setFilter(kvp[0], kvp.slice(1).join(':'));
        });
      }
    });
    apply();
    openHash();
  }).catch(function () { /* the static table of contents stays as is */ });
})();
