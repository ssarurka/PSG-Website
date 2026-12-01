/* ==========================================================================
   PURDUE STUDENT GOVERNMENT - budget.js  (used only by budget.html)

   Loads data/budget.json and draws the page from it. That file is rebuilt
   automatically from the Treasurer's Excel workbook (see
   .github/workflows/update-budget.yml), so this page never needs editing
   when the numbers change.
   ========================================================================== */
(function () {
  var DATA_URL = 'data/budget.json';

  var money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  var money0 = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  var $ = function (id) { return document.getElementById(id); };

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  // "2026-10-08" -> "Oct 8, 2026" (parsed as a local date, so no timezone shift)
  function niceDate(iso) {
    if (!iso) return '';
    var p = iso.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function pct(used, budgeted) {
    return budgeted > 0 ? Math.round((used / budgeted) * 100) : 0;
  }

  // Progress bar. Over budget shows in red; the bar itself never overflows.
  function meter(used, budgeted, large) {
    var p = pct(used, budgeted);
    var m = el('div', 'bud-meter' + (large ? ' bud-meter-lg' : '') + (p > 100 ? ' over' : ''));
    m.setAttribute('role', 'img');
    m.setAttribute('aria-label', p + '% used');
    var fill = el('span');
    fill.style.width = Math.min(p, 100) + '%';
    m.appendChild(fill);
    return m;
  }

  /* ---------------- overview ---------------- */
  function drawOverview(d) {
    $('stTotal').textContent = money0.format(d.total.budgeted);
    $('stUsed').textContent = money.format(d.total.used);
    $('stLeft').textContent = money.format(d.total.remaining);
    var p = pct(d.total.used, d.total.budgeted);
    $('stMeter').replaceWith(Object.assign(meter(d.total.used, d.total.budgeted, true), { id: 'stMeter' }));
    $('stPct').textContent = p + '% of the ' + d.fiscalYear + ' budget has been used or committed.';

    var ul = $('funds');
    d.funds.forEach(function (f) {
      var li = el('li');
      li.appendChild(el('span', null, f.name));
      li.appendChild(el('strong', null, money0.format(f.amount)));
      ul.appendChild(li);
    });
  }

  /* ---------------- branch cards ---------------- */
  function drawSections(d) {
    var wrap = $('sections');
    d.sections.forEach(function (s) {
      var card = el('details', 'bud-card');
      var sum = el('summary');
      var top = el('div', 'bud-card-top');
      top.appendChild(el('h3', null, s.name));
      top.appendChild(el('span', 'bud-pct', pct(s.used, s.budgeted) + '%'));
      sum.appendChild(top);
      sum.appendChild(meter(s.used, s.budgeted));
      var nums = el('p', 'bud-card-nums');
      nums.innerHTML = '<span><b></b> used</span><span><b></b> left of <b></b></span>';
      var b = nums.querySelectorAll('b');
      b[0].textContent = money.format(s.used);
      b[1].textContent = money.format(s.remaining);
      b[2].textContent = money0.format(s.budgeted);
      sum.appendChild(nums);
      card.appendChild(sum);

      var list = el('ul', 'bud-cats');
      var cats = s.subcategories.length ? s.subcategories : [{ name: s.name, used: s.used, budgeted: s.budgeted, remaining: s.remaining }];
      cats.forEach(function (c) {
        var li = el('li');
        var row = el('div', 'bud-cat-row');
        row.appendChild(el('span', null, c.name));
        row.appendChild(el('span', 'bud-cat-amt', money.format(c.used) + ' / ' + money0.format(c.budgeted)));
        li.appendChild(row);
        li.appendChild(meter(c.used, c.budgeted));
        list.appendChild(li);
      });
      card.appendChild(list);
      wrap.appendChild(card);
    });
  }

  /* ---------------- expense table ---------------- */
  var allRows = [];
  var PAGE = 20;          // rows shown before "Show all"
  var showAll = false;

  function collectExpenses(d) {
    d.sections.forEach(function (s) {
      s.subcategories.forEach(function (c) {
        c.expenses.forEach(function (e) {
          allRows.push({ branch: s.name, category: c.name, e: e,
            search: [e.item, e.reason, e.vendor, e.event, c.name, s.name].join(' ').toLowerCase() });
        });
      });
    });
    // newest first; undated items go last
    allRows.sort(function (a, b) { return (b.e.date || '').localeCompare(a.e.date || ''); });

    var sel = $('fBranch');
    d.sections.forEach(function (s) {
      if (s.subcategories.some(function (c) { return c.expenses.length; })) {
        var o = el('option', null, s.name);
        o.value = s.name;
        sel.appendChild(o);
      }
    });
  }

  function drawRows() {
    var q = $('fSearch').value.trim().toLowerCase();
    var branch = $('fBranch').value;
    var body = $('rows');
    body.textContent = '';
    var total = 0, shown = 0;

    allRows.forEach(function (r) {
      if (branch && r.branch !== branch) return;
      if (q && r.search.indexOf(q) === -1) return;
      shown++;
      total += r.e.amount;
      if (!showAll && shown > PAGE) return;
      var tr = el('tr');
      tr.appendChild(el('td', 'nowrap', niceDate(r.e.date) || 'Pending'));
      tr.appendChild(el('td', null, r.e.item));
      var cat = el('td');
      cat.appendChild(el('span', 'bud-tag', r.branch));
      cat.appendChild(document.createTextNode(' ' + r.category));
      tr.appendChild(cat);
      tr.appendChild(el('td', null, r.e.vendor));
      tr.appendChild(el('td', null, r.e.event));
      tr.appendChild(el('td', 'num', money.format(r.e.amount)));
      body.appendChild(tr);
    });

    if (!shown) {
      var tr = el('tr');
      var td = el('td', 'bud-empty', 'No expenses match your search.');
      td.colSpan = 6;
      tr.appendChild(td);
      body.appendChild(tr);
    }
    var more = $('fMore');
    more.hidden = showAll || shown <= PAGE;
    more.textContent = 'Show all ' + shown + ' expenses';
    $('fCount').textContent = shown + ' expense' + (shown === 1 ? '' : 's') + ' totaling ' + money.format(total);
  }

  /* ---------------- small grants ---------------- */
  function drawGrants(d) {
    var ul = $('grantList');
    var grants = [];
    d.sections.forEach(function (s) { (s.grants || []).forEach(function (g) { grants.push(g); }); });
    if (!grants.length) {
      ul.appendChild(el('li', 'bud-empty', 'No grants have been awarded yet this year.'));
      return;
    }
    grants.forEach(function (g) {
      var li = el('li');
      var left = el('div');
      left.appendChild(el('strong', null, g.org));
      if (g.date) left.appendChild(el('span', null, 'Awarded ' + niceDate(g.date)));
      li.appendChild(left);
      li.appendChild(el('b', null, money.format(g.amount)));
      ul.appendChild(li);
    });
  }

  function drawUpdated(d) {
    var t = new Date(d.generatedAt);
    $('budUpdated').textContent = 'Last synced ' + t.toLocaleString('en-US', {
      month: 'long', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  }

  /* ---------------- load ---------------- */
  // The ?v= stops browsers showing an old copy after the data updates.
  fetch(DATA_URL + '?v=' + Date.now(), { cache: 'no-store' })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) {
      drawUpdated(d);
      drawOverview(d);
      drawSections(d);
      collectExpenses(d);
      drawRows();
      drawGrants(d);
      $('fSearch').addEventListener('input', drawRows);
      $('fBranch').addEventListener('change', drawRows);
      $('fMore').addEventListener('click', function () { showAll = true; drawRows(); });
    })
    .catch(function () {
      $('budUpdated').textContent = '';
      $('budError').hidden = false;
      ['overview', 'by-branch', 'expenses', 'grants'].forEach(function (id) { $(id).hidden = true; });
    });
})();