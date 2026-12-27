const mix = (...parts) => parts.reduce((all, part) => all.flatMap(a => part.map(b => `${a} ${b}`.trim())), ['']);

/** "Hey Spidey" as speech sounds, the way most dictionaries have it. Heard anywhere, even at the start of a sentence. */
export const PLAIN = ['HH EY1 S P AY1 D IY0', 'HH EY1 S P AY1 D IY1', 'HH AY1 S P AY1 D IY0', 'HH EY1 S B AY1 D IY0'];

/**
 * And the way it reaches the listening model in other accents. With an Indian accent "Hey Spidey" often comes out
 * as "his bay-bee": the p is soft enough to be a b, the s before it turns into a z, and the h can be too faint to
 * hear. Each part has a few forms, and every combination counts. These only count when said on their own.
 */
const SP = ['S P', 'S B', 'Z B'];
const ORDINARY = ['HH IH1 Z B EY1 B IY0', 'IH1 Z B EY1 D IY0']; // more often "his baby" and "is Betty"
export const ACCENTS = [
  ...mix(['HH EY1', 'HH IY1', 'HH IH1', 'HH EH1'], SP, ['AY1', 'EY1'], ['D', 'T', 'B', 'L'], ['IY0']),
  ...mix(['HH EY1', 'HH IY1', 'HH IH1', 'HH EH1'], SP, ['AY1 D IH0 NG']),
  ...mix(['HH EY1', 'HH IY1'], SP, ['IH1', 'EH1', 'AE1'], ['D IY0']),
  ...mix(['EY1', 'IY1', 'IH1', 'DH IY1'], SP, ['AY1', 'EY1'], ['D', 'B', 'L'], ['IY0']),
].filter(p => !PLAIN.includes(p) && !ORDINARY.includes(p));

/** The list for the listening model, one per line: the sounds, how much to favour them, how sure to be, and a name. */
export const phrases = () => [...PLAIN.map(p => `${p} :2 #0.1 @PLAIN`), ...ACCENTS.map(p => `${p} :2 #0.1 @ACCENT`)].join('\n') + '\n';

/**
 * Whether what was just said stood on its own, from its loudness in tenths of a second, newest last.
 * Nobody calls a name in the middle of a sentence, but "is maybe" turns up in plenty of them.
 * Undefined means there has not been enough quiet since to tell.
 */
export function alone(levels) {
  const low = Math.max(Math.max(...levels.slice(-10)) * 0.35, Math.min(...levels) * 1.6); // the quietest moment is the room itself
  let i = levels.length - 1, after = 0, length = 0, gap = 0;
  while (i >= 0 && levels[i] < low) { i--; after++; }
  for (; i >= 0 && gap < 3; i--) { length++; gap = levels[i] < low ? gap + 1 : 0; }
  return after < 3 ? undefined : length - gap <= 10;
}
