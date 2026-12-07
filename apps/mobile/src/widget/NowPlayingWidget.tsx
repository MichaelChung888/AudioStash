import {
  FlexWidget,
  type FlexWidgetStyle,
  type HexColor,
  ImageWidget,
  type ImageWidgetSource,
  OverlapWidget,
  SvgWidget,
  TextWidget,
} from 'react-native-android-widget';
import { colors } from '../ui/theme.ts';
import { playerBackground } from '../ui/tint.ts';
import { BAR_GAP, BAR_PADDING, BUTTON, barLayout, type WidgetState, widgetLayout } from './state.ts';

// A widget is drawn by Android from a fixed layout, not by React Native, so it uses
// the library's widget elements. Sizes are in dp. Taps send the clickAction to widget.tsx.
// One widget adapts to its size: see widgetLayout and barLayout in state.ts.
//
// With nothing playing, the widget keeps the same layout with an empty cover and faded
// buttons, so starting a song fills it in. Its buttons do nothing, and a tap opens the app.

type Song = Extract<WidgetState, { kind: 'song' }>;

const RADIUS = 24;
const CARD_PADDING = 14;
const OPEN_PLAYER = { clickAction: 'OPEN_URI', clickActionData: { uri: 'audiostash://now-playing' } } as const;
const SHADE = { from: 'rgba(11, 12, 14, 0)', to: 'rgba(11, 12, 14, 0.92)', orientation: 'TOP_BOTTOM' } as const;

// The playing colours faded into colors.player, for the buttons with nothing playing.
// Solid colours, because the SVG icons are drawn by a separate renderer.
const FADED = { text: '#545163', muted: '#3E3952', play: '#654C31', onPlay: '#382A17' } as const;

export function NowPlayingWidget({ state, width, height }: { state: WidgetState; width: number; height: number }) {
  const song = state.kind === 'song' ? state : null;
  const layout = widgetLayout(width, height);
  if (layout === 'square') return <Square song={song} width={width} height={height} />;
  if (layout === 'card') return <Card song={song} width={width} height={height} />;
  return <Bar song={song} width={width} height={height} />;
}

interface LayoutProps {
  song: Song | null;
  width: number;
  height: number;
}

function Bar({ song, width, height }: LayoutProps) {
  const { cover, stacked, buttons, text } = barLayout(width, height);
  return (
    <FlexWidget
      {...openProps(song)}
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'row',
        alignItems: 'center',
        padding: BAR_PADDING,
        borderRadius: RADIUS,
        backgroundColor: background(song),
      }}
    >
      <Cover song={song} size={cover} radius={cover >= 64 ? 14 : 10} />
      {!text ? (
        <FlexWidget style={{ flex: 1, height: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
          <PlayButton song={song} size={40} />
        </FlexWidget>
      ) : stacked ? (
        <FlexWidget style={{ flex: 1, height: cover, flexDirection: 'column', justifyContent: 'space-between', marginLeft: BAR_GAP }}>
          <BarTitles song={song} style={{ paddingTop: 2 }} />
          <Controls song={song} buttons={buttons} play={36} />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ flex: 1, flexDirection: 'row', alignItems: 'center', marginLeft: BAR_GAP }}>
          <BarTitles song={song} style={{ flex: 1, marginRight: 8 }} />
          <Controls song={song} buttons={buttons} play={40} fill={false} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}

// The library builds the widget by calling each element's function, so it cannot take a fragment.
function BarTitles({ song, style }: { song: Song | null; style: FlexWidgetStyle }) {
  return (
    <FlexWidget style={{ ...style, flexDirection: 'column' }}>
      <TextWidget text={title(song)} maxLines={1} truncate="END" style={{ fontSize: 14, fontWeight: '600', color: colors.text }} />
      <TextWidget text={subtitle(song)} maxLines={1} truncate="END" style={{ fontSize: 12, color: colors.playerMuted, marginTop: 1 }} />
    </FlexWidget>
  );
}

function Card({ song, width, height }: LayoutProps) {
  const inner = width - 2 * CARD_PADDING;
  // As big as the height allows after the buttons, but no more than 40% of the width, so the title keeps room.
  const cover = Math.max(56, Math.min(height - 2 * CARD_PADDING - 48 - 12, 140, Math.round(inner * 0.4)));
  return (
    <FlexWidget
      {...openProps(song)}
      style={{
        width: 'match_parent',
        height: 'match_parent',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: CARD_PADDING,
        borderRadius: RADIUS,
        backgroundColor: background(song),
      }}
    >
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row' }}>
        <Cover song={song} size={cover} radius={16} />
        <FlexWidget style={{ flex: 1, flexDirection: 'column', marginLeft: 14, paddingTop: 4 }}>
          <TextWidget text={title(song)} maxLines={2} truncate="END" style={{ fontSize: 19, fontWeight: '600', color: colors.text }} />
          <TextWidget text={subtitle(song)} maxLines={1} truncate="END" style={{ fontSize: 14, color: colors.playerMuted, marginTop: 2 }} />
          {song?.sourceName ? (
            <TextWidget
              text={`Playing from ${song.sourceName}`}
              maxLines={1}
              truncate="END"
              style={{ fontSize: 12, color: colors.playerFaint, marginTop: 8 }}
            />
          ) : null}
        </FlexWidget>
      </FlexWidget>
      <Controls song={song} buttons={inner >= 4 * BUTTON + 48 ? 5 : 3} play={48} />
    </FlexWidget>
  );
}

// The cover fills the tile, shaded at the bottom so the text and buttons on it stay readable.
function Square({ song, width, height }: LayoutProps) {
  return (
    <OverlapWidget {...openProps(song)} style={{ width: 'match_parent', height: 'match_parent', borderRadius: RADIUS, backgroundColor: background(song) }}>
      {song?.coverUri ? (
        <ImageWidget image={coverImage(song.coverUri)} imageWidth={width} imageHeight={height} radius={RADIUS} resizeMode="cover" />
      ) : (
        <FlexWidget style={{ width: 'match_parent', height: 'match_parent', alignItems: 'center', paddingTop: Math.round(height * 0.14) }}>
          <SvgWidget svg={MUSIC(FADED.text)} style={{ width: 54, height: 54 }} />
        </FlexWidget>
      )}
      <FlexWidget
        style={{
          width: 'match_parent',
          height: 'match_parent',
          flexDirection: 'column',
          justifyContent: 'flex-end',
          paddingHorizontal: 10,
          paddingBottom: 8,
          borderRadius: RADIUS,
          backgroundGradient: SHADE,
        }}
      >
        <FlexWidget style={{ flexDirection: 'column', paddingHorizontal: 4, marginBottom: 4 }}>
          <TextWidget text={title(song)} maxLines={1} truncate="END" style={{ fontSize: 14, fontWeight: '600', color: colors.text }} />
          <TextWidget text={song?.artist ?? 'Tap to open'} maxLines={1} truncate="END" style={{ fontSize: 12, color: colors.playerSoft, marginTop: 1 }} />
        </FlexWidget>
        <Controls song={song} buttons={3} play={40} />
      </FlexWidget>
    </OverlapWidget>
  );
}

// With nothing playing, an empty slot with a music note.
function Cover({ song, size, radius }: { song: Song | null; size: number; radius: number }) {
  if (song?.coverUri) return <ImageWidget image={coverImage(song.coverUri)} imageWidth={size} imageHeight={size} radius={radius} resizeMode="cover" />;
  const note = Math.round(size * 0.36);
  return (
    <FlexWidget
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: radius,
        borderWidth: 1,
        borderColor: 'rgba(255, 255, 255, 0.08)',
        backgroundColor: 'rgba(255, 255, 255, 0.06)',
      }}
    >
      <SvgWidget svg={MUSIC(colors.playerFaint)} style={{ width: note, height: note }} />
    </FlexWidget>
  );
}

// `fill` spreads the buttons across the full width. Otherwise they sit together at the end of a row.
function Controls({ song, buttons, play, fill = true }: { song: Song | null; buttons: 1 | 3 | 5; play: number; fill?: boolean }) {
  const text = song ? colors.text : FADED.text;
  const off = song ? colors.playerMuted : FADED.muted;
  return (
    <FlexWidget
      style={{
        width: fill ? 'match_parent' : 'wrap_content',
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: buttons === 1 ? 'center' : 'space-between',
      }}
    >
      {buttons === 5 ? (
        <Button song={song} action="shuffle" label={song?.shuffle ? 'Shuffle on' : 'Shuffle off'} svg={SHUFFLE(song?.shuffle ? colors.accent : off)} />
      ) : null}
      {buttons >= 3 ? <Button song={song} action="previous" label="Previous song" svg={PREVIOUS(text)} /> : null}
      <PlayButton song={song} size={play} />
      {buttons >= 3 ? <Button song={song} action="next" label="Next song" svg={NEXT(text)} /> : null}
      {buttons === 5 ? (
        <Button
          song={song}
          action="repeat"
          label={REPEAT_LABELS[song?.repeat ?? 'none']}
          svg={(song?.repeat === 'single' ? REPEAT_ONE : REPEAT)(song && song.repeat !== 'none' ? colors.accent : off)}
        />
      ) : null}
    </FlexWidget>
  );
}

function PlayButton({ song, size }: { song: Song | null; size: number }) {
  return (
    <FlexWidget
      {...(song ? { clickAction: 'toggle', accessibilityLabel: song.playing ? 'Pause' : 'Play' } : {})}
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: size / 2,
        backgroundColor: song ? colors.accent : FADED.play,
      }}
    >
      <SvgWidget svg={(song?.playing ? PAUSE : PLAY)(song ? colors.onAccent : FADED.onPlay)} style={{ width: size / 2, height: size / 2 }} />
    </FlexWidget>
  );
}

// With nothing playing a button has no action, so a tap on it opens the app like the rest of the widget.
function Button({ song, action, label, svg }: { song: Song | null; action: string; label: string; svg: string }) {
  return (
    <FlexWidget
      {...(song ? { clickAction: action, accessibilityLabel: label } : {})}
      style={{ width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' }}
    >
      <SvgWidget svg={svg} style={{ width: 22, height: 22 }} />
    </FlexWidget>
  );
}

function openProps(song: Song | null) {
  if (!song) return { clickAction: 'OPEN_APP', accessibilityLabel: 'Nothing playing. Open AudioStash' };
  return { ...OPEN_PLAYER, accessibilityLabel: `${song.title} by ${song.artist}. Open the player` };
}

function title(song: Song | null): string {
  return song?.title ?? 'Nothing playing';
}

function subtitle(song: Song | null): string {
  return song?.artist ?? 'Tap to open AudioStash';
}

// The same darkened cover colour as Now Playing.
function background(song: Song | null): HexColor {
  if (!song) return colors.player as HexColor;
  return playerBackground(song.coverColor, colors.player) as HexColor;
}

// Covers are files in the app's storage. The library reads file:// paths, though its type lists only web and data links.
function coverImage(uri: string): ImageWidgetSource {
  return uri as ImageWidgetSource;
}

const REPEAT_LABELS = { none: 'Repeat off', all: 'Repeat all', single: 'Repeat this song' } as const;

// The same shapes as the app's icons in ui/Icon.tsx.
const icon = (body: string, color: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const PREVIOUS = (color: string) => icon(`<path d="M19 5v14L9 12z" fill="${color}"/><path d="M5 5v14"/>`, color);
const NEXT = (color: string) => icon(`<path d="M5 5v14l10-7z" fill="${color}"/><path d="M19 5v14"/>`, color);
const PLAY = (color: string) => icon(`<path d="M8 5v14l11-7z" fill="${color}" stroke="none"/>`, color);
const PAUSE = (color: string) =>
  icon(
    `<rect x="6" y="4.5" width="4" height="15" rx="1" fill="${color}" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="${color}" stroke="none"/>`,
    color,
  );
const SHUFFLE = (color: string) =>
  icon(
    '<path d="M3 7h3c2 0 3 1 4 2.5l4 6c1 1.5 2 2.5 4 2.5h3"/><path d="M3 18h3c1.3 0 2.2-.5 3-1.3M21 7h-3c-1.3 0-2.2.5-3 1.3"/><path d="m18 4 3 3-3 3m0 5 3 3-3 3"/>',
    color,
  );
const REPEAT_PATHS = '<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>';
const REPEAT = (color: string) => icon(REPEAT_PATHS, color);
// Repeat with a small 1 in the middle, as Now Playing shows for repeating one song.
const REPEAT_ONE = (color: string) => icon(`${REPEAT_PATHS}<path d="M11 10.5 12.5 9.5v5" stroke-width="1.6"/>`, color);
const MUSIC = (color: string) => icon('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>', color);
