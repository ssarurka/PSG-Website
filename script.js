/* ==========================================================================
   PURDUE STUDENT GOVERNMENT - script.js
   1. Mark the page as JavaScript-enabled
   2. Mobile menu button
   3. Dropdown menu (tap to open on mobile)
   4. Fade-in on scroll
   5. Rotating hero word (Voice, Needs, Campus, ...)
   ========================================================================== */

/* 1. Adds class "js" to <html> so the CSS only hides .reveal elements
      when this script is actually running. */
document.documentElement.classList.add('js');

(function () {

  /* ------------------------------------------------------------------
     2. MOBILE MENU BUTTON
     Toggles the "open" class on the nav and updates aria-expanded
     so screen readers know whether the menu is open.
     ------------------------------------------------------------------ */
  var burger = document.getElementById('burger');
  var nav = document.getElementById('nav');

  if (burger) {
    burger.addEventListener('click', function () {
      var isOpen = nav.classList.toggle('open');
      burger.setAttribute('aria-expanded', isOpen);
    });
  }


  /* ------------------------------------------------------------------
     3. DROPDOWN MENU
     On desktop it opens on hover (CSS). This handles tap and click.
     ------------------------------------------------------------------ */
  document.querySelectorAll('.dd > button').forEach(function (button) {
    button.addEventListener('click', function () {
      button.parentElement.classList.toggle('open');
    });
  });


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