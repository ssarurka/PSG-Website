/* ==========================================================================
   nav.js: the site navigation, shared by every page.
   Edit the menu HERE ONLY and every page updates.

   How to use it on a page: replace the <aside class="sidebar"> ... </aside>
   block with this one line:

       <script src="nav.js"></script>

   It must come BEFORE <script src="script.js"></script>, which makes the
   menu open, close and collapse.

   The page you are on is highlighted automatically, so you don't need
   aria-current="page" anywhere.
   ========================================================================== */
(function () {
  var EXT = '<svg class="sb-ext" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 17 17 7M8 7h9v9"/></svg>';
  var CARET = '<svg class="sb-caret" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m6 9 6 6 6-6"/></svg>';

  var html = `
<aside class="sidebar" id="sidebar" aria-label="Site navigation">
  <div class="sb-head">
    <a class="sb-logo" href="index.html" aria-label="Purdue Student Government home">
      <img class="wide" src="https://images.squarespace-cdn.com/content/v1/628e8fb3741fca1eabd8179e/6372275c-51dc-456b-8023-89463fa89a3a/PSG+Logo.png?format=500w" alt="">
      <img class="mark" src="img/circle logo (2).png" alt="" width="44" height="44">
    </a>
    <button class="sb-collapse" id="sbCollapse" type="button" aria-expanded="true" aria-label="Collapse menu"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/></svg></button>
  </div>

  <div class="sb-scroll">
    <nav id="nav" aria-label="Main">
      <ul class="sb-list">

        <li><a class="sb-link" href="index.html" title="Home"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg><span class="sb-label">Home</span></a></li>

        <li class="sb-group">
          <button class="sb-link sb-btn" type="button" title="Our Organization" aria-expanded="false" aria-controls="sub-org"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M3 21h18M5 21V10m4 11V10m6 11V10m4 11V10M2.5 10 12 3.5 21.5 10z"/></svg><span class="sb-label">Our Organization</span>${CARET}</button>
          <div class="sb-sub" id="sub-org"><ul>
            <li><a class="sb-link" href="executive.html"><span class="sb-label">Cabinet</span></a></li>
            <li><a class="sb-link" href="board.html"><span class="sb-label">Board of Directors</span></a></li>
            <li class="sb-group">
              <div class="sb-row">
                <a class="sb-link" href="senate.html"><span class="sb-label">Senate</span></a>
                <button class="sb-chev" type="button" aria-expanded="false" aria-controls="sub-senate" aria-label="Show Senate committees">${CARET}</button>
              </div>
              <div class="sb-sub" id="sub-senate"><ul>
                <li><a class="sb-link" href="adhoc.html"><span class="sb-label">Ad Hoc Committee</span></a></li>
                <li><a class="sb-link" href="standing.html"><span class="sb-label">Standing Committee</span></a></li>
              </ul></div>
            </li>
            <li><a class="sb-link" href="court.html"><span class="sb-label">Supreme Court</span></a></li>
          </ul></div>
        </li>

        <li><a class="sb-link" href="calendar.html" title="Events Calendar"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/><path d="M8 14h2M14 14h2M8 18h2"/></svg><span class="sb-label">Events Calendar</span></a></li>

        <li class="sb-group">
          <div class="sb-row">
            <a class="sb-link" href="resources.html" title="Resources"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7h8"/></svg><span class="sb-label">Resources</span></a>
            <button class="sb-chev" type="button" aria-expanded="false" aria-controls="sub-resources" aria-label="Show resources links">${CARET}</button>
          </div>
          <div class="sb-sub" id="sub-resources"><ul>
            <li class="sb-group">
              <div class="sb-row">
                <a class="sb-link" href="resources.html#psg-resources"><span class="sb-label">PSG Resources</span></a>
                <button class="sb-chev" type="button" aria-expanded="false" aria-controls="sub-psg" aria-label="Show PSG resource links">${CARET}</button>
              </div>
              <div class="sb-sub" id="sub-psg"><ul>
                <li><a class="sb-link" href="bills.html"><span class="sb-label">Bills</span></a></li>
                <li><a class="sb-link" href="budget.html"><span class="sb-label">Budget</span></a></li>
                <li><a class="sb-link" href="governing.html"><span class="sb-label">Governing Documents</span></a></li>
              </ul></div>
            </li>
            <li class="sb-group">
              <div class="sb-row">
                <a class="sb-link" href="resources.html#purdue-resources"><span class="sb-label">Purdue Resources</span></a>
                <button class="sb-chev" type="button" aria-expanded="false" aria-controls="sub-purdue" aria-label="Show Purdue resource links">${CARET}</button>
              </div>
              <div class="sb-sub" id="sub-purdue"><ul>
                <li><a class="sb-link" href="physical_resources.html"><span class="sb-label">Physical Wellbeing</span></a></li>
                <li><a class="sb-link" href="mental_resources.html"><span class="sb-label">Mental Wellbeing</span></a></li>
                <li><a class="sb-link" href="academic_resources.html"><span class="sb-label">Academic Resources</span></a></li>
                <li><a class="sb-link" href="other_resources.html"><span class="sb-label">Other Resources</span></a></li>
              </ul></div>
            </li>
          </ul></div>
        </li>

      </ul>
    </nav>
  </div>

  <div class="sb-foot">
    <a class="sb-link sb-cta" href="https://forms.office.com/Pages/ResponsePage.aspx?id=Ob0wQVN8nEGx5YdY1tY_IUtuJT9eGOtPvUuR2AKqNdZURTdQOU5TT1U5Q0UxVEdRQk5XRko2MVpOQSQlQCN0PWcu" title="Share a concern"><svg class="sb-ico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.2A8 8 0 1 1 21 12z"/></svg><span class="sb-label">Share a concern</span></a>
  </div>
</aside>`;

  /* Put the menu exactly where the <script src="nav.js"> tag is.
     This runs while the page loads, so there is no flash and
     script.js finds the menu when it runs later. */
  document.currentScript.insertAdjacentHTML('beforebegin', html);

  /* Phones: the sidebar is hidden and opens from the "Menu" button bar.
     If a page forgot that bar, add it here so the menu always works.
     Pages that already have <header class="topbar"> are left alone. */
  if (!document.getElementById('burger')) {
    document.currentScript.insertAdjacentHTML('beforebegin',
      '<header class="topbar">' +
        '<a class="topbar-logo" href="index.html" aria-label="Purdue Student Government home"><img src="img/circle logo (2).png" alt="Purdue Student Government" width="44" height="44"></a>' +
        '<button class="menu-btn" id="burger" type="button" aria-expanded="false" aria-controls="sidebar">Menu</button>' +
      '</header>');
  }
  if (!document.getElementById('sbScrim')) {
    document.currentScript.insertAdjacentHTML('beforebegin',
      '<div class="sb-scrim" id="sbScrim" aria-hidden="true"></div>');
  }

  /* Highlight the current page.
     Works for "board.html", "/board" (Vercel clean URLs) and "/" (home). */
  var page = location.pathname.split('/').pop() || 'index.html';
  if (page.indexOf('.') === -1) page += '.html';

  var links = document.querySelectorAll('#nav a.sb-link');
  for (var i = 0; i < links.length; i++) {
    if (links[i].getAttribute('href') === page) {
      links[i].setAttribute('aria-current', 'page');
    }
  }
})();
