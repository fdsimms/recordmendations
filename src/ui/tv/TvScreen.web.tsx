/** The TV's picture on the web: our page with YouTube's player on it (public/tv.html) in a frame. The phone's is TvScreen.tsx. */
import React, { useEffect, useImperativeHandle, useRef } from 'react';
import { readTv, tvPage } from '../../../shared/tv';
import type { Remote, TvScreenProps } from './TvScreen';

export function TvScreen({ ref, video, from, title, onSays }: TvScreenProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const says = useRef(onSays);
  says.current = onSays;
  useImperativeHandle(ref, () => {
    const page = () => (frame.current?.contentWindow as (Window & { tv?: Remote }) | null | undefined)?.tv;
    return { play: () => page()?.play(), pause: () => page()?.pause(), seek: (t, done) => page()?.seek(t, done) };
  }, []);
  useEffect(() => {
    const hear = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      const said = readTv(e.data);
      if (said) says.current(said);
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, []);
  return React.createElement('iframe', {
    ref: frame,
    src: tvPage('/', video, from),
    title,
    allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture',
    allowFullScreen: true,
    style: { border: 0, width: '100%', height: '100%', display: 'block' },
  });
}
