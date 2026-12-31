import {
  BricolageGrotesque_600SemiBold,
  BricolageGrotesque_700Bold,
  BricolageGrotesque_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/bricolage-grotesque';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PlayerProvider } from '../lib/player';
import { useListeningSync } from '../lib/listeningSync';
import { UpNextEngine } from '../lib/upNext';
import { registerForPush, useNotificationTaps } from '../lib/push';
import { SessionProvider, useSession } from '../lib/session';
import { PageStatusBar, PageTheme } from '../ui/AlbumTheme';
import { PlayedMarker } from '../ui/PlayedMarker';
import { AppearanceProvider, useScheme } from '../ui/appearance';
import { CloseButton, pushedPage } from '../ui/CloseButton';
import { ConfirmHost } from '../ui/ConfirmDialog';
import { PlayerBars } from '../ui/PlayerBars';
import { ToastHost } from '../ui/Toast';
import { FlightHost } from '../ui/wrap/Flight';
import { font, useColors } from '../ui/theme';

void SplashScreen.preventAutoHideAsync();

/**
 * The root: fonts, who's signed in, and the stack. Signed out, only sign-in is reachable; signed in
 * but not set up, only the welcome screen; after that, the tabs and everything pushed over them.
 * The sign-in link and invite links work in any state.
 */
function RootStack() {
  const { status, me } = useSession();
  const c = useColors();
  const signedIn = status === 'signedIn' && !!me;
  const ready = signedIn && !me.needsSetup;
  useNotificationTaps(ready);
  useListeningSync(ready, !!me?.shareListening);
  // Each launch, a phone that already allowed notifications sends its token again (a new install or
  // a sign-in on another phone gets one this way). Never asks: the welcome screen and You do that.
  useEffect(() => {
    if (ready) void registerForPush(false);
  }, [ready]);
  useEffect(() => {
    if (status !== 'loading') void SplashScreen.hideAsync();
  }, [status]);
  if (status === 'loading') return null;
  return (
    <Stack
      screenOptions={{
        headerTintColor: c.ink,
        headerTitleStyle: { fontFamily: font.heading, color: c.ink },
        headerStyle: { backgroundColor: c.bg },
        headerShadowVisible: false,
        // On the web a title sits right after the back arrow and reads as its label; iOS centers already.
        headerTitleAlign: 'center',
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: c.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="sign-in" options={{ headerShown: false, title: 'Sign in' }} />
      </Stack.Protected>
      <Stack.Protected guard={signedIn && !!me?.needsSetup}>
        <Stack.Screen name="welcome" options={{ headerShown: false, title: 'Welcome' }} />
      </Stack.Protected>
      <Stack.Protected guard={ready}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false, title: 'Back' }} />
        <Stack.Screen name="rec/[id]" options={{ headerShown: false, title: '' }} />
        <Stack.Screen name="play/[id]" options={{ presentation: 'fullScreenModal', headerShown: false, title: 'Player' }} />
        <Stack.Screen name="up-next" options={{ presentation: 'modal', headerShown: false, title: 'Up next' }} />
        <Stack.Screen name="compose" options={{ presentation: 'modal', title: 'New recordmendation', headerLeft: CloseButton }} />
        <Stack.Screen name="group/[id]" options={pushedPage({ title: 'Club' })} />
        <Stack.Screen name="person/[id]" options={pushedPage({ title: '' })} />
        <Stack.Screen name="invite-sheet/[id]" options={pushedPage({ title: 'Print an invite' })} />
        <Stack.Screen name="group-new" options={{ presentation: 'modal', title: 'Start a club', headerLeft: CloseButton }} />
      </Stack.Protected>
      <Stack.Screen name="signin" options={{ headerShown: false, title: 'Signing in' }} />
      <Stack.Screen name="join/[code]" options={{ title: 'Join a club' }} />
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AppearanceProvider>
      <ThemedRoot />
    </AppearanceProvider>
  );
}

/** Everything under the person's light or dark choice (AppearanceProvider), which the colors read. */
function ThemedRoot() {
  const [fontsLoaded] = useFonts({
    BricolageGrotesque_600SemiBold,
    BricolageGrotesque_700Bold,
    BricolageGrotesque_800ExtraBold,
    [font.mark]: require('../../assets/fonts/BricolageRecords-Big.ttf'),
    [font.condensed]: require('../../assets/fonts/BricolageRecords-Mid.ttf'),
    [font.note]: require('../../assets/fonts/BricolageRecords-Note.ttf'),
  });
  const dark = useScheme() === 'dark';
  const c = useColors();
  const base = dark ? DarkTheme : DefaultTheme;
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <ThemeProvider value={{ ...base, colors: { ...base.colors, primary: c.accent, background: c.bg, card: c.bg, text: c.ink, border: c.border } }}>
        <SessionProvider>
          <PlayerProvider>
            <UpNextEngine />
            <PlayedMarker />
            <PageStatusBar fallback={dark ? 'light' : 'dark'} />
            <RootStack />
            <PageTheme>
              <PlayerBars />
            </PageTheme>
            <FlightHost />
            <ToastHost />
          </PlayerProvider>
        </SessionProvider>
        {Platform.OS === 'web' ? <ConfirmHost /> : null}
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
