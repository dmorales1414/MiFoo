import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthTextField } from '../components/auth/AuthTextField';
import { BottomNavBar } from '../components/BottomNavBar';
import { PrimaryButton, TextLink } from '../components/Buttons';
import { useAuth } from '../features/auth/AuthContext';
import { ApiError } from '../services/api';
import { displayNameError, MAX_DISPLAY_NAME, phoneError, usernameError } from '../features/auth/validation';
import {
  requestNotificationPermission,
  syncRemindersFromServer,
} from '../services/notifications';
import { styles } from '../styles/profileScreen.styles';
import { colors, layout, spacing } from '../styles/theme';
import type { Me } from '../types/auth';
import { useTheme } from '../features/theme/ThemeContext';

function initialsOf(name: string | null, fallback: string | null): string {
  const source = (name || fallback || '?').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : source.slice(0, 2);
  return letters.toUpperCase();
}

function joinedText(createdAt: string): string {
  const date = new Date(createdAt);
  if (Number.isNaN(date.getTime())) return '';
  return `Joined ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;
}

function InfoRow({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string | null }) {
  return (
    <View style={styles.row}>
      <View style={styles.rowIcon}>
        <Ionicons name={icon} size={20} color={colors.textSecondary} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {value ? <Text style={styles.rowValue}>{value}</Text> : <Text style={styles.rowEmpty}>Not set</Text>}
      </View>
    </View>
  );
}

export default function ProfileScreen() {
  const { mode, setMode } = useTheme(); // also redraws this screen when Light / Dark changes
  const { me, reloadMe, updateMe, logOut } = useAuth();
  const insets = useSafeAreaInsets();
  const navBottom = insets.bottom + layout.navBarBottomGap;

  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // If the profile was not loaded yet (slow start or offline), try again when the screen opens.
  useEffect(() => {
    if (!me) reloadMe();
  }, [me, reloadMe]);

  async function togglePush(value: boolean) {
    setNotice(null);
    let unavailable = false;
    if (value) {
      // Turning ON: the phone must allow notifications first (shows the permission pop-up).
      const permission = await requestNotificationPermission();
      if (permission === 'denied') {
        Alert.alert(
          'Notifications are blocked',
          'Allow notifications for MiFoo in your phone settings, then turn this on again.',
          [{ text: 'Not now', style: 'cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }],
        );
        return;
      }
      unavailable = permission === 'unavailable';
    }
    try {
      await updateMe({ pushNotificationsEnabled: value });
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Could not save that setting.');
      return;
    }
    // Schedule (or cancel) the reminders right away.
    await syncRemindersFromServer(value);
    if (unavailable) setNotice('Saved, but reminders need the next app build (it adds expo-notifications).');
  }

  function confirmLogOut() {
    Alert.alert('Log out?', 'You will need to log in again to see your items.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log Out', style: 'destructive', onPress: () => logOut() },
    ]);
  }

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing.lg, paddingBottom: navBottom + layout.navBarHeight + spacing.xxl },
        ]}
      >
        <View style={styles.hero}>
          {me?.avatarUrl ? (
            <Image source={{ uri: me.avatarUrl }} style={styles.avatar} accessibilityLabel="Profile picture" />
          ) : (
            <View style={[styles.avatar, styles.avatarFallback]}>
              <Text style={styles.avatarInitials}>{initialsOf(me?.displayName ?? null, me?.username ?? null)}</Text>
            </View>
          )}
          <Text style={styles.name}>{me?.displayName || me?.username || ' '}</Text>
          {me ? <Text style={styles.joined}>{joinedText(me.createdAt)}</Text> : null}
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={styles.cardTitle}>General</Text>
            {me ? (
              <Pressable
                onPress={() => setEditing(true)}
                style={styles.editButton}
                accessibilityRole="button"
                accessibilityLabel="Edit profile"
              >
                <Ionicons name="create-outline" size={18} color={colors.primaryText} />
                <Text style={styles.editLabel}>Edit</Text>
              </Pressable>
            ) : null}
          </View>
          <InfoRow icon="person-outline" label="Username" value={me?.username ?? null} />
          <InfoRow icon="mail-outline" label="Email" value={me?.email ?? null} />
          <InfoRow icon="call-outline" label="Phone" value={me?.phone ?? null} />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Display Settings</Text>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name={mode === 'dark' ? 'moon-outline' : 'sunny-outline'} size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowValue}>Theme Modes</Text>
              <Text style={styles.rowLabel}>{mode === 'dark' ? 'Dark' : 'Light'}</Text>
            </View>
            <View style={styles.swatchRow} accessibilityRole="radiogroup">
              <Pressable
                onPress={() => setMode('light')}
                style={[styles.swatch, { backgroundColor: colors.swatchLight }, mode === 'light' && styles.swatchSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: mode === 'light' }}
                accessibilityLabel="Light mode"
              />
              <Pressable
                onPress={() => setMode('dark')}
                style={[styles.swatch, { backgroundColor: colors.swatchDark }, mode === 'dark' && styles.swatchSelected]}
                accessibilityRole="radio"
                accessibilityState={{ selected: mode === 'dark' }}
                accessibilityLabel="Dark mode"
              />
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Notifications</Text>
          <View style={styles.row}>
            <View style={styles.rowIcon}>
              <Ionicons name="notifications-outline" size={20} color={colors.textSecondary} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowValue}>Push Notifications</Text>
              <Text style={styles.rowLabel}>Get reminded before food expires</Text>
            </View>
            <Switch
              value={me?.pushNotificationsEnabled === true}
              onValueChange={togglePush}
              disabled={!me}
              trackColor={{ true: colors.primary, false: colors.checkboxBorder }}
              thumbColor={colors.switchThumb}
              accessibilityLabel="Push notifications"
            />
          </View>
        </View>

        {notice ? <Text style={styles.notice}>{notice}</Text> : null}

        <Pressable onPress={confirmLogOut} style={styles.logout} accessibilityRole="button">
          <Ionicons name="log-out-outline" size={20} color={colors.onDanger} />
          <Text style={styles.logoutLabel}>Log Out</Text>
        </Pressable>
      </ScrollView>

      <BottomNavBar activeTab="profile" bottomOffset={navBottom} />

      {me ? <EditProfileSheet visible={editing} me={me} onClose={() => setEditing(false)} /> : null}
    </View>
  );
}

// ---- Edit sheet: display name, username, phone -------------------------------------------
function EditProfileSheet({ visible, me, onClose }: { visible: boolean; me: Me; onClose: () => void }) {
  const { updateMe } = useAuth();
  const [displayName, setDisplayName] = useState(me.displayName ?? '');
  const [username, setUsername] = useState(me.username ?? '');
  const [phone, setPhone] = useState(me.phone ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  // The server refused a field (inappropriate language): red under it until that text is edited.
  const [rejected, setRejected] = useState<{ field: 'displayName' | 'username'; message: string; value: string } | null>(null);

  // Start from the saved values every time the sheet opens.
  useEffect(() => {
    if (visible) {
      setDisplayName(me.displayName ?? '');
      setUsername(me.username ?? '');
      setPhone(me.phone ?? '');
      setError(null);
      setRejected(null);
      setTouched(false);
    }
  }, [visible, me]);

  const errors = {
    displayName: displayNameError(displayName),
    username: usernameError(username),
    phone: phoneError(phone),
  };
  const serverFor = (field: 'displayName' | 'username', value: string) =>
    rejected && rejected.field === field && rejected.value === value ? rejected.message : undefined;

  async function save() {
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    // Send only what changed.
    const changes: Parameters<typeof updateMe>[0] = {};
    if (displayName.trim() !== (me.displayName ?? '')) changes.displayName = displayName.trim();
    if (username.trim() !== (me.username ?? '')) changes.username = username.trim();
    if (phone.trim() !== (me.phone ?? '')) changes.phone = phone.trim();
    if (Object.keys(changes).length === 0) return onClose();

    setBusy(true);
    setError(null);
    setRejected(null);
    try {
      await updateMe(changes);
      onClose();
    } catch (e) {
      if (e instanceof ApiError && (e.field === 'displayName' || e.field === 'username')) {
        setRejected({ field: e.field, message: e.message, value: e.field === 'displayName' ? displayName : username });
      } else {
        setError(e instanceof Error ? e.message : 'Could not save your changes.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={styles.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>Edit profile</Text>
            <AuthTextField
              label="Name"
              value={displayName}
              onChangeText={setDisplayName}
              maxLength={MAX_DISPLAY_NAME}
              autoCapitalize="words"
              error={(touched ? errors.displayName : undefined) ?? serverFor('displayName', displayName)}
            />
            <AuthTextField
              label="Username"
              value={username}
              onChangeText={setUsername}
              maxLength={30}
              autoCapitalize="none"
              autoCorrect={false}
              error={(touched ? errors.username : undefined) ?? serverFor('username', username)}
            />
            <AuthTextField
              label="Phone (optional)"
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              maxLength={20}
              placeholder="(555) 123-4567"
              error={touched ? errors.phone : undefined}
            />
            {error ? <Text style={{ color: colors.dangerText, fontSize: 14 }}>{error}</Text> : null}
            <View style={styles.sheetButtons}>
              <PrimaryButton label="Save" onPress={save} loading={busy} />
              <TextLink label="Cancel" onPress={onClose} />
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
