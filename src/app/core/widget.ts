import { Capacitor, registerPlugin } from '@capacitor/core';

/** Native side: android/app/src/main/java/pl/tankopis/app/WidgetPlugin.java */
interface TankopisWidget {
  update(data: { vehicleId: string; name: string; value: string; detail: string }): Promise<void>;
  consumeRoute(): Promise<{ route?: string }>;
  addListener(event: 'route', cb: (d: { route: string }) => void): Promise<unknown>;
}

const Widget = registerPlugin<TankopisWidget>('TankopisWidget');
const enabled = () => Capacitor.getPlatform() === 'android';

/** Show this vehicle on the home screen widget. No-op outside Android. */
export function updateWidget(data: { vehicleId: string; name: string; value: string; detail: string }) {
  if (enabled()) Widget.update(data).catch(() => undefined);
}

/** Open routes tapped on the widget, on cold start and while the app runs. */
export function listenWidgetRoutes(go: (route: string) => void) {
  if (!enabled()) return;
  // Only our own in-app paths; the extra comes from our widget, but keep it strict anyway.
  const open = (r?: string) => { if (r && /^\/(vehicle\/[\w-]+(\/event\/new)?)?$/.test(r)) go(r); };
  Widget.addListener('route', d => open(d.route));
  Widget.consumeRoute().then(r => open(r.route), () => undefined);
}
