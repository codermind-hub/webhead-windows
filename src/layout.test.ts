import { describe, expect, it } from 'vitest';
import { EdgeTurn, layout, pages } from './layout';
import { clean, DEFAULTS, MAX_APPS, pickDefaults, target, usableKey } from '../app/config.js';
import { ACCENTS, alone, phrases, PLAIN } from '../app/phrases.js';
import tokens from '../app/voice/tokens.txt?raw';

const apps = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `start:${i}`, name: `App ${i}` }));
describe('layout', () => {
  it('keeps every app on screen and apart', () => {
    for (let n = 1; n <= 8; n++) {
      const s = layout(apps(n));
      s.forEach((a, i) => {
        expect(a.x).toBeGreaterThan(0.1); expect(a.x).toBeLessThan(0.9);
        // Tiles are 0.14 of the height wide; assume a 16:9 screen.
        for (const b of s.slice(i + 1)) expect(Math.hypot((a.x - b.x) * 16 / 9, a.y - b.y)).toBeGreaterThan(0.25);
      });
    }
  });
  it('counts pages', () => expect([0, 1, 8, 9, 24].map(pages)).toEqual([1, 1, 1, 2, 3]));
});
describe('edge turn', () => {
  it('turns once per hold', () => {
    const e = new EdgeTurn(); let n = 0;
    for (let t = 0; t < 3000; t += 33) n += e.update(1, t);
    expect(n).toBe(1);
  });
  it('ignores a pass through the edge', () => {
    const e = new EdgeTurn();
    expect([e.update(0, 0), e.update(0, 300), e.update(0.5, 400), e.update(0, 700)]).toEqual([0, 0, 0, 0]);
  });
});
describe('config', () => {
  it('survives junk', () => {
    for (const junk of [null, 3, [], { apps: 'x', box: {}, taught: [[1]], volume: 'loud' }]) expect(clean(junk).apps).toEqual([]);
  });
  it('drops duplicates, unknown kinds and extras', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: `start:${i}`, name: 'a' }));
    expect(clean({ apps: many }).apps).toHaveLength(MAX_APPS);
    expect(clean({ apps: [many[0], many[0], { id: 'cmd:evil', name: 'x' }] }).apps).toHaveLength(1);
  });
  it('keeps good settings and replaces bad ones', () => {
    expect(clean({ ...DEFAULTS, key: 'Control+Alt+K', seconds: 10 })).toMatchObject({ key: 'Control+Alt+K', seconds: 10 });
    expect(clean({ key: 'rm -rf', seconds: -4 })).toMatchObject({ key: 'F9', seconds: 3 });
    expect(clean(DEFAULTS)).toEqual(DEFAULTS);
  });
  it('only takes over keys that are safe to take', () => {
    for (const k of ['F9', 'F1', 'F24', 'Control+F5', 'Control+Alt+W', 'Control+Shift+1']) expect(usableKey(k)).toBe(true);
    for (const k of ['F12', 'F25', 'Alt+F4', 'W', 'Control+C', 'Shift+A', 'Escape', '', null, 'Control+Control+A', 'Meta+Alt+L']) expect(usableKey(k)).toBe(false);
  });
  it('builds what Windows opens', () => {
    expect(target('start:Brave')).toBe('shell:AppsFolder\\Brave');
    expect(target('file:C:\\g.exe')).toBe('C:\\g.exe');
  });
  it('only picks installed apps', () => expect(pickDefaults([{ id: 'start:s', name: 'Spotify' }, { id: 'start:z', name: 'Zed' }])).toEqual([{ id: 'start:s', name: 'Spotify' }]));
});
describe('listening for its name', () => {
  it('knows the usual way and other accents, each once, in sounds the model has', () => {
    const lines = phrases().trim().split('\n'), sounds = new Set(tokens.split('\n').map((l: string) => l.split(' ')[0]));
    expect(lines.length).toBe(PLAIN.length + ACCENTS.length);
    expect(new Set(lines).size).toBe(lines.length);
    expect(lines).toContain('HH IY1 Z B EY1 B IY0 :2 #0.1 @ACCENT');
    for (const p of [...PLAIN, ...ACCENTS]) for (const s of p.split(' ')) expect(sounds).toContain(s);
  });
  it('counts an accent only when said on its own', () => {
    const quiet = [5, 6, 5], name = [180, 230, 150, 330, 120], over = [30, 20, 9];
    expect(alone([...quiet, ...name, ...over])).toBe(true);
    expect(alone([...quiet, ...name, 160, 170])).toBe(undefined); // still talking
    expect(alone([90, 160, 170, 90, 210, 160, 240, 190, 200, ...name, ...over])).toBe(false); // the end of a sentence
    expect(alone([46, 41, 44, 51, 16, 6, 5, 3, 16, 15, 14, 7, 4, 2, 0, 0])).toBe(false); // a quiet ending, as in "carried on his business"
    expect(alone([90, 95, 92, ...name.map(v => v + 90), 95, 92, 94])).toBe(true); // a noisy room
  });
});
