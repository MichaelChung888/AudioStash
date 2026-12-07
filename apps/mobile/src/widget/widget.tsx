import { requestWidgetUpdate, type WidgetTaskHandlerProps } from 'react-native-android-widget';
import { cycleRepeat, getPlayerSnapshot, next, onPlayerChange, previous, setShuffle, togglePlay } from '../player/player.ts';
import { NowPlayingWidget } from './NowPlayingWidget.tsx';
import { sameWidgetState, WIDGET_NAME, type WidgetState, widgetState } from './state.ts';

let shown: WidgetState | null = null;

// Android runs this when a widget is placed, resized or tapped. It runs in the app's
// JavaScript, so the buttons control the same player as the screens. If the app was
// not running, Android starts it without a screen, nothing is loaded, and the widget
// is redrawn as idle so the next tap opens the app.
export async function widgetTaskHandler({ widgetAction, clickAction, widgetInfo, renderWidget }: WidgetTaskHandlerProps): Promise<void> {
  if (widgetAction === 'WIDGET_DELETED') return;

  // The player change that follows a tap redraws the widget.
  const player = getPlayerSnapshot();
  if (widgetAction === 'WIDGET_CLICK' && player.current) {
    if (clickAction === 'previous') previous();
    else if (clickAction === 'toggle') togglePlay();
    else if (clickAction === 'next') next();
    else if (clickAction === 'shuffle') setShuffle(!player.shuffle);
    else if (clickAction === 'repeat') cycleRepeat();
    return;
  }

  shown = widgetState(player);
  renderWidget(<NowPlayingWidget state={shown} width={widgetInfo.width} height={widgetInfo.height} />);
}

// Redraws placed widgets when what they show changes.
export function startWidgetUpdates(): void {
  onPlayerChange(() => {
    const state = widgetState(getPlayerSnapshot());
    if (shown && sameWidgetState(shown, state)) return;
    shown = state;
    void requestWidgetUpdate({
      widgetName: WIDGET_NAME,
      renderWidget: ({ width, height }) => <NowPlayingWidget state={state} width={width} height={height} />,
    });
  });
}
