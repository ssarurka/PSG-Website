/* ==========================================================================
   PURDUE STUDENT GOVERNMENT - script.js
   1. Mark the page as JavaScript-enabled
   2. Sidebar: collapse / expand, mobile slide-in, groups
   3. Sidebar: highlight the section being viewed (scroll spy)
   4. Fade-in on scroll
   5. Rotating hero word (Voice, Needs, Campus, ...)
   ========================================================================== */

/* 1. Adds class "js" to <html> so the CSS only hides .reveal elements
      when this script is actually running. */
document.documentElement.classList.add('js');

(function () {

    /* ------------------------------------------------------------------
     2. SIDEBAR
     - Arrow button at the top collapses / expands it (desktop). The
       choice is saved in the browser so it sticks between pages.
     - "Menu" button in the top bar opens it as a slide-in drawer on
       phones and tablets. Escape, the dark backdrop, or tapping a link
       closes it.
     - Group buttons (Our Organization, Senate, Resources, PSG
       Resources) open and close their sub menus. Tapping a group icon
       in the collapsed rail expands the sidebar first.
     - The groups that contain the current page start open.
     ------------------------------------------------------------------ */
  var root = document.documentElement;
  var sidebar = document.getElementById('sidebar');
  var burger = document.getElementById('burger');
  var scrim = document.getElementById('sbScrim');
  var collapseBtn = document.getElementById('sbCollapse');
  var desktop = window.matchMedia('(min-width: 981px)');
  var STORE_KEY = 'psg-sidebar-collapsed';

  if (sidebar) {

    function setCollapsed(collapsed, save) {
      root.classList.toggle('sb-collapsed', collapsed);
      if (collapseBtn) {
        collapseBtn.setAttribute('aria-expanded', String(!collapsed));
        collapseBtn.setAttribute('aria-label', collapsed ? 'Expand menu' : 'Collapse menu');
      }
      if (save) {
        try { localStorage.setItem(STORE_KEY, collapsed ? '1' : '0'); } catch (e) {}
      }
    }

    function setOpen(group, open) {
      group.classList.toggle('open', open);
      var btn = group.querySelector(':scope > .sb-btn, :scope > .sb-row > .sb-chev');
      if (btn) btn.setAttribute('aria-expanded', String(open));
    }

    function setDrawer(open) {
      root.classList.toggle('sb-open', open);
      if (burger) burger.setAttribute('aria-expanded', String(open));
    }

    function openAncestors(el) {
      var group = el.closest('.sb-group');
      while (group) {
        setOpen(group, true);
        group = group.parentElement.closest('.sb-group');
      }
    }

    // Collapse / expand button
    setCollapsed(root.classList.contains('sb-collapsed'), false);
    if (collapseBtn) {
      collapseBtn.addEventListener('click', function () {
        setCollapsed(!root.classList.contains('sb-collapsed'), true);
      });
    }

    // Group open / close
    sidebar.querySelectorAll('.sb-btn, .sb-chev').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var group = btn.closest('.sb-group');
        if (desktop.matches && root.classList.contains('sb-collapsed')) {
          setCollapsed(false, true);
          setOpen(group, true);
          return;
        }
        setOpen(group, !group.classList.contains('open'));
      });
    });

    // Mobile drawer
    if (burger) {
      burger.addEventListener('click', function () {
        setDrawer(!root.classList.contains('sb-open'));
      });
    }
    if (scrim) scrim.addEventListener('click', function () { setDrawer(false); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && root.classList.contains('sb-open')) {
        setDrawer(false);
        if (burger) burger.focus();
      }
    });
    sidebar.querySelectorAll('a[href]').forEach(function (a) {
      a.addEventListener('click', function () { setDrawer(false); });
    });
    window.addEventListener('resize', function () {
      if (desktop.matches) setDrawer(false);
    });

    // Open the groups that contain the page the visitor is on
    var currentLink = sidebar.querySelector('[aria-current="page"]');
    if (currentLink) openAncestors(currentLink);


    /* ------------------------------------------------------------------
       3. SCROLL SPY
       Links that scroll to a section on the SAME page (for example
       resources.html#psg-resources) light up while that section is on
       screen, and their group opens automatically.
       ------------------------------------------------------------------ */
    var thisPage = location.pathname.split('/').pop() || 'index.html';
    var spy = [];

    sidebar.querySelectorAll('a[href*="#"]').forEach(function (link) {
      var href = link.getAttribute('href');
      var hashAt = href.indexOf('#');
      var file = href.slice(0, hashAt);
      if (file !== '' && file !== thisPage) return;
      var target = document.getElementById(href.slice(hashAt + 1));
      if (target) spy.push({ link: link, target: target });
    });

    if (spy.length) {
      var ticking = false;

      function updateSpy() {
        ticking = false;
        var line = window.innerHeight * 0.35;
        var best = null;
        spy.forEach(function (s) {
          if (s.target.getBoundingClientRect().top <= line) best = s;
        });
        spy.forEach(function (s) {
          s.link.classList.toggle('active', s === best);
        });
        if (best) openAncestors(best.link);
      }

      // keep the list in page order
      spy.sort(function (a, b) {
        return a.target.getBoundingClientRect().top - b.target.getBoundingClientRect().top;
      });

      window.addEventListener('scroll', function () {
        if (!ticking) { ticking = true; requestAnimationFrame(updateSpy); }
      }, { passive: true });
      window.addEventListener('load', updateSpy);
      updateSpy();
    }
  }


  /* ------------------------------------------------------------------
     4. FADE-IN ON SCROLL
     Adds the class "in" to each .reveal element once it is about 12%
     visible. If the browser is too old for IntersectionObserver, every
     element is simply shown right away.
     ------------------------------------------------------------------ */
  var revealItems = document.querySelectorAll('.reveal');

  if ('IntersectionObserver' in window) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          observer.unobserve(entry.target);  // only animate once
        }
      });
    }, { threshold: 0.12 });

    revealItems.forEach(function (item) {
      observer.observe(item);
    });
  } else {
    revealItems.forEach(function (item) {
      item.classList.add('in');
    });
  }


  /* ------------------------------------------------------------------
     5. ROTATING HERO WORD
     Swaps the text inside <span id="swap"> every 2.4 seconds:
     fade out (adds "out"), change the word after 350ms, fade back in.
     Only the word changes. "Your" and the period are outside the span.
     Skipped for visitors who prefer reduced motion.
     To change the words, edit the "words" list below.
     ------------------------------------------------------------------ */
  var swap = document.getElementById('swap');
  var prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (swap && !prefersReducedMotion) {
    var words = ['Voice', 'Needs', 'Campus', 'Experience', 'Future'];
    var index = 0;

    setInterval(function () {
      swap.classList.add('out');

      setTimeout(function () {
        index = (index + 1) % words.length;
        swap.textContent = words[index];
        swap.classList.remove('out');
      }, 350);
    }, 2400);
  }

})();