import React from 'react';
import { View } from 'react-native';
import { openLink } from '../lib/open';
import { Button } from '../ui/kit';
import { space } from '../ui/theme';

const SITE = 'https://recordmendations.com';

/** Where the terms of use, privacy policy and support page are, for Settings and the sign-in screen. */
export function AboutLinks() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.lg }}>
      <Button label="Terms of use" kind="ghost" small style={{ paddingHorizontal: 0 }} onPress={() => void openLink(`${SITE}/terms.html`)} />
      <Button label="Privacy policy" kind="ghost" small style={{ paddingHorizontal: 0 }} onPress={() => void openLink(`${SITE}/privacy.html`)} />
      <Button label="Support" kind="ghost" small style={{ paddingHorizontal: 0 }} onPress={() => void openLink(`${SITE}/support.html`)} />
    </View>
  );
}
