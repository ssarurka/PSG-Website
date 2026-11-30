/* ==========================================================================
   PSG CALENDAR - catalog.js
   Looks up categories, campuses and link types from config.js.
   ========================================================================== */

import { CATEGORIES, CAMPUSES, LINK_TYPES } from './config.js';

const categories = new Map();

for (const top of CATEGORIES) {
  const children = top.children || [];
  categories.set(top.id, {
    id: top.id,
    name: top.name,
    top,
    parent: null,
    isLeaf: children.length === 0,
    tag: top.name
  });
  for (const child of children) {
    categories.set(child.id, {
      id: child.id,
      name: child.name,
      top,
      parent: top,
      isLeaf: true,
      tag: child.tag === '' ? top.name : `${top.name} · ${child.tag || child.name}`
    });
  }
}

/* { id, name, top, parent, isLeaf, tag } or null */
export function categoryInfo(id) {
  return categories.get(id) || null;
}

/* Categories an event can be filed under (top-level ones without children,
   plus every child). */
export function leafCategories() {
  return [...categories.values()].filter(c => c.isLeaf);
}

/* Does an event in categoryId pass the Body filter? The filter is "all",
   a top-level id (all of that body) or a child id. */
export function matchesBody(categoryId, filter) {
  if (!filter || filter === 'all') return true;
  const info = categoryInfo(categoryId);
  if (!info) return false;
  return info.id === filter || info.top.id === filter;
}

export function campusName(id) {
  if (id === 'all') return 'All campuses';
  const campus = CAMPUSES.find(c => c.id === id);
  return campus ? campus.name : '';
}

export function isCampus(id) {
  return id === 'all' || CAMPUSES.some(c => c.id === id);
}

export function linkType(id) {
  return LINK_TYPES.find(t => t.id === id) || null;
}

/* The text shown for a link: its own label, or the type's name. */
export function linkLabel(link) {
  if (link.label) return link.label;
  const type = linkType(link.type);
  return type ? type.name : 'Link';
}
