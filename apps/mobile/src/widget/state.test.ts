import { describe, expect, it } from 'vitest';
import type { LibrarySong } from '../db/library.ts';
import { barLayout, sameWidgetState, widgetLayout, widgetState } from './state.ts';

const song = { title: 'Dracula', artist: 'Tame Impala', coverUri: 'file:///covers/1.jpg', coverColor: '#AA3322' } as LibrarySong;
const player = { current: song, source: { id: 'p1', name: 'Gym mix' }, playing: true, shuffle: false, repeat: 'none' } as const;

describe('widgetState', () => {
  it('is idle with nothing loaded', () => {
    expect(widgetState({ ...player, current: null })).toEqual({ kind: 'idle' });
  });

  it('shows the loaded song and where it plays from', () => {
    expect(widgetState(player)).toEqual({
      kind: 'song',
      title: 'Dracula',
      artist: 'Tame Impala',
      coverUri: 'file:///covers/1.jpg',
      coverColor: '#AA3322',
      sourceName: 'Gym mix',
      playing: true,
      shuffle: false,
      repeat: 'none',
    });
  });
});

describe('sameWidgetState', () => {
  const shown = widgetState(player);

  it('is the same when only things the widget does not show change', () => {
    expect(sameWidgetState(shown, widgetState({ ...player, current: { ...song, album: 'Deadbeat' } as LibrarySong }))).toBe(true);
    expect(sameWidgetState({ kind: 'idle' }, { kind: 'idle' })).toBe(true);
  });

  it('differs when anything it shows changes', () => {
    expect(sameWidgetState(shown, widgetState({ ...player, playing: false }))).toBe(false);
    expect(sameWidgetState(shown, widgetState({ ...player, repeat: 'all' }))).toBe(false);
    expect(sameWidgetState(shown, widgetState({ ...player, current: { ...song, title: 'Loser' } }))).toBe(false);
    expect(sameWidgetState(shown, { kind: 'idle' })).toBe(false);
  });
});

describe('widgetLayout', () => {
  it('is a bar one row high, whatever the width', () => {
    expect(widgetLayout(350, 90)).toBe('bar');
    expect(widgetLayout(160, 90)).toBe('bar');
  });

  it('is a card or a square from two rows, by width', () => {
    expect(widgetLayout(350, 180)).toBe('card');
    expect(widgetLayout(170, 180)).toBe('square');
  });
});

describe('barLayout', () => {
  it('stacks the text over five buttons in a usual 4×1 cell', () => {
    expect(barLayout(340, 96)).toEqual({ cover: 76, stacked: true, buttons: 5, text: true });
  });

  it('keeps previous, play and next when shuffle and repeat do not fit', () => {
    expect(barLayout(260, 96)).toMatchObject({ stacked: true, buttons: 3 });
  });

  it('puts everything in one row when the cell is short', () => {
    expect(barLayout(340, 72)).toEqual({ cover: 52, stacked: false, buttons: 3, text: true });
    expect(barLayout(230, 72)).toMatchObject({ stacked: false, buttons: 1, text: true });
  });

  it('shows only the cover and play at two cells wide', () => {
    expect(barLayout(170, 96)).toEqual({ cover: 76, stacked: false, buttons: 1, text: false });
  });

  it('shrinks the cover rather than overflow at the smallest size', () => {
    expect(barLayout(110, 96)).toEqual({ cover: 38, stacked: false, buttons: 1, text: false });
  });
});
