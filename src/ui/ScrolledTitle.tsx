import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, View } from 'react-native';
import { T } from './kit';

/**
 * A screen whose page has its own big title leaves the header bare, then fills it in (the title with
 * the artist under it) once that title has scrolled away. `onScroll` goes to `Screen`; `shown` says
 * when to draw `ScrolledTitle` as the header's `headerTitle`.
 */
export function useTitleOnScroll(threshold: number) {
  const [shown, setShown] = useState(false);
  const onScroll = React.useCallback((y: number) => setShown((was) => (was === y > threshold ? was : y > threshold)), [threshold]);
  return { shown, onScroll };
}

export function ScrolledTitle({ title, subtitle, shown }: { title: string; subtitle?: string; shown: boolean }) {
  const opacity = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: shown ? 1 : 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [shown, opacity]);
  return (
    <Animated.View style={{ opacity, alignItems: 'center', maxWidth: 240 }} accessibilityElementsHidden={!shown} importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}>
      <T v="heading" numberOfLines={1} center style={{ fontSize: 17, lineHeight: 22 }}>
        {title}
      </T>
      {subtitle ? (
        <View>
          <T v="small" soft numberOfLines={1} center style={{ fontSize: 13, lineHeight: 17 }}>
            {subtitle}
          </T>
        </View>
      ) : null}
    </Animated.View>
  );
}
