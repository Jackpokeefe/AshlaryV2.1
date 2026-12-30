// Ashlary: the screens (all of them cards) and the flow between them.
import { loadData, Session, penaltyVars, shuffle, esc } from './deck.js';
import { GAMES } from './games.js';
import { hostGame, joinGame } from './net.js';
import { h, showCard, levelBar, safeHtml, toast } from './ui.js';

const load = (key, fallback) => { try { return JSON.parse(localStorage.getItem(`ashlary.${key}`)) ?? fallback; } catch { return fallback; } };
const save = (key, value) => { try { localStorage.setItem(`ashlary.${key}`, JSON.stringify(value)); } catch { /* private window: nothing is remembered */ } };

const S = {
  players: load('players', []).filter((p) => p && typeof p.name === 'string').map((p) => ({ name: p.name.slice(0, 16), guy: !!p.guy, sober: !!p.sober, picks: 0 })),
  level: [1, 2, 3].includes(load('level', 2)) ? load('level', 2) : 2,
  mode: null, length: 'medium',
  data: null, session: null, bags: {}, timers: [],
  net: null, code: '', netState: 'idle', refresh: null, follower: null,
};

const savePlayers = () => save('players', S.players.map(({ name, guy, sober }) => ({ name, guy, sober })));
function setLevel(n) { S.level = n; if (S.session) S.session.level = n; save('level', n); }
function clearTimers() { S.timers.forEach((stop) => stop()); S.timers = []; }

function addPlayer(name, guy, sober) {
  name = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 16);
  if (!name || S.players.length >= 16) return null;
  const taken = (n) => S.players.some((p) => p.name.toLowerCase() === n.toLowerCase());
  let unique = name;
  for (let i = 2; taken(unique); i++) unique = `${name} ${i}`;
  // Someone joining mid-game starts level with the least-picked player, so they aren't picked ten times in a row.
  const picks = S.players.length ? Math.min(...S.players.map((p) => p.picks)) : 0;
  const player = { name: unique, guy: !!guy, sober: !!sober, picks };
  S.players.push(player);
  savePlayers();
  return player;
}

// ---- Showing cards, and sending them to joined phones ----
function present(view, chrome = {}) {
  S.net?.broadcast({ type: view.type, label: view.label || '', html: view.node ? view.pub || '' : view.html || '', foot: view.foot || '', note: view.note || '' });
  return showCard(view, chrome);
}
const playChrome = () => ({ badge: S.code && `Code ${S.code}`, onPause: openPause, level: { value: S.level, onChange: setLevel } });
function tellFollowersToWait() {
  const names = S.players.map((p) => `<b>${esc(p.name)}</b>`).join(' ');
  S.net?.broadcast({ type: 'wait', label: 'Ashlary', html: `<p>You're in. Waiting for the host to start.</p><p>${names}</p>`, foot: '', note: '' });
}

// ---- Game codes (host side) ----
function startHosting() {
  if (S.net) return;
  S.net = hostGame({
    onStatus: ({ state, code }) => { S.netState = state; if (code) S.code = code; S.refresh?.(); },
    onJoin: (m) => {
      const player = addPlayer(m.name, m.guy, m.sober);
      if (!player) return;
      toast(`${player.name} joined`);
      S.refresh?.();
      if (!S.session) tellFollowersToWait();
    },
  });
}

// ---- Player rows, shared by the setup card and the pause menu ----
function playerRow(p, redraw) {
  const pill = (text, on, flip) => h('button', { class: `pill${on ? ' on' : ''}`, type: 'button', onclick: () => { flip(); savePlayers(); redraw(); } }, text);
  return h('div', { class: 'prow' },
    h('span', { class: 'pname' }, p.name),
    pill(p.guy ? 'Guy' : 'Girl', true, () => { p.guy = !p.guy; }),
    pill(p.sober ? 'Not drinking' : 'Drinking', !p.sober, () => { p.sober = !p.sober; }),
    h('button', { class: 'x', type: 'button', 'aria-label': `Remove ${p.name}`, onclick: () => {
      if (S.session && S.players.length <= 2) return toast('You need at least 2 players');
      S.players.splice(S.players.indexOf(p), 1); savePlayers(); redraw();
    } }, '\u00d7'));
}
function addRow(redraw) {
  const input = h('input', { class: 'field', placeholder: 'Name', maxlength: '16', autocomplete: 'off', 'aria-label': 'Player name' });
  const add = (guy) => {
    if (!input.value.trim()) return input.focus();
    addPlayer(input.value, guy, false);
    input.value = ''; input.focus(); redraw();
  };
  return h('div', { class: 'addrow' }, input,
    h('button', { class: 'btn small', type: 'button', onclick: () => add(true) }, '+ Guy'),
    h('button', { class: 'btn small', type: 'button', onclick: () => add(false) }, '+ Girl'));
}

// The name, one letter at a time so each can pop in and sit at its own angle.
const logo = (text, small = false) => h('h1', { class: `logo${small ? ' small' : ''}`, 'aria-label': text },
  [...text].map((ch, i) => (ch === ' ' ? ' ' : h('span', { style: `--i:${i}`, 'aria-hidden': 'true' }, ch))));

// ---- Setup cards ----
function welcome() {
  S.refresh = null; S.session = null; clearTimers();
  showCard({
    type: 'welcome', bare: true,
    node: [logo('Ashlary'), h('p', { class: 'tag' }, 'The drinking game that knows your friends by name.')],
    buttons: [{ label: "We're all old enough to drink", act: playersCard }, { label: 'Join with a code', kind: 'ghost', act: joinCard }],
    note: 'Know your limits. Anyone can skip anything. Nobody drives.',
  });
}

function playersCard() {
  S.session = null; clearTimers(); startHosting();
  const list = h('div', { class: 'plist' });
  const codeBox = h('div', { class: 'codebox' });
  let nextBtn = null;
  const redraw = () => {
    list.replaceChildren(...S.players.map((p) => playerRow(p, redraw)));
    nextBtn.disabled = S.players.length < 2;
    nextBtn.textContent = S.players.length < 2 ? 'Add at least 2 players' : `Next: ${S.players.length} playing`;
    if (S.netState === 'open') codeBox.replaceChildren(h('span', {}, 'Friends can join on their own phone with code'), h('strong', {}, S.code));
    else if (S.netState === 'opening' || S.netState === 'idle') codeBox.replaceChildren(h('span', {}, 'Getting a game code\u2026'));
    else codeBox.replaceChildren(h('span', {}, "Game codes aren't available right now. Add everyone here instead."));
    tellFollowersToWait();
  };
  const { buttons } = showCard({ type: 'players', flat: true, label: "Who's playing?", node: [addRow(() => redraw()), list, codeBox], buttons: [{ label: 'Next', act: modeCard }] });
  nextBtn = buttons[0];
  S.refresh = redraw;
  redraw();
}

const choice = (title, sub, act) => h('button', { class: 'choice', type: 'button', onclick: act }, h('strong', {}, title), h('span', {}, sub));

function modeCard() {
  S.refresh = null;
  showCard({
    type: 'mode', label: 'Where are you?',
    node: [
      choice('Fucked Up at Home', 'Fast. A game every fifth card. Cups and a coin.', () => { S.mode = 'home'; lengthCard(); }),
      choice('Hammered at the Bar', 'All night. Dares that use the room.', () => { S.mode = 'bar'; lengthCard(); }),
    ],
    buttons: [{ label: 'Back', kind: 'ghost', act: playersCard }],
  });
}

function lengthCard() {
  const go = (length) => { S.length = length; start(); };
  showCard({
    type: 'length', label: 'How bad, and how long?',
    node: [
      levelBar(S.level, setLevel, { large: true }),
      choice('Short', '20 cards', () => go('short')),
      choice('Medium', '40 cards', () => go('medium')),
      choice('Endless', 'Until somebody taps out', () => go('endless')),
    ],
    buttons: [{ label: 'Back', kind: 'ghost', act: modeCard }],
  });
}

// ---- Playing ----
function start() {
  if (!S.data.cards.length) return toast('The decks failed to load. Refresh the page.');
  S.refresh = null; S.bags = {};
  S.session = new Session(S.data, { players: S.players, mode: S.mode, level: S.level, length: S.length });
  advance();
}

function advance() {
  clearTimers();
  if (!S.session) return;
  const next = S.session.next();
  if (next.kind === 'end') return endCard();
  if (next.kind === 'game') return runGame(next.id);
  present({ ...next.view, onTap: advance, hint: 'Tap for the next card' }, playChrome());
}

function runGame(id) {
  const game = GAMES[id];
  const session = S.session;
  if (game.needs.some((key) => !S.data.games[key]?.length)) return advance();
  const api = {
    data: S.data.games, session,
    show: (view) => present({ type: 'game', label: game.name, ...view }, playChrome()),
    end: (html) => api.show({ html, note: session.soberNote(), onTap: advance, hint: 'Tap for the next card' }),
    done: advance,
    pen: (weight = 2) => penaltyVars(session.pen(weight)),
    teams: () => session.teams(),
    pick: (n) => session.pick(n),
    draw(key) {
      if (!S.bags[key]?.length) S.bags[key] = shuffle(S.data.games[key].slice());
      return S.bags[key].pop();
    },
    timer(seconds, onTick, onEnd) {
      let left = seconds;
      onTick(left);
      const id = setInterval(() => { left--; if (left <= 0) { clearInterval(id); onEnd(); } else onTick(left); }, 1000);
      S.timers.push(() => clearInterval(id));
    },
    later(ms, fn) { const id = setTimeout(fn, ms); S.timers.push(() => clearTimeout(id)); },
  };
  game.run(api);
}

function endCard() {
  clearTimers();
  present({
    type: 'end', bare: true,
    node: [logo("That's the game", true), h('p', { class: 'tag' }, 'Drink some water, you animals.')],
    pub: "<p>That's the game. Drink some water, you animals.</p>",
    buttons: [{ label: 'Go again', act: start }, { label: 'Change the setup', kind: 'ghost', act: playersCard }],
  });
}

function openPause(e) {
  e?.stopPropagation();
  const list = h('div', { class: 'plist' });
  const redraw = () => list.replaceChildren(...S.players.map((p) => playerRow(p, redraw)));
  const close = () => { S.refresh = null; sheet.remove(); };
  const sheet = h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Pause menu' },
    h('div', { class: 'sheet-in' },
      h('h2', {}, 'Paused'),
      S.code && S.netState === 'open' && h('div', { class: 'codebox' }, h('span', {}, 'Join code'), h('strong', {}, S.code)),
      levelBar(S.level, setLevel, { large: true }),
      addRow(() => redraw()), list,
      h('div', { class: 'btns' },
        h('button', { class: 'btn', type: 'button', onclick: close }, 'Back to the game'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => { close(); endCard(); } }, 'End the game'))));
  S.refresh = redraw;
  redraw();
  document.body.append(sheet);
}

// ---- Joining someone else's game ----
function joinCard() {
  let guy = true;
  let sober = false;
  const code = h('input', { class: 'field code', placeholder: 'CODE', maxlength: '4', autocomplete: 'off', autocapitalize: 'characters', 'aria-label': 'Game code' });
  const name = h('input', { class: 'field', placeholder: 'Your name', maxlength: '16', autocomplete: 'off', 'aria-label': 'Your name' });
  const status = h('div', { class: 'status', role: 'status' });
  const guyPill = h('button', { class: 'pill on', type: 'button', onclick: () => { guy = !guy; guyPill.textContent = guy ? 'Guy' : 'Girl'; } }, 'Guy');
  const soberPill = h('button', { class: 'pill on', type: 'button', onclick: () => { sober = !sober; soberPill.textContent = sober ? 'Not drinking' : 'Drinking'; soberPill.classList.toggle('on', !sober); } }, 'Drinking');
  const messages = {
    notfound: 'No game with that code. Check it with the host.',
    timeout: "Couldn't connect on this network. Try another connection, or have the host add your name.",
    unavailable: "Game codes aren't available right now. Have the host add your name.",
    error: "Couldn't connect. Have the host add your name on their screen.",
  };
  const join = () => {
    const c = code.value.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(c)) { status.textContent = 'The code is 4 letters.'; return code.focus(); }
    if (!name.value.trim()) { status.textContent = 'Add your name.'; return name.focus(); }
    status.textContent = 'Connecting\u2026';
    S.follower?.close();
    const chrome = { badge: `Following ${c}` };
    S.follower = joinGame(c, { name: name.value.trim().slice(0, 16), guy, sober }, {
      onStatus: ({ state }) => {
        if (state === 'joined') showCard({ type: 'wait', label: 'Ashlary', html: "<p>You're in. Waiting for the host to start.</p>" }, chrome);
        else if (state === 'closed') showCard({ type: 'end', label: 'Ashlary', html: '<p>The host left the game.</p>', buttons: [{ label: 'Back to the start', act: welcome }] });
        else status.textContent = messages[state] || messages.error;
      },
      onView: (v) => showCard({
        type: /^[a-z]+$/.test(v.type) ? v.type : 'wait', label: String(v.label || '').slice(0, 40),
        html: safeHtml(v.html), foot: safeHtml(v.foot), note: safeHtml(v.note),
      }, chrome),
    });
  };
  showCard({
    type: 'players', flat: true, label: 'Join a game',
    node: [code, name, h('div', { class: 'prow loose' }, guyPill, soberPill), status],
    buttons: [{ label: 'Join', act: join }, { label: 'Back', kind: 'ghost', act: welcome }],
  });
}

// ---- Boot ----
welcome();
loadData().then((data) => { S.data = data; }).catch(() => toast('The decks failed to load. Refresh the page.'));
