// Tiny DOM helpers. Text always goes in as text nodes, never as HTML.

const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(node, attrs) {
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
}

function append(node, children) {
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  apply(node, attrs);
  append(node, children);
  return node;
}

export function s(tag, attrs, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  apply(node, attrs);
  append(node, children);
  return node;
}

// Replaces a node's children, skipping null, undefined and false like h() does.
// (The built-in replaceChildren() would print them as the words "null" or "undefined".)
export function fill(node, ...children) {
  node.replaceChildren();
  append(node, children);
  return node;
}

// Turns the inert attribute on or off for each node: an inert part of the page cannot be tapped,
// tabbed to or read by a screen reader. Used for the page behind the glossary sheet.
export function setInert(nodes, on) {
  for (const n of nodes) {
    if (on) n.setAttribute('inert', '');
    else n.removeAttribute('inert');
  }
}
