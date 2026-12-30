// Draws one full-screen card at a time. Every screen in Ashlary, setup included, is a card.
import { LEVELS } from './penalties.js';

export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid);
  return el;
}

// The Fucked Up Bar: three steps, 1 to 3.
export function levelBar(value, onChange, { large = false } = {}) {
  const blurb = large ? h('div', { class: 'lv-blurb' }) : null;
  const pips = [1, 2, 3].map((n) => h('button', {
    class: 'pip', type: 'button', 'aria-label': `Level ${n}: ${LEVELS[n].name}`,
    onclick: (e) => { e.stopPropagation(); value = n; paint(); onChange(n); },
  }, large ? `${n} ${LEVELS[n].name}` : String(n)));
  const paint = () => {
    pips.forEach((p, i) => p.classList.toggle('on', i + 1 <= value));
    if (blurb) blurb.textContent = LEVELS[value].blurb;
  };
  paint();
  return h('div', { class: `levelbar${large ? ' large' : ''}` }, h('span', { class: 'lv-title' }, 'Fucked Up Bar'), h('div', { class: 'pips' }, pips), blurb);
}

let currentTap = null;
let shownAt = 0;
const INTERACTIVE = 'button, input, a, .levelbar, .sheet';

function tap(e) {
  if (!currentTap || (e && e.target.closest && e.target.closest(INTERACTIVE))) return;
  if (Date.now() - shownAt < 350) return; // swallow accidental double taps
  currentTap();
}
document.addEventListener('keydown', (e) => {
  if (!['Space', 'Enter', 'ArrowRight'].includes(e.code)) return;
  if (e.target.closest && e.target.closest('input, button')) return;
  if (document.querySelector('.sheet')) return;
  e.preventDefault();
  tap();
});

// view: { type, label, html | node, foot, note, buttons: [{label, act, kind}], row, onTap, hint }
// chrome: { badge, onPause, level: {value, onChange} }
// view.bare: no card, content sits straight on the table (welcome and end screens).
export function showCard(view, chrome = {}) {
  const app = document.getElementById('app');
  app.className = `card t-${view.type}${view.onTap ? ' tappable' : ''}${view.bare ? ' bare' : ''}`;
  app.onclick = tap;
  currentTap = view.onTap || null;
  shownAt = Date.now();

  const header = h('header', {},
    h('span', { class: 'wordmark' }, view.bare ? '' : 'Ashlary'),
    h('span', { class: 'right' },
      chrome.badge && h('span', { class: 'badge' }, chrome.badge),
      chrome.onPause && h('button', { class: 'pause', type: 'button', 'aria-label': 'Pause menu', onclick: chrome.onPause }, 'Menu')));

  let content;
  if (view.node) content = [view.node].flat();
  else {
    const plain = String(view.html || '').replace(/<[^>]+>/g, '');
    content = [h('div', { class: `text${plain.length > 150 ? ' long' : ''}`, html: view.html || '' })];
  }
  const foot = view.foot && h('div', { class: 'foot', html: view.foot });
  const note = view.note && h('div', { class: 'note', html: view.note });

  // The poster: a slanted black band holding the card's name in giant letters, the card's colour below.
  // Bare screens (welcome, end) put their logo in the band instead.
  const label = String(view.label || '');
  const title = view.bare ? content.shift()
    : label && h('div', { class: `title${label.length > 12 ? ' long' : label.length > 7 ? ' mid' : ''}` }, h('span', { class: 'sticker' }, label));
  const band = h('div', { class: 'band' }, h('div', { class: 'band-in' }, header, title));

  const main = h('main');
  if (view.bare) main.append(...content);
  else {
    main.append(h('div', { class: 'paper' },
      h('div', { class: 'paper-body' }, content),
      (foot || note) && h('div', { class: 'rules' }, foot, note)));
  }

  const buttons = (view.buttons || []).map((b) => h('button', { class: `btn ${b.kind || ''}`, type: 'button', onclick: b.act }, b.label));
  const footer = h('footer', {},
    view.bare && note,
    buttons.length > 0 && h('div', { class: `btns${view.row ? ' row' : ''}` }, buttons),
    view.hint && h('div', { class: 'hint' }, view.hint),
    chrome.level && levelBar(chrome.level.value, chrome.level.onChange));

  app.replaceChildren(band, main, footer);
  window.scrollTo(0, 0);
  return { buttons };
}

// Cards arriving from a host are someone else's HTML: keep only plain formatting tags.
const SAFE_TAGS = new Set(['B', 'P', 'BR', 'SPAN', 'DIV', 'EM', 'STRONG', 'SMALL']);
export function safeHtml(html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = String(html || '').slice(0, 4000);
  const clean = (node) => {
    for (const el of [...node.children]) {
      if (!SAFE_TAGS.has(el.tagName)) { el.replaceWith(document.createTextNode(el.textContent)); continue; }
      for (const a of [...el.attributes]) if (a.name !== 'class') el.removeAttribute(a.name);
      clean(el);
    }
  };
  clean(tpl.content);
  return tpl.innerHTML;
}

export function toast(message) {
  document.querySelector('.toast')?.remove();
  const el = h('div', { class: 'toast', role: 'status' }, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 2600);
}
