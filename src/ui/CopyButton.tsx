import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { copyText } from '../lib/copy';
import { Button } from './kit';

type Props = Omit<React.ComponentProps<typeof Button>, 'onPress' | 'icon' | 'busy'> & {
  /** What goes on the clipboard when it's tapped. */
  text: string;
};

/** A button that copies `text`, then turns into a checkmark that says "Copied" for a moment. Every copy in the app is one of these. */
export function CopyButton({ text, label, ...rest }: Props) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  return (
    <Button
      {...rest}
      label={done ? 'Copied' : label}
      accessibilityLabel={done ? 'Copied' : label}
      icon={done ? 'check' : 'copy'}
      onPress={async () => {
        if (!(await copyText(text))) return;
        if (Platform.OS === 'ios') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setDone(true);
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(() => setDone(false), 2000);
      }}
    />
  );
}
