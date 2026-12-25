import { Image } from 'expo-image';
import React from 'react';
import { Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { artworkAt } from '../../shared/links';
import { IconButton } from './kit';
import { space, useColors } from './theme';

const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
const DRAG_TO_CLOSE = 120;

/**
 * An album cover full screen over a dark backdrop. Pinch to zoom, drag to look around once zoomed,
 * double-tap to zoom in and out, and drag down (or tap the backdrop, the close button, or press
 * Escape or Back) to close. The picture is asked for at a larger size than the cover on the page,
 * so zooming in stays sharp.
 */
export function ArtLightbox({ uri, wide, onClose }: { uri: string | null; wide?: boolean; onClose: () => void }) {
  const c = useColors();
  const { width, height } = useWindowDimensions();
  const w = Math.min(width, wide ? width : height * 0.8);
  const h = wide ? (w * 9) / 16 : w;
  const src = artworkAt(uri, 1400) ?? uri;

  const scale = useSharedValue(1);
  const startScale = useSharedValue(1);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);

  // How far the picture may be dragged at the current zoom before its edge passes the screen's.
  const limit = (size: number, s: number) => {
    'worklet';
    return Math.max(0, (size * s - size) / 2);
  };
  const settle = () => {
    'worklet';
    const s = Math.min(MAX_ZOOM, Math.max(1, scale.value));
    scale.value = withSpring(s);
    x.value = withSpring(Math.min(limit(w, s), Math.max(-limit(w, s), x.value)));
    y.value = withSpring(Math.min(limit(h, s), Math.max(-limit(h, s), y.value)));
  };

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.value = scale.value;
    })
    .onUpdate((e) => {
      scale.value = startScale.value * e.scale;
    })
    .onEnd(settle);

  const pan = Gesture.Pan()
    .onStart(() => {
      startX.value = x.value;
      startY.value = y.value;
    })
    .onUpdate((e) => {
      x.value = startX.value + e.translationX;
      y.value = startY.value + e.translationY;
    })
    .onEnd((e) => {
      if (scale.value <= 1.01) {
        if (e.translationY > DRAG_TO_CLOSE) {
          runOnJS(onClose)();
          return;
        }
        x.value = withSpring(0);
        y.value = withSpring(0);
        return;
      }
      settle();
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      const zoomedIn = scale.value > 1.01;
      scale.value = withTiming(zoomedIn ? 1 : DOUBLE_TAP_ZOOM, { duration: 220 });
      x.value = withTiming(0, { duration: 220 });
      y.value = withTiming(0, { duration: 220 });
    });

  const picture = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }],
  }));
  // The backdrop fades as the picture is dragged down to close.
  const backdrop = useAnimatedStyle(() => ({
    opacity: scale.value > 1.01 ? 1 : Math.max(0.4, 1 - Math.max(0, y.value) / 400),
  }));

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {/* A modal is its own window, so it needs its own root for the gestures. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: c.lightbox }, backdrop]}>
          <Pressable accessibilityLabel="Close" onPress={onClose} style={StyleSheet.absoluteFill} />
        </Animated.View>
        <View pointerEvents="box-none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <GestureDetector gesture={Gesture.Simultaneous(pinch, pan, doubleTap)}>
            <Animated.View style={[{ width: w, height: h }, picture]}>
              <Image
                source={src ? { uri: src } : undefined}
                style={{ width: w, height: h }}
                contentFit="contain"
                // The size a cover is first drawn at, usually on the phone already, until the large one is here.
                placeholder={uri ? { uri: artworkAt(uri, 600) ?? uri } : undefined}
                placeholderContentFit="contain"
                transition={200}
                accessibilityLabel="Album cover, full size"
                accessibilityIgnoresInvertColors
              />
            </Animated.View>
          </GestureDetector>
        </View>
        <View pointerEvents="box-none" style={{ position: 'absolute', top: space.xl * 2, right: space.lg }}>
          <IconButton icon="close" label="Close" onPress={onClose} color={c.onLightbox} size={26} />
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}
