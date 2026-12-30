// Settings → Appearance → App icon (Android; Ink & Echo parity, 28 Dec): the launcher icon in another
// colour. Each is an activity-alias in AndroidManifest.xml; InkwellPlayer.setAppIcon turns one on.
import { useEffect, useState } from 'preact/hooks';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { toast } from './common.jsx';

const Native = registerPlugin('InkwellPlayer');
const ICONS = [["classic", "Classic"], ["light", "Light"], ["sunset", "Sunset"]];
// Off for now (30 Dec): switching icons needs the launcher on aliases, and moving it there made launchers
// drop the home-screen icon on update. The icons and picker are kept for later.
export const canPickIcon = () => false;

export function AppIconPicker() {
  const [on, setOn] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    Native.getAppIcon()
      .then((r) => setOn(r?.icon || 'classic'))
      .catch(() => setOn('classic'));
  }, []);
  const pick = async (k) => {
    if (busy || k === on) return;
    setBusy(true);
    try {
      await Native.setAppIcon({ icon: k });
      setOn(k);
      toast('Icon changed — it can take a few seconds to show; re-add it to your home screen if it disappeared there');
    } catch (e) {
      toast(`Couldn't change the icon: ${e.message || e}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div class="set-row app-icons">
      <div>
        <b>App icon</b>
        <small>The icon on your home screen and in the app drawer</small>
      </div>
      <div class="app-icon-list">
        {ICONS.map(([k, label]) => (
          <button class={'app-icon-opt' + (on === k ? ' active' : '')} disabled={busy} onClick={() => pick(k)} aria-pressed={on === k} aria-label={`${label} icon`}>
            <img src={`app-icons/${k}.png`} alt="" width="52" height="52" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
