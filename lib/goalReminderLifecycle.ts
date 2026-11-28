/**
 * Goal reminders belong to a goal, not to a perpetual calendar alarm.
 * This module only touches notification IDs owned by a goal (stored IDs or
 * request.content.data.goalId). It never clears timers, TODAY check-ins or
 * another goal's reminders, and never guesses ownership from a title.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { supabase } from './supabase';

const SCHEDULE_PREFIX = 'goal-schedule-';

export type ReminderCleanupResult = { cancelled: number; failed: number };

function goalIdFromNotification(data: Record<string, unknown> | undefined): string | null {
  if (!data || typeof data.goalId !== 'string' || !data.goalId) return null;
  if (data.goaldinTimer === true) return null;
  const source = data.source;
  if (source != null && source !== 'goal-schedule') return null;
  if (data.timerId || data.actionId || data.milestoneId) return null;
  // Legacy goal reminders without a source are safe only when they carry a goalId.
  return data.goalId;
}

/** Call only after a goal is confirmed completed, archived or deleted. */
export async function cancelGoalReminders(goalId: string): Promise<ReminderCleanupResult> {
  const result: ReminderCleanupResult = { cancelled: 0, failed: 0 };
  if (!goalId) return result;

  const key = `${SCHEDULE_PREFIX}${goalId}`;
  let stored: Record<string, any> | null = null;
  const toCancel = new Set<string>();

  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        stored = parsed;
        if (Array.isArray(parsed.notificationIds)) {
          for (const id of parsed.notificationIds) {
            if (typeof id === 'string' && id) toCancel.add(id);
          }
        }
      }
    }
  } catch (error) {
    console.warn('Could not read saved goal reminder IDs:', error);
  }

  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const notification of scheduled) {
      if (goalIdFromNotification(notification.content.data as Record<string, unknown> | undefined) === goalId) {
        toCancel.add(notification.identifier);
      }
    }
  } catch (error) {
    console.warn('Could not inspect pending goal reminders:', error);
    result.failed += 1;
  }

  const failedIds = new Set<string>();
  for (const identifier of toCancel) {
    try {
      await Notifications.cancelScheduledNotificationAsync(identifier);
      result.cancelled += 1;
    } catch (error) {
      failedIds.add(identifier);
      result.failed += 1;
      console.warn('Could not cancel goal reminder:', identifier, error);
    }
  }

  // Preserve the original WHEN choices in case the user chooses to restart
  // the practice; only forget IDs for notifications successfully cancelled.
  if (stored) {
    try {
      await AsyncStorage.setItem(key, JSON.stringify({
        ...stored,
        notificationIds: Array.from(failedIds),
      }));
    } catch (error) {
      result.failed += 1;
      console.warn('Could not update goal reminder cache:', error);
    }
  }

  // Clear only already-visible banners from this goal. Do not clear all app
  // notifications: someone may be in an active workout or need a daily check-in.
  try {
    const presented = await Notifications.getPresentedNotificationsAsync();
    for (const notification of presented) {
      if (goalIdFromNotification(notification.request.content.data as Record<string, unknown> | undefined) === goalId) {
        await Notifications.dismissNotificationAsync(notification.request.identifier);
      }
    }
  } catch (error) {
    // Clearing old banners is a courtesy, not a blocker for future cancellation.
    console.warn('Could not dismiss a previously delivered goal reminder:', error);
  }

  return result;
}

let reconciling = false;
/**
 * Reconcile reminders on app startup/foreground, including goals completed on
 * another device. Only cancel when the server confirms the goal is inactive.
 * Never cancel untagged legacy notifications by guessing from goal titles.
 */
export async function reconcileInactiveGoalReminders(): Promise<void> {
  if (reconciling) return;
  reconciling = true;
  try {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) return;

    const pending = await Notifications.getAllScheduledNotificationsAsync();
    const taggedGoalIds = pending
      .map((n) => goalIdFromNotification(n.content.data as Record<string, unknown> | undefined))
      .filter((id): id is string => !!id);
    const keys = await AsyncStorage.getAllKeys();
    const savedGoalIds = keys.filter((key) => key.startsWith(SCHEDULE_PREFIX))
      .map((key) => key.slice(SCHEDULE_PREFIX.length));
    const goalIds = [...new Set([...taggedGoalIds, ...savedGoalIds])];
    if (!goalIds.length) return;

    // Chunk IDs to avoid large query URLs on users with many archived goals.
    for (let offset = 0; offset < goalIds.length; offset += 40) {
      const batch = goalIds.slice(offset, offset + 40);
      const { data: goals, error } = await supabase.from('goals')
        .select('id,status,completed_at,archived_at')
        .eq('user_id', auth.user.id)
        .in('id', batch);
      if (error) {
        console.warn('Could not verify goal status for reminder cleanup:', error.message);
        continue;
      }
      for (const goal of goals ?? []) {
        if (goal.status !== 'active' || goal.completed_at || goal.archived_at) {
          await cancelGoalReminders(String(goal.id));
        }
      }
    }
  } catch (error) {
    console.warn('Goal reminder reconciliation was skipped:', error);
  } finally {
    reconciling = false;
  }
}
