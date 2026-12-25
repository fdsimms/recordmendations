/** Who's in a club: a row each, opening their profile, with what you can do about them behind one "...". */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { Group, Person } from '../../shared/types';
import { del, messageOf, put } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { useMe } from '../lib/session';
import { invalidate } from '../lib/useApi';
import { Avatar, Badge, Card, Divider, Row, Section, T } from '../ui/kit';
import { type MenuEntry, MoreMenu } from '../ui/Menu';
import { ReportSheet } from '../ui/Moderation';
import { space, useColors } from '../ui/theme';
import { Touch } from '../ui/Touch';

/** `adminNames` is the admins' names in a sentence, for the line under the list. */
export function ClubMembers({ g, admin, adminNames }: { g: Group; admin: boolean; adminNames: string }) {
  const me = useMe();
  const c = useColors();
  const [reporting, setReporting] = useState<Person | null>(null);
  // Whose row has a change on its way, which shows in place of their menu.
  const [changing, setChanging] = useState<string | null>(null);

  const setAdmin = async (m: Person, value: boolean) => {
    if (value && !(await confirm(`Make ${m.name} an admin?`, `They'll be able to change how ${g.name} works, rename it, make new invite links, remove people and choose admins.`, 'Make admin'))) return;
    setChanging(m.id);
    try {
      await put(`/groups/${g.id}/admins/${m.id}`, { admin: value });
      invalidate();
    } catch (e) {
      notify("Couldn't change who's an admin", messageOf(e));
    } finally {
      setChanging(null);
    }
  };
  const remove = async (m: Person) => {
    if (!(await confirm(`Remove ${m.name}?`, `They stop getting albums from ${g.name}. What they already got stays on their shelf. The club's current invite link stops working, and there will be a new one to share.`, 'Remove'))) return;
    setChanging(m.id);
    try {
      await del(`/groups/${g.id}/members/${m.id}`);
      invalidate();
    } catch (e) {
      notify("Couldn't remove them", messageOf(e));
    } finally {
      setChanging(null);
    }
  };

  const entries = (m: Person): MenuEntry[] => {
    const isAdmin = g.admins.includes(m.id);
    // A club always has an admin, so the only one can't step down.
    if (m.id === me.id) return isAdmin && g.admins.length > 1 ? [{ label: 'Stop being an admin', onPress: () => void setAdmin(m, false) }] : [];
    const report: MenuEntry = { label: 'Report or block', onPress: () => setReporting(m) };
    if (!admin) return [report];
    return [
      { label: isAdmin ? 'Remove as admin' : 'Make admin', onPress: () => void setAdmin(m, !isAdmin) },
      report,
      { label: `Remove from ${g.name}`, danger: true, apart: true, onPress: () => void remove(m) },
    ];
  };

  return (
    <Section title={`${g.members.length} ${g.members.length === 1 ? 'person' : 'people'}`}>
      <Card style={{ gap: space.md }}>
        {g.members.map((m, i) => {
          const isAdmin = g.admins.includes(m.id);
          const menu = entries(m);
          return (
            <View key={m.id} style={{ gap: space.md }}>
              {i > 0 ? <Divider /> : null}
              <Row>
                <Touch
                  onPress={() => router.push(`/person/${m.id}`)}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.name}${m.id === me.id ? ' (you)' : ''}${isAdmin ? ', admin' : ''}. Open profile.`}
                  style={({ pressed }) => ({ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}
                >
                  <Avatar name={m.name} look={m.avatar} size={32} />
                  <T style={{ flexShrink: 1 }} numberOfLines={1}>
                    {m.name}
                    {m.id === me.id ? ' (you)' : ''}
                  </T>
                  {isAdmin ? <Badge label="Admin" /> : null}
                </Touch>
                {/* As big as the menu's button, so the row stays as it was. */}
                {changing === m.id ? <ActivityIndicator size="small" color={c.inkSoft} style={{ width: 34, height: 34 }} /> : menu.length ? <MoreMenu label={`More for ${m.id === me.id ? 'you' : m.name}`} entries={menu} /> : null}
              </Row>
            </View>
          );
        })}
      </Card>
      {admin && g.admins.length === 1 ? null : (
        <T v="small" soft>
          {admin ? `The admins are ${adminNames}.` : `${adminNames.charAt(0).toUpperCase()}${adminNames.slice(1)} ${g.admins.length === 1 ? 'is the admin' : 'are the admins'}: they can change how the club works, rename it and invite with a new link.`}
        </T>
      )}
      {reporting ? <ReportSheet target={{ kind: 'person', id: reporting.id }} who={reporting} onClose={() => setReporting(null)} /> : null}
    </Section>
  );
}
