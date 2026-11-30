/* ==========================================================================
   PSG CALENDAR - dom.js
   Small helpers for building page elements.

   h('button', { class: 'x', onclick: fn, 'aria-label': 'Close' }, 'Text')
   - text children are always inserted as plain text, never as HTML, so
     event titles can't inject code into the page.
   ========================================================================== */

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) {
        if (v !== undefined && v !== null) el.style.setProperty(prop, String(v));
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'dataset') {
      Object.assign(el.dataset, value);
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, String(value));
    }
  }
  appendAll(el, children);
  return el;
}

export function appendAll(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false || child === '') continue;
    el.append(child instanceof Node ? child : String(child));
  }
  return el;
}

/* Simple line icons, drawn like the sidebar's icons. */
const ICONS = {
  left: 'm15 18-6-6 6-6',
  right: 'm9 18 6-6-6-6',
  down: 'm6 9 6 6 6-6',
  close: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14'
};

export function icon(name, cls = 'cal-ico') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', cls);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/* Very long unbroken text (like "aaaaaaaaaaaaaaaaaaaaaaaaaaaa") would push the
   layout sideways. This hides soft hyphens inside long words, so the browser
   can wrap them and shows a "-" where it does. Web and email addresses are
   left alone, since a hidden hyphen there would end up in anything copied;
   CSS (overflow-wrap) still lets them wrap. */
const SOFT_HYPHEN = '\u00AD';

export function breakable(text, longest = 18, every = 8) {
  return String(text).replace(/\S+/g, word => {
    const chars = [...word];
    if (chars.length <= longest || /:\/\/|^www\.|@/i.test(word)) return word;
    let out = '';
    chars.forEach((ch, i) => {
      out += ch;
      if ((i + 1) % every === 0 && i < chars.length - 1) out += SOFT_HYPHEN;
    });
    return out;
  });
}

/* Joins nodes with a separator: [a, b, c] -> a · b · c */
export function joinNodes(nodes, separator) {
  const out = [];
  nodes.forEach((node, i) => {
    if (i) out.push(separator);
    out.push(node);
  });
  return out;
}
