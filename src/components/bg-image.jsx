import { useImage, useSharp } from '../lib/image.js';

export function BgImage({ url, sharp }) {
  const { src } = useImage(url);
  const hi = useSharp(sharp && sharp !== url ? sharp : '');
  return hi || src ? <img src={hi || src} alt="" /> : null;
}
