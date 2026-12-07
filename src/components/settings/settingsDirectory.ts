import type { Href } from 'expo-router';

export const SETTINGS_TOPICS = [
  { id: 'privacy', title: 'Account privacy' },
  { id: 'account-actions', title: 'Account actions' },
  { id: 'training-plan', title: 'Training plan' },
  { id: 'history', title: 'Training history' },
  { id: 'apple-health', title: 'Apple Health' },
  { id: 'location', title: 'Location & GPS' },
  { id: 'backup', title: 'Data & backup' },
  { id: 'watch', title: 'Watch diagnostics' },
  { id: 'notifications', title: 'Notifications' },
  { id: 'ai-sharing', title: 'AI Coach data sharing' },
  { id: 'app-analytics', title: 'App analytics' },
] as const;

type Topic = typeof SETTINGS_TOPICS[number]['id'];

type SettingsEntry = {
  title: string;
  aliases: string;
  href: Href;
  developerOnly?: boolean;
  requiresBilling?: boolean;
};

function detail(id: Topic, aliases: string, developerOnly = false): SettingsEntry {
  return {
    title: SETTINGS_TOPICS.find(item => item.id === id)!.title,
    aliases,
    href: { pathname: '/(tabs)/settings/details', params: { topic: id } },
    developerOnly,
  };
}

export const SETTINGS_GROUPS: { title: string; entries: SettingsEntry[] }[] = [
  {
    title: 'Account',
    entries: [
      { title: 'Profile', aliases: 'name username photo measurements training availability', href: '/(tabs)/settings/profile' },
      { title: 'Membership', aliases: 'subscription billing pro upgrade restore purchases', href: '/(tabs)/settings/membership', requiresBilling: true },
      detail('privacy', 'delete account privacy policy terms contact support'),
      detail('account-actions', 'sign out log out switch accounts reset plan'),
    ],
  },
  {
    title: 'Training',
    entries: [
      detail('training-plan', 'goals goal archive schedule program start date races marathon'),
      detail('history', 'activity log workouts history weekly muscle work sets volume'),
      { title: 'Voice coaching', aliases: 'audio coach cues splits pace voice playback sound', href: '/(tabs)/settings/voice-coaching' },
      { title: 'Workout controls', aliases: 'workout intelligence live activities lock screen auto pause activity detection treadmill', href: '/(tabs)/settings/workout-intelligence' },
    ],
  },
  {
    title: 'Devices & Data',
    entries: [
      detail('apple-health', 'healthkit health sync heart rate hrv sleep permissions apple watch'),
      detail('location', 'route tracking map permission'),
      detail('backup', 'restore import apple health workouts cloud export'),
      detail('ai-sharing', 'privacy ai trainer coach consent'),
      detail('app-analytics', 'analytics diagnostics privacy crash reports'),
      detail('watch', 'apple watch sync connection troubleshooting', true),
    ],
  },
  {
    title: 'Preferences',
    entries: [
      { title: 'Appearance', aliases: 'theme light dark display units imperial metric miles kilometers mi lb km kg experience mode detail level simple balanced detailed data rich', href: '/(tabs)/settings/appearance' },
      detail('notifications', 'workout reminders readiness check in alerts time days'),
    ],
  },
  {
    title: 'Help',
    entries: [
      { title: 'Feature tours', aliases: 'learn tips walkthrough tutorials', href: '/(tabs)/settings/feature-tours' },
      { title: 'Training definitions', aliases: 'glossary terms zone 2 strides', href: '/(tabs)/settings/training-definitions' },
      { title: 'Strength calculators', aliases: 'weight load reps one rep max 1rm percentage', href: '/(tabs)/settings/strength-calculators' },
    ],
  },
];

function normalizeSearch(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function getSettingsGroups(query: string, { includeDeveloper, billingConfigured }: { includeDeveloper: boolean; billingConfigured: boolean }) {
  const terms = normalizeSearch(query).split(' ').filter(Boolean);
  return SETTINGS_GROUPS.map(group => ({
    title: group.title,
    entries: group.entries.filter(entry => {
      if (entry.developerOnly && !includeDeveloper) return false;
      if (entry.requiresBilling && !billingConfigured) return false;
      const searchable = normalizeSearch(`${entry.title} ${entry.aliases} ${group.title}`);
      return terms.every(term => searchable.includes(term));
    }),
  })).filter(group => group.entries.length > 0);
}
