// The Fucked Up Bar: what a penalty says at each level.
//
// Cards never say "take 2 sips" themselves. They carry a weight (1 small, 2 normal, 3 big)
// and a token like {drink}; the game looks the wording up here using the current level.

const sips = (n) => ({
  drink: `take ${n} sip${n > 1 ? 's' : ''}`,
  drinks: `takes ${n} sip${n > 1 ? 's' : ''}`,
  give: `give out ${n} sip${n > 1 ? 's' : ''}`,
});
const SHOT = { drink: 'take a shot', drinks: 'takes a shot', give: 'give out a shot' };
const FINISH = { drink: 'finish your drink', drinks: 'finishes their drink', give: 'make someone finish their drink' };

// TODO(human): tune this table. Rows are the three levels of the Fucked Up Bar,
// columns are the card's weight (1 small, 2 normal, 3 big). Use sips(n), SHOT or FINISH.
export const PENALTIES = {
  1: { 1: sips(1), 2: sips(2), 3: sips(3) },
  2: { 1: sips(2), 2: sips(4), 3: SHOT },
  3: { 1: sips(4), 2: SHOT, 3: FINISH },
};

export const LEVELS = {
  1: { name: 'Buzzed', blurb: 'Sips of beer. Nothing crazy.' },
  2: { name: 'Drunk', blurb: 'More sips, and the odd shot.' },
  3: { name: 'Fucked', blurb: 'Shots on most penalties.' },
};
