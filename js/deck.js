// Loads the decks and deals cards: who gets named, what the penalty says, when a game comes up.
import { PENALTIES } from './penalties.js';

const CARD_FILES = ['never', 'likely', 'rather', 'rules', 'quick', 'home', 'bar'];
const GAME_FILES = ['bullshit', 'worst', 'dontlaugh', 'forehead', 'actitout', 'name5', 'timebomb', 'wheel'];

// How often each card type comes up (relative weights).
const MIX = { dare: 15, versus: 30, never: 10, likely: 10, rather: 9, rule: 8, quick: 18 };
const LABELS = {
  dare: 'Dare', versus: 'Versus', never: 'Never have I ever', likely: 'Most likely to',
  rather: 'Would you rather', rule: 'New rule', quick: 'Quick one', big: 'The big one', ruleend: 'Rule over',
};
export const LENGTHS = { short: 20, medium: 40, endless: 0 };
const GAME_EVERY = 5;
// Games per mode, with the fewest players each needs.
const MODE_GAMES = {
  home: { flipcup: 2, coin: 4, forehead: 4, actitout: 4, name5: 4, timebomb: 2, bullshit: 2, worst: 3, dontlaugh: 2, higherlower: 2, secret: 3, wheel: 2 },
  bar: { bullshit: 2, worst: 3, wheel: 2, forehead: 4 },
};

export const rand = (n) => Math.floor(Math.random() * n);
export const sample = (list) => list[rand(list.length)];
export function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) { const j = rand(i + 1); [list[i], list[j]] = [list[j], list[i]]; }
  return list;
}
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const nameHtml = (p) => `<b>${esc(p.name)}</b>`;
export function teamHtml(team) {
  const n = team.map(nameHtml);
  return n.length < 3 ? n.join(' &amp; ') : `${n.slice(0, -1).join(', ')} &amp; ${n[n.length - 1]}`;
}
// Escapes the card text, then swaps each {token} for its value (values are already safe HTML).
export function fill(text, vars) {
  return esc(text).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}
export function penaltyVars(P) {
  return { drink: P.drink, drinks: P.drinks, give: P.give, Drink: cap(P.drink), Drinks: cap(P.drinks), Give: cap(P.give) };
}

export async function loadData() {
  const get = async (name) => {
    try { const r = await fetch(`data/${name}.json`); return r.ok ? await r.json() : []; } catch { return []; }
  };
  const [cardLists, gameLists] = await Promise.all([Promise.all(CARD_FILES.map(get)), Promise.all(GAME_FILES.map(get))]);
  const cards = [];
  cardLists.forEach((list, i) => {
    const file = CARD_FILES[i];
    const modes = file === 'home' ? ['home'] : file === 'bar' ? ['bar'] : ['home', 'bar'];
    for (const c of list) cards.push({ ...c, weight: c.weight || 1, modes: c.modes || modes });
  });
  return { cards, games: Object.fromEntries(GAME_FILES.map((n, i) => [n, gameLists[i]])) };
}

export class Session {
  constructor(data, { players, mode, level, length }) {
    this.data = data; this.players = players; this.mode = mode; this.level = level;
    this.limit = LENGTHS[length];
    this.count = 0; this.rounds = 0; this.rule = null; this.lastType = null; this.lastNamed = new Set();
    this.gameBag = [];
    this.byType = {}; this.piles = {};
    for (const c of data.cards) if (c.modes.includes(mode)) (this.byType[c.type] ||= []).push(c);
    for (const t in this.byType) this.piles[t] = shuffle(this.byType[t].slice());
    players.forEach((p) => { p.picks = 0; });
  }

  pen(weight = 1) { return PENALTIES[this.level][weight]; }

  // Picks n players, always from whoever has been picked least, so everyone gets used.
  pick(n, { guys = false, avoid = null } = {}) {
    const pool = this.players.filter((p) => !guys || p.guy);
    if (pool.length < n) return null;
    const out = [];
    while (out.length < n) {
      let cand = pool.filter((p) => !out.includes(p));
      const fresh = avoid ? cand.filter((p) => !avoid.has(p)) : cand;
      if (fresh.length) cand = fresh;
      const least = Math.min(...cand.map((p) => p.picks));
      const chosen = sample(cand.filter((p) => p.picks === least));
      chosen.picks++;
      out.push(chosen);
    }
    return out;
  }

  // Splits everyone into two teams; with an odd number the first team gets the extra player.
  teams() {
    const all = shuffle(this.players.slice());
    const half = Math.ceil(all.length / 2);
    return [all.slice(0, half), all.slice(half)];
  }

  // A non-drinker's penalty lands on a random player who is drinking.
  soberNote(named = []) {
    const drinkers = this.players.filter((p) => !p.sober);
    if (!drinkers.length || drinkers.length === this.players.length) return '';
    const sober = named.filter((p) => p.sober);
    const others = drinkers.filter((p) => !named.includes(p));
    const standIn = nameHtml(sample(others.length ? others : drinkers));
    if (sober.length) return `${teamHtml(sober)} ${sober.length > 1 ? "aren't" : "isn't"} drinking, so ${standIn} drinks for them.`;
    return `Not drinking? ${standIn} drinks for you.`;
  }

  // Returns the next thing to show: a card, a game, or the end of the night.
  next() {
    if (this.rule && this.rule.left-- <= 0) {
      const view = { type: 'ruleend', label: LABELS.ruleend, html: this.rule.end };
      this.rule = null;
      return { kind: 'card', view };
    }
    if (this.limit && this.count >= this.limit) return { kind: 'end' };
    this.count++;
    if (this.count % GAME_EVERY === 0) {
      const id = this.nextGame();
      if (id) return { kind: 'game', id };
    }
    const card = this.draw();
    return card ? { kind: 'card', view: this.render(card) } : { kind: 'end' };
  }

  nextGame() {
    const allowed = Object.entries(MODE_GAMES[this.mode]).filter(([, min]) => this.players.length >= min).map(([id]) => id);
    if (!allowed.length) return null;
    this.gameBag = this.gameBag.filter((id) => allowed.includes(id));
    if (!this.gameBag.length) this.gameBag = shuffle(allowed.slice());
    return this.gameBag.pop();
  }

  playable(c) {
    const text = c.text || '';
    const need = text.includes('{duoA}') ? 4 : text.includes('{p3}') ? 3 : text.includes('{p2}') ? 2 : text.includes('{p1}') ? 1 : 0;
    if (this.players.length < need) return false;
    if (c.contact && this.players.filter((p) => p.guy).length < need) return false;
    if (c.round && (this.rounds >= 2 || this.count < 10)) return false;
    if (c.weight === 3 && this.count < 5) return false;
    return true;
  }

  draw() {
    const types = Object.keys(MIX).filter((t) => t !== this.lastType && this.byType[t] && !(t === 'rule' && this.rule));
    while (types.length) {
      const total = types.reduce((sum, t) => sum + MIX[t], 0);
      let roll = Math.random() * total;
      const type = types.find((t) => (roll -= MIX[t]) < 0) || types[0];
      const card = this.take(type);
      if (card) { this.lastType = type; return card; }
      types.splice(types.indexOf(type), 1);
    }
    return null;
  }

  // Takes the next playable card of a type. A pile refills only when nothing left in it can be played,
  // so a card never repeats until its whole type has been used.
  take(type) {
    let i = this.piles[type].findIndex((c) => this.playable(c));
    if (i < 0) {
      this.piles[type] = shuffle(this.byType[type].slice());
      i = this.piles[type].findIndex((c) => this.playable(c));
    }
    return i < 0 ? null : this.piles[type].splice(i, 1)[0];
  }

  render(c) {
    const vars = penaltyVars(this.pen(c.weight));
    const text = c.type === 'rather' ? `Would you rather ${c.a} or ${c.b}?` : c.text;
    const need = text.includes('{p3}') ? 3 : text.includes('{p2}') ? 2 : text.includes('{p1}') ? 1 : 0;
    // At level 3, don't hand the same player a heavy card twice in a row.
    const avoid = this.level === 3 && c.weight >= 2 ? this.lastNamed : null;
    const named = need ? this.pick(need, { guys: !!c.contact, avoid }) : [];
    named.forEach((p, i) => { vars[`p${i + 1}`] = nameHtml(p); });
    if (text.includes('{teamA}')) { const [a, b] = this.teams(); vars.teamA = teamHtml(a); vars.teamB = teamHtml(b); }
    if (text.includes('{duoA}')) { // two v two: four players, two named pairs
      const four = this.pick(4, { avoid });
      named.push(...four);
      vars.duoA = teamHtml(four.slice(0, 2)); vars.duoB = teamHtml(four.slice(2));
    }
    this.lastNamed = c.weight >= 2 ? new Set(named) : new Set();

    const foot = {
      dare: `Too scared? ${vars.Drink}.`,
      versus: c.round ? '' : `Backing out? ${vars.Drink}.`,
      never: `If you have: ${vars.drink}.`,
      likely: `Point on three. Whoever gets the most fingers ${vars.drinks}.`,
      rather: `Vote on three. The minority: ${vars.drink}. Split evenly? Everyone drinks.`,
    }[c.type] || '';
    if (c.type === 'rule') this.rule = { left: c.duration || 6, end: fill(c.end, vars) };
    if (c.round) this.rounds++;
    const type = c.round ? 'big' : c.type;
    return { type, label: LABELS[type], html: fill(text, vars), foot, note: this.soberNote(named) };
  }
}
