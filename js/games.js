// The 12 games. Each one is either team against team or the whole group at once,
// fits its rules on one card, and is over in about two minutes.
//
// A game gets an `api` from app.js:
//   api.show(view)      show a card            api.end(html)   show the result, then move on
//   api.pen(weight)     penalty wording        api.teams()     two teams      api.pick(n)  fair pick
//   api.draw(key)       next unused entry from a word list     api.timer / api.later   clocks
import { nameHtml, teamHtml, fill, sample, shuffle, rand, esc } from './deck.js';
import { h } from './ui.js';

const p = (...lines) => lines.filter(Boolean).map((l) => `<p>${l}</p>`).join('');
const big = (text) => `<div class="big">${text}</div>`;
const plain = (team) => team.map((x) => x.name).join(' & ');
const versus = (a, b) => `${teamHtml(a)} <span class="vs">vs</span> ${teamHtml(b)}`;

// Winners never drink: they choose anyone, in the game or not, to take the penalty.
const winnersPick = (api, winners, weight = 2) => `${teamHtml(winners)} won. Pick anyone you like: they ${api.pen(weight).drink}.`;

// Shows the rules, then asks which team won.
function whoWon(api, rules, [a, b], weight = 2) {
  api.show({ html: rules, buttons: [{ label: `${plain(a)} won`, act: () => api.end(p(winnersPick(api, a, weight))) }, { label: `${plain(b)} won`, act: () => api.end(p(winnersPick(api, b, weight))) }] });
}

// Shared by Forehead and Act It Out: each team gets 60 seconds on the same word list.
function teamWords(api, words, how, seconds = 60) {
  const teams = api.teams();
  const scores = [0, 0];
  let pool = shuffle(words.slice());

  const turn = (i) => {
    const holder = sample(teams[i]);
    api.show({
      html: p(`${teamHtml(teams[i])}, you're up.`, how(nameHtml(holder)), `${seconds} seconds. Most right wins.`),
      buttons: [{ label: 'Start the clock', act: () => play(i) }],
    });
  };
  const play = (i) => {
    const word = h('div', { class: 'big' });
    const clock = h('div', { class: 'clock' });
    const score = h('div', { class: 'score' });
    const nextWord = () => {
      if (!pool.length) pool = shuffle(words.slice());
      word.textContent = pool.pop();
      score.textContent = `${scores[i]} right`;
    };
    let last = 0;
    nextWord();
    // Tap anywhere: the person holding the phone can run the whole round themselves.
    api.show({
      node: [clock, word, score],
      pub: p(`${teamHtml(teams[i])} are up. Watch the host's screen.`),
      onTap: () => { if (Date.now() - last < 400) return; last = Date.now(); scores[i]++; nextWord(); },
      hint: 'Tap anywhere when they get it',
    });
    api.timer(seconds, (left) => { clock.textContent = left; }, () => (i === 0 ? handOver() : finish()));
  };
  const handOver = () => api.show({
    html: p('Time!', `${teamHtml(teams[0])} got ${scores[0]}.`, `Pass the phone to ${teamHtml(teams[1])}.`),
    buttons: [{ label: 'Ready', act: () => turn(1) }],
  });
  const finish = () => {
    const lines = [`${teamHtml(teams[0])} got ${scores[0]}.`, `${teamHtml(teams[1])} got ${scores[1]}.`];
    if (scores[0] === scores[1]) return api.end(p(...lines, `A tie. Everyone: ${api.pen(1).drink}.`));
    const winner = scores[0] > scores[1] ? teams[0] : teams[1];
    api.end(p(...lines, winnersPick(api, winner)));
  };
  turn(0);
}

export const GAMES = {
  flipcup: {
    name: 'Flip Cup', needs: [],
    run(api) {
      const [a, b] = api.teams();
      const uneven = a.length !== b.length ? `${teamHtml(b)} are one short, so somebody goes twice.` : '';
      whoWon(api, p(versus(a, b),
        'Everyone gets a cup with a splash of drink, lined up on the table edge.',
        'Drink it, then flip the cup with one finger until it lands upside down. Then your next teammate goes.',
        uneven, 'First team to flip every cup wins.'), [a, b]);
    },
  },

  coin: {
    name: 'Coin Flip Chug', needs: [],
    run(api) {
      const [d1, f1, d2, f2] = api.pick(4);
      whoWon(api, p(versus([d1, f1], [d2, f2]),
        `Drinkers: ${nameHtml(d1)} and ${nameHtml(d2)}, each with a full drink.`,
        `Flippers: ${nameHtml(f1)} and ${nameHtml(f2)}, bouncing a coin off the table into a cup.`,
        'On go, drinkers drink and flippers flip.',
        'Finish your drink first or land the coin first: either one wins it on the spot.'), [[d1, f1], [d2, f2]]);
    },
  },

  forehead: {
    name: 'Forehead', needs: ['forehead'],
    run(api) {
      const deck = sample(api.data.forehead);
      api.show({
        html: p(`Deck: ${esc(deck.deck)}`, 'Two teams. One of you holds the phone on your forehead and guesses. Your team shouts clues.'),
        buttons: [{ label: 'Deal the teams', act: () => teamWords(api, deck.words, (who) => `${who} holds the phone on their forehead, screen facing out. Shout clues without saying the word. Tap anywhere on the screen each time you get one.`) }],
      });
    },
  },

  actitout: {
    name: 'Charades', needs: ['actitout'],
    run(api) {
      teamWords(api, api.data.actitout, (who) => `${who} acts out whatever is on the screen. No words, no sounds. ${who} taps anywhere each time the team gets it.`);
    },
  },

  name5: {
    name: 'Name 5', needs: ['name5'],
    run(api) {
      const teams = api.teams();
      const failed = [];
      const turn = (i) => {
        const category = api.draw('name5');
        const ask = p(`${teamHtml(teams[i])}, name 5:`) + big(esc(category));
        api.show({ html: ask + p('Ten seconds, shouted between you.'), buttons: [{ label: 'Go', act: () => count(i, ask) }] });
      };
      const count = (i, ask) => {
        const clock = h('div', { class: 'clock' });
        api.show({ node: [clock, h('div', { class: 'text', html: ask })], pub: ask });
        api.timer(10, (left) => { clock.textContent = left; }, () => api.show({
          html: p('Time!', `Did ${teamHtml(teams[i])} get five?`), row: true,
          buttons: [{ label: 'No', kind: 'ghost', act: () => { failed.push(teams[i]); after(i); } }, { label: 'Yes', act: () => after(i) }],
        }));
      };
      const after = (i) => {
        if (i === 0) return turn(1);
        if (!failed.length) return api.end(p('Both teams got five.', 'Nobody drinks. Annoying.'));
        if (failed.length === 2) return api.end(p('Both teams blew it.', `Everyone: ${api.pen(1).drink}.`));
        api.end(p(`${teamHtml(failed[0])} blew it.`, winnersPick(api, teams.find((t) => t !== failed[0]))));
      };
      turn(0);
    },
  },

  timebomb: {
    name: 'Time Bomb', needs: ['timebomb'],
    run(api) {
      const ask = p('Name:') + big(esc(api.draw('timebomb')));
      api.show({
        html: ask + p('Say one, then pass the phone. No repeats, no stalling. Whoever is holding it when it blows drinks.'),
        buttons: [{ label: 'Light the fuse', act: () => {
          api.show({ node: [h('div', { class: 'bomb' }), h('div', { class: 'text', html: ask })], pub: ask });
          api.later(12000 + rand(24000), () => {
            if (navigator.vibrate) navigator.vibrate([200, 80, 400]);
            api.end(big('BOOM') + p(`Whoever is holding the phone: ${api.pen(2).drink}.`));
          });
        } }],
      });
    },
  },

  bullshit: {
    name: 'Bullshit or Not', needs: ['bullshit'],
    run(api) {
      const round = (k) => {
        const fact = api.draw('bullshit');
        const next = k < 2 ? () => round(k + 1) : api.done;
        api.show({
          html: p(esc(fact.text)),
          foot: 'Thumbs up for true, thumbs down for bullshit. Vote on three.',
          buttons: [{ label: 'Reveal', act: () => api.show({
            html: big(fact.answer ? 'TRUE' : 'BULLSHIT') + p(esc(fact.explain)),
            foot: `Got it wrong? ${api.pen(1).Drink}.`, onTap: next, hint: k < 2 ? 'Tap for the next one' : 'Tap for the next card',
          }) }],
        });
      };
      round(0);
    },
  },

  worst: {
    name: 'Worst Answer Wins', needs: ['worst'],
    run(api) {
      const round = (k) => {
        const q = api.draw('worst');
        const options = q.answers.map((a, i) => `<div class="opt"><span>${i + 1}</span>${esc(a)}</div>`).join('');
        api.show({
          html: p(esc(q.prompt)) + options,
          foot: `On three, hold up 1, 2 or 3 fingers for the most fucked up answer. The minority: ${api.pen(2).drink}. All agree? Everyone drinks.`,
          onTap: k < 1 ? () => round(k + 1) : api.done, hint: k < 1 ? 'Tap for the next one' : 'Tap for the next card',
        });
      };
      round(0);
    },
  },

  dontlaugh: {
    name: "Don't Laugh", needs: ['dontlaugh'],
    run(api) {
      const reader = nameHtml(api.pick(1)[0]);
      const v = api.pen(2);
      const line = (k) => api.show({
        html: p(`&ldquo;${esc(api.draw('dontlaugh'))}&rdquo;`), foot: `Line ${k + 1} of 5. Straight face.`,
        onTap: k < 4 ? () => line(k + 1) : () => api.end(p('That was all five.', `Nobody laughed once? ${reader} ${v.drinks} for being unfunny.`)),
        hint: 'Tap for the next line',
      });
      api.show({
        html: p(`${reader} reads five lines out loud with a straight face.`, `Anyone who laughs: ${v.drink}. If ${reader} cracks, ${reader} ${v.drinks}.`, `Hand ${reader} the phone.`),
        buttons: [{ label: 'Start reading', act: () => line(0) }],
      });
    },
  },

  higherlower: {
    name: 'Higher or Lower', needs: [],
    run(api) {
      const round = (k, current) => api.show({
        html: big(current) + p('Is the next number higher or lower? It runs from 1 to 100.'),
        foot: 'Thumbs up for higher, thumbs down for lower. Vote on three.',
        buttons: [{ label: 'Reveal', act: () => {
          let next = current;
          while (next === current) next = 1 + rand(100);
          api.show({
            html: big(next) + p(next > current ? 'Higher.' : 'Lower.'),
            foot: `Got it wrong? ${api.pen(1).Drink}.`,
            onTap: k < 4 ? () => round(k + 1, next) : api.done, hint: k < 4 ? 'Tap to go again' : 'Tap for the next card',
          });
        } }],
      });
      round(0, 1 + rand(100));
    },
  },

  secret: {
    name: 'Secret Number', needs: [],
    run(api) {
      const guesser = nameHtml(api.pick(1)[0]);
      const number = 1 + rand(100);
      const v = api.pen(2);
      const guess = () => api.show({
        html: p(`${guesser}, what is the number?`), row: true,
        buttons: [
          { label: 'Wrong', kind: 'ghost', act: () => api.end(p(`It was ${number}.`, `${guesser} ${v.drinks}.`)) },
          { label: 'Nailed it', act: () => api.end(p(`It was ${number}.`, `${guesser} got it and picks anyone: they ${v.drink}.`)) },
        ],
      });
      const questions = (left) => api.show({
        html: p(`${guesser} asks yes-or-no questions, then gets one guess.`, 'Like: "Is it over 50?" or "Could I legally drink at that age?"') + big(left) + p(left === 1 ? 'question left' : 'questions left'),
        buttons: [left > 0 && { label: 'Question asked', act: () => questions(left - 1) }, { label: 'Make the guess', kind: left > 0 ? 'ghost' : '', act: guess }].filter(Boolean),
      });
      api.show({
        html: p(`${guesser}, look away.`, 'Everyone else: tap to see the secret number.'),
        onTap: () => api.show({
          node: [h('div', { class: 'big' }, String(number)), h('div', { class: 'text', html: p('Remember it. Tap to hide it.') })],
          pub: p("The secret number is on the host's screen."),
          onTap: () => questions(8),
        }),
        hint: 'Tap to reveal',
      });
    },
  },

  wheel: {
    name: 'The Wheel', needs: ['wheel'],
    run(api) {
      const spin = () => {
        const name = h('div', { class: 'big' });
        api.show({ node: [name], pub: p('The wheel is spinning.') });
        const players = api.session.players;
        const winner = api.pick(1)[0];
        let i = rand(players.length);
        const step = (delay) => {
          name.textContent = players[i++ % players.length].name;
          if (delay < 420) return api.later(delay, () => step(delay * 1.16));
          name.textContent = winner.name;
          api.later(900, () => {
            const fate = api.draw('wheel');
            api.end(big(esc(winner.name)) + p(fill(fate.text, api.pen(fate.weight || 1))));
          });
        };
        step(60);
      };
      api.show({ html: p('The wheel picks a name.', 'Then it picks their fate.'), buttons: [{ label: 'Spin it', act: spin }] });
    },
  },
};
