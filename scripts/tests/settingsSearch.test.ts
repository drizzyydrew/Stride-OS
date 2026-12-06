import assert from 'node:assert/strict';
import test from 'node:test';
import { getSettingsGroups } from '../../src/components/settings/settingsDirectory';

const available = { includeDeveloper: false, billingConfigured: true };
const entries = (query: string, options = available) => getSettingsGroups(query, options).flatMap(group => group.entries);

test('settings search finds common terms and opens the same destination as browsing', () => {
  const browse = entries('');
  for (const [query, title] of [
    ['  KM/KG ', 'Appearance'],
    ['Dark Mode', 'Appearance'],
    ['heart rate', 'Apple Health'],
    ['workout reminders', 'Notifications'],
    ['LOCK screen', 'Workout controls'],
    ['weekly sets', 'Training history'],
    ['log out', 'Account actions'],
  ]) {
    const match = entries(query).find(entry => entry.title === title);
    assert.ok(match, query);
    assert.equal(match.href, browse.find(entry => entry.title === title)?.href, query);
  }
  assert.deepEqual(entries('unmatched test words'), []);
  assert.deepEqual(entries('  '), browse);
});

test('settings search respects billing and developer availability', () => {
  assert.deepEqual(entries('membership', { ...available, billingConfigured: false }), []);
  assert.deepEqual(entries('watch diagnostics'), []);
  assert.equal(entries('watch diagnostics', { ...available, includeDeveloper: true })[0]?.title, 'Watch diagnostics');
});
