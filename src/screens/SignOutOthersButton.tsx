import React, { useState } from 'react';
import { messageOf, post } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { currentPushToken, registerForPush } from '../lib/push';
import { Button } from '../ui/kit';
import { showToast } from '../ui/Toast';

/** Settings: signs out every other phone and browser, for one that's lost or shared. This device stays signed in. */
export function SignOutOthersButton() {
  const [busy, setBusy] = useState(false);
  const signOutOthers = async () => {
    if (!(await confirm('Sign out other devices?', "Every other phone and browser has to sign in again, and stops getting notifications. You'll stay signed in here.", 'Sign out others'))) return;
    setBusy(true);
    try {
      const { others } = await post<{ others: boolean }>('/auth/signout-others', { pushToken: currentPushToken() });
      showToast({ title: others ? 'Signed out on your other devices' : "You weren't signed in anywhere else" });
      // This device's notifications go with the others' when it hadn't finished registering, so it registers again.
      void registerForPush(false);
    } catch (e) {
      notify("Couldn't sign out your other devices", messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return <Button label="Sign out other devices" kind="secondary" busy={busy} onPress={() => void signOutOthers()} />;
}
