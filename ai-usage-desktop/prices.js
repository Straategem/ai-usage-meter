// What Claude Code's tokens would cost at Anthropic's published pay-as-you-go prices, in US dollars.
// From https://platform.claude.com/docs/en/about-claude/pricing, 29 December 2026. The daily check compares this table with that page.
// Per million tokens: [new input, output, a re-read from the cache]. Writing to the cache costs 1.25 times input for 5 minutes, 2 times for an hour.
export const PRICES = {
  'fable-5-2': [8, 40, .2], 'mythos-5-2': [8, 40, .2], 'fable-5-1': [10, 50, .25], 'mythos-5-1': [10, 50, .25], 'fable-5': [10, 50, 1], 'mythos-5': [10, 50, 1],
  'opus-5-6': [4, 20, .2], 'opus-5-5': [4, 20, .2], 'opus-5': [5, 25, .5], 'opus-4-8': [5, 25, .5], 'opus-4-7': [5, 25, .5], 'opus-4-6': [5, 25, .5], 'opus-4-5': [5, 25, .5],
  'sonnet-5-6': [2, 10, .1], 'sonnet-5-5': [2, 10, .1], 'sonnet-5': [2, 10, .2], 'sonnet-4-6': [3, 15, .3], 'sonnet-4-5': [3, 15, .3],
  'haiku-5-5': [.1, .5, .01], 'haiku-4-5': [1, 5, .1],
};
export const LONG = { 'haiku-5-5': [1e5, [.5, 2.5, .05]] }; // dearer once the prompt is over this many tokens

// Null when the model has no known price, so that it can be left out openly and not counted as free.
export function cost(e) {
  const m = e.model.replace(/^claude-/, '').replace(/-\d{8}$/, '');
  if (!Object.hasOwn(PRICES, m)) return null;
  const long = LONG[m], [i, o, r] = long && e.in + e.read + e.w5 + e.w1 > long[0] ? long[1] : PRICES[m];
  return (e.in * i + e.out * o + e.read * r + e.w5 * i * 1.25 + e.w1 * i * 2) / 1e6 * (e.fast ? 2 : 1) * (e.us ? 1.1 : 1) + e.search * .01;
}
