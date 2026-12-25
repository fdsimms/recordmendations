/** Settings: your name, where you listen, when your album arrives, notifications, your groups, and your account. */
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { PODCAST_SERVICE_NAMES, PODCAST_SERVICES, SERVICE_NAMES, SERVICES } from '../../shared/links';
import type { Group, Me } from '../../shared/types';
import { hourLabel } from '../../shared/day';
import { del, messageOf } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { pushCopy, pushPermission, pushSupported, registerForPush } from '../lib/push';
import { useMe, useSession } from '../lib/session';
import { useApi } from '../lib/useApi';
import { useBusy } from '../lib/useBusy';
import { AboutLinks } from './AboutLinks';
import { AppleMusicSettings } from './AppleMusicSettings';
import { AvatarPicker } from './AvatarPicker';
import { TranscriptSettings } from './TranscriptSettings';
import { BlockedPeople } from './BlockedPeople';
import { Avatar, Button, Card, Columns, Divider, Field, ListRow, Screen, Section, T, Toggle } from '../ui/kit';
import { ClubTile } from '../ui/ClubTile';
import { accountCorner } from '../ui/AccountMenu';
import { PickerRow } from '../ui/PickerRow';
import { ALL_HOURS } from '../ui/HourChoice';
import { useAppearance, type AppearanceChoice } from '../ui/appearance';
import { space, useIsWide } from '../ui/theme';
import { JoinWithCodeButton } from './Join';
import { ClubRowsSkeleton } from './Skeletons';
import { SignOutOthersButton } from './SignOutOthersButton';
import { StatusKeyCard } from './StatusKeyCard';

export function SettingsScreen() {
  const me = useMe();
  const { updateMe, signOut, forget } = useSession();
  const { data: groups, error: groupsError } = useApi<Group[]>('/groups');
  const appearance = useAppearance();
  const wide = useIsWide();
  const [name, setName] = useState(me.name);
  const [pickingAvatar, setPickingAvatar] = useState(false);
  const [signingOut, runSignOut] = useBusy();
  const [deleting, runDelete] = useBusy();
  const [turningOn, runTurnOn] = useBusy();
  const [permission, setPermission] = useState<'granted' | 'denied' | 'undetermined'>('undetermined');
  useEffect(() => {
    void pushPermission().then(setPermission);
  }, []);

  const save = async (changes: Partial<Me>) => {
    try {
      await updateMe(changes);
    } catch (e) {
      notify("Couldn't save that", messageOf(e));
    }
  };
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const you = (
    <>
      <Section title="Clubs">
        <Card style={{ gap: space.sm }}>
          {!groups && !groupsError ? <ClubRowsSkeleton /> : null}
          {groups?.map((g) => (
            <ListRow key={g.id} leading={<ClubTile name={g.name} color={g.color} size={44} />} title={g.name} subtitle={g.members.map((m) => m.name).join(', ')} onPress={() => router.push(`/group/${g.id}`)} />
          ))}
          {groups?.length || (!groups && !groupsError) ? <Divider /> : null}
          <Button label="Start a club" kind="ghost" icon="plus" onPress={() => router.push('/group-new')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
          <JoinWithCodeButton />
        </Card>
      </Section>

      <Card>
        <Pressable onPress={() => setPickingAvatar(true)} accessibilityRole="button" accessibilityLabel="Change your avatar" style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Avatar name={me.name} look={me.avatar} size={44} />
          <View style={{ flex: 1 }}>
            <T>Your avatar</T>
            <T v="small" soft>
              Choose a color and an emoji
            </T>
          </View>
        </Pressable>
        <Field
          label="Your name"
          value={name}
          onChangeText={setName}
          maxLength={40}
          onBlur={() => name.trim() && name.trim() !== me.name && void save({ name: name.trim() })}
          returnKeyType="done"
          onSubmitEditing={() => name.trim() && void save({ name: name.trim() })}
        />
      </Card>

      {pickingAvatar ? (
        <AvatarPicker
          name={me.name}
          look={me.avatar}
          onClose={() => setPickingAvatar(false)}
          onSave={async (avatar) => {
            try {
              await updateMe({ avatar });
              setPickingAvatar(false);
            } catch (e) {
              notify("Couldn't save your avatar", messageOf(e));
            }
          }}
        />
      ) : null}
    </>
  );
  const listening = (
    <>
      <Section title="Listening">
        <Card style={{ gap: space.lg }}>
          <PickerRow label="Open albums in" options={SERVICES.map((s) => ({ value: s, label: SERVICE_NAMES[s] }))} value={me.service} onChange={(service) => void save({ service })} />
          <Divider />
          <View style={{ gap: space.sm }}>
            <PickerRow label="Open podcasts in" options={PODCAST_SERVICES.map((s) => ({ value: s, label: PODCAST_SERVICE_NAMES[s] }))} value={me.podcastService} onChange={(podcastService) => void save({ podcastService })} />
            <T v="small" soft>
              Pocket Casts opens the episode when it has it. Overcast can only open the show, so you'd look for the episode in its list. Most episodes can also play right in your browser.
            </T>
          </View>
          <Divider />
          <View style={{ gap: space.sm }}>
            <PickerRow label="New picks arrive at" options={ALL_HOURS.map((h) => ({ value: h, label: hourLabel(h) }))} value={me.dropHour} onChange={(dropHour) => void save({ dropHour })} />
            <T v="small" soft>
              {me.timeZone === deviceZone ? `Your time zone: ${me.timeZone.replace(/_/g, ' ')}.` : `Set to ${me.timeZone.replace(/_/g, ' ')}, but this device is in ${deviceZone.replace(/_/g, ' ')}.`}
            </T>
            {me.timeZone !== deviceZone ? <Button label={`Use ${deviceZone.replace(/_/g, ' ')}`} kind="secondary" small onPress={() => void save({ timeZone: deviceZone })} style={{ alignSelf: 'flex-start' }} /> : null}
          </View>
          <Divider />
          <Toggle label="Wrap new picks" hint="You open each one to see what it is. Turn this off to see it right away." value={me.wrapPicks} onChange={(wrapPicks) => void save({ wrapPicks })} />
          <Divider />
          <Toggle label="Record player, tape deck and TV" hint="Press play and an album goes on a record player (with Apple Music on the iPhone), a podcast goes on a tape deck, and a YouTube video goes on a TV. Turn this off for plain buttons." value={me.recordPlayer} onChange={(recordPlayer) => void save({ recordPlayer })} />
        </Card>
      </Section>

      <AppleMusicSettings />

      <TranscriptSettings />

      <Section title="Notifications">
        <Card style={{ gap: space.lg }}>
          {pushSupported ? (
            permission === 'granted' ? (
              <>
                <Toggle label="When your album arrives" value={me.pushDrops} onChange={(pushDrops) => void save({ pushDrops })} />
                <Toggle label="Reviews and comments" hint="On albums you sent or got." value={me.pushActivity} onChange={(pushActivity) => void save({ pushActivity })} />
              </>
            ) : (
              <View style={{ gap: space.md }}>
                <T soft>{permission === 'denied' ? pushCopy.denied : 'Get a notification when your album arrives.'}</T>
                {permission === 'undetermined' ? (
                  <Button label="Turn on notifications" kind="secondary" icon="bell" busy={turningOn} onPress={() => void runTurnOn(async () => setPermission((await registerForPush(true)) ? 'granted' : await pushPermission()))} />
                ) : null}
              </View>
            )
          ) : pushCopy.installHint ? (
            <T soft>{pushCopy.installHint}</T>
          ) : null}
          <Toggle label="Remind me when it's my pick" hint="The evening before, if you have nothing lined up for whoever's next." value={me.nudges} onChange={(nudges) => void save({ nudges })} />
          <Toggle label="Email me when one arrives" hint={pushCopy.emailHint} value={me.emailDrops} onChange={(emailDrops) => void save({ emailDrops })} />
        </Card>
      </Section>

      <Section title="Appearance">
        <Card style={{ gap: space.sm }}>
          <PickerRow<AppearanceChoice>
            label="Light or dark"
            options={[
              { value: 'system', label: 'Match my device' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={appearance.choice}
            onChange={appearance.setChoice}
          />
          <T v="small" soft>
            Saved on this device only.
          </T>
        </Card>
      </Section>
    </>
  );
  // Another app reading what's due, which most people never use, so it sits near the end rather than among the everyday settings.
  const connections = (
    <Section title="Connections">
      <StatusKeyCard />
    </Section>
  );
  const account = (
    <>
      <Section title="Account">
        <View style={{ gap: space.lg }}>
          <Button label="Sign out" kind="secondary" busy={signingOut} onPress={() => void runSignOut(signOut)} />
          <SignOutOthersButton />
          <Button
            label="Delete my account"
            kind="danger"
            busy={deleting}
            onPress={async () => {
              const ok = await confirm('Delete your account?', "Your reviews, comments and the albums you sent are deleted for everyone. This can't be undone.", 'Delete');
              if (!ok) return;
              await runDelete(async () => {
                try {
                  await del('/me');
                  await forget();
                } catch (e) {
                  notify("Couldn't delete your account", messageOf(e));
                }
              });
            }}
          />
        </View>
      </Section>

      <Section title="About">
        <AboutLinks />
      </Section>
    </>
  );

  return (
    <Screen wide topInset corner={accountCorner} keyboard>
      <T v="poster">Settings</T>
      {wide ? (
        <Columns
          main={
            <>
              {listening}
              {connections}
            </>
          }
          side={
            <>
              {you}
              <BlockedPeople />
              {account}
            </>
          }
        />
      ) : (
        <>
          {you}
          {listening}
          <BlockedPeople />
          {connections}
          {account}
        </>
      )}
    </Screen>
  );
}
