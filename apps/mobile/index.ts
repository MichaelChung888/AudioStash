// The app's entry. Expo Router's entry starts the screens. The widget handler is
// registered here too, because Android may start the app for the widget alone,
// with no screen.
import 'expo-router/entry';
import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { startWidgetUpdates, widgetTaskHandler } from './src/widget/widget.tsx';

registerWidgetTaskHandler(widgetTaskHandler);
startWidgetUpdates();
