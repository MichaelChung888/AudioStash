import type { PlayerSnapshot } from '../player/player.ts';
import type { RepeatMode } from '../player/queue.ts';

// The name in app.config.ts. Android keeps placed widgets by this name, so changing it removes them.
export const WIDGET_NAME = 'NowPlaying';

// What the home screen widget shows.
export type WidgetState =
  | { kind: 'idle' }
  | {
      kind: 'song';
      title: string;
      artist: string;
      coverUri: string | null;
      coverColor: string | null;
      sourceName: string | null;
      playing: boolean;
      shuffle: boolean;
      repeat: RepeatMode;
    };

export function widgetState({
  current,
  source,
  playing,
  shuffle,
  repeat,
}: Pick<PlayerSnapshot, 'current' | 'source' | 'playing' | 'shuffle' | 'repeat'>): WidgetState {
  if (!current) return { kind: 'idle' };
  return {
    kind: 'song',
    title: current.title,
    artist: current.artist,
    coverUri: current.coverUri,
    coverColor: current.coverColor,
    sourceName: source?.name ?? null,
    playing,
    shuffle,
    repeat,
  };
}

// Redrawing the widget decodes the cover again, so it is redrawn only when what it shows changes.
// Both states come from widgetState, so their keys are in the same order.
export function sameWidgetState(a: WidgetState, b: WidgetState): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// bar: one row high. card: two or more rows, wide. square: two or more rows, narrow.
export type WidgetLayout = 'bar' | 'card' | 'square';

// Sizes are in dp. Launchers differ: one row is about 60 to 120 dp high, and one
// column about 70 to 100 dp wide, so 2 rows start near 140 and 3 columns near 240.
export function widgetLayout(width: number, height: number): WidgetLayout {
  if (height < 140) return 'bar';
  return width < 240 ? 'square' : 'card';
}

export interface BarLayout {
  cover: number;
  // Title and artist on top, buttons in a row below them. Otherwise all in one row.
  stacked: boolean;
  // Play only; previous, play and next; or those with shuffle and repeat at the ends.
  buttons: 1 | 3 | 5;
  // False when there is room only for the cover and the play button.
  text: boolean;
}

export const BAR_PADDING = 10;
export const BAR_GAP = 12;
export const BUTTON = 40;
// The title needs this much width, or it shows too few letters to be worth it.
const MIN_TEXT = 90;

// A bar two rows deep needs about 90 dp: two lines of text over a row of buttons.
// Shorter bars put everything in one row, as most launchers' 4×1 cells are tall enough.
export function barLayout(width: number, height: number): BarLayout {
  const stacked = height >= 90;
  const inner = height - 2 * BAR_PADDING;
  const cover = Math.max(32, Math.min(inner, stacked ? 100 : 56, width - 2 * BAR_PADDING - BAR_GAP - BUTTON));
  const room = width - 2 * BAR_PADDING - cover - BAR_GAP;
  if (room < MIN_TEXT) return { cover, stacked: false, buttons: 1, text: false };
  if (stacked) return { cover, stacked, buttons: room >= 5 * BUTTON ? 5 : room >= 3 * BUTTON ? 3 : 1, text: true };
  return { cover, stacked, buttons: room - 3 * BUTTON >= MIN_TEXT + BAR_GAP ? 3 : 1, text: true };
}
