/** The TV's picture on the phone: our page with YouTube's player on it (public/tv.html) in a web view. The web's is TvScreen.web.tsx. */
import React, { useImperativeHandle, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { readTv, type TvSays, tvPage } from '../../../shared/tv';
import { WEB_URL } from '../../lib/links';
import { openLink } from '../../lib/open';
import { television } from '../theme';

export interface Remote {
  play: () => void;
  pause: () => void;
  /** `done` is false while a hand is still on the dial. */
  seek: (t: number, done: boolean) => void;
}

export interface TvScreenProps {
  ref: React.Ref<Remote>;
  /** YouTube's id for it. */
  video: string;
  /** The second it starts at. */
  from: number;
  title: string;
  onSays: (said: TvSays) => void;
}

export function TvScreen({ ref, video, from, title, onSays }: TvScreenProps) {
  const web = useRef<React.ComponentRef<typeof WebView>>(null);
  const page = tvPage(WEB_URL, video, from);
  // `true` at the end: a script that ends on nothing is reported as an error on iOS.
  const tell = (what: string) => web.current?.injectJavaScript(`window.tv && window.tv.${what};true;`);
  useImperativeHandle(ref, () => ({ play: () => tell('play()'), pause: () => tell('pause()'), seek: (t, done) => tell(`seek(${Number(t)},${done})`) }), []);
  return (
    <WebView
      ref={web}
      source={{ uri: page }}
      style={{ flex: 1, backgroundColor: television.bezel }}
      allowsInlineMediaPlayback
      allowsFullscreenVideo
      // The TV was just switched on, which is the tap that asked for it.
      mediaPlaybackRequiresUserAction={false}
      setSupportMultipleWindows={false}
      scrollEnabled={false}
      onMessage={(e) => {
        const said = readTv(e.nativeEvent.data);
        if (said) onSays(said);
      }}
      onError={() => onSays({ failed: 0 })}
      onHttpError={() => onSays({ failed: 0 })}
      // YouTube's own links (its name, the title) open in YouTube rather than in place of the picture.
      onShouldStartLoadWithRequest={(r) => {
        if (r.isTopFrame === false || r.url === page || !/^https?:/.test(r.url)) return true;
        void openLink(r.url);
        return false;
      }}
      accessibilityLabel={title}
    />
  );
}
