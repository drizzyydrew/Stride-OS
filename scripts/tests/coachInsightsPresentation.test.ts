import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import type { CoachingOutput, CoachInsight } from '../../src/types/coaching';

type Element = { type: string; props: Record<string, any> };
const jsx = (type: string, props: Record<string, any>): Element => ({ type, props });

function loadComponent(name: string, mocks: Record<string, unknown> = {}) {
  const exports: Record<string, any> = {};
  const imports: Record<string, unknown> = {
    'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-native': { View: 'View', Text: 'Text', Pressable: 'Pressable', ActivityIndicator: 'ActivityIndicator', StyleSheet: { create: (styles: unknown) => styles } },
    '../../theme': { useColors: () => ({}), spacing: {} },
    '../ui/Card': 'Card',
    './InsightDisclosure': 'InsightDisclosure',
    './CoachInsightCard': 'CoachInsightCard',
    './RaceReadinessCard': 'RaceReadinessCard',
    './WeeklyCoachCard': 'WeeklyCoachCard',
    ...mocks,
  };
  const source = readFileSync(`src/components/coaching/${name}.tsx`, 'utf8');
  runInNewContext(ts.transpileModule(source, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText, { exports, require: (id: string) => {
    assert.ok(id in imports, id);
    return imports[id];
  } });
  return exports.default;
}

function nodes(tree: unknown, descend = true): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(child => nodes(child, descend));
  if (!tree || typeof tree !== 'object' || !('props' in tree)) return [];
  const element = tree as Element;
  if (!descend && element.type === 'InsightDisclosure') return [element];
  return [element, ...nodes(element.props.children, descend)];
}

const text = (tree: unknown, descend = true) =>
  nodes(tree, descend).filter(element => element.type === 'Text')
    .flatMap(element => element.props.children).filter(value => typeof value !== 'object').join(' ');

const insight = (id: string, severity: CoachInsight['severity']): CoachInsight => ({
  id, severity, category: 'adherence', priority: 5, confidence: 50,
  title: `Title ${id}`, body: `Body ${id}`, why: `Reason ${id}`, action: `Action ${id}`,
});
const urgent = insight('urgent', 'warning');
const notes = [insight('one', 'positive'), insight('two', 'info'), urgent, insight('three', 'caution'), insight('four', 'info'), insight('five', 'info')];
const coaching: CoachingOutput = {
  allInsights: notes,
  todayInsights: [urgent, notes[0]],
  weeklySummary: { weekNumber: 2, grade: 'B', headline: 'Building consistency', observations: [], nextWeekFocus: 'Keep up your routine', topInsight: urgent },
  raceReadiness: {
    overallScore: 60, label: 'needs_work', confidence: 47,
    dimensions: { aerobicBase: 45, speedWork: 79, recovery: 67, consistency: 50, peaking: 61 },
    planProgress: { completed: 1, due: 2, planned: 4 }, summary: 'Race estimate', keyInsights: ['Coach note'],
  },
};

test('Insights promotes one urgent action and keeps every other note accessible in More', () => {
  const render = loadComponent('CoachInsightsCard');
  const page = render({ coaching, targetRaceName: 'Bend 10K', historyWeekCount: 2, historyStatus: 'ready' });
  const visible = nodes(page, false);
  assert.equal(visible[1].type, 'RaceReadinessCard');
  assert.match(text(page, false), /Title urgent.*Action urgent/);
  assert.doesNotMatch(text(page, false), /Body urgent|Reason urgent|Action one/);
  assert.equal(visible.find(element => element.props.title === 'Weekly review')?.props.detail, '1 of 4 planned sessions complete');
  const more = visible.find(element => element.props.title === 'More coach insights');
  assert.deepEqual(nodes(more).filter(element => element.type === 'CoachInsightCard').map(element => element.props.insight.id),
    ['one', 'two', 'three', 'four', 'five']);

  const noRace = render({ coaching, targetRaceName: null, historyWeekCount: 2, historyStatus: 'ready' });
  assert.equal(nodes(noRace).some(element => element.type === 'RaceReadinessCard'), false);
  const loading = render({ coaching, targetRaceName: 'Bend 10K', historyWeekCount: 2, historyStatus: 'loading' });
  assert.equal(nodes(loading).some(element => element.type === 'RaceReadinessCard'), false);
  assert.match(text(loading), /Reading workout history/);
});

test('Race readiness omits an unsupported score and explains limited history and the due-session proportion', () => {
  const render = loadComponent('RaceReadinessCard');
  const props = { readiness: coaching.raceReadiness, raceName: 'Bend 10K' };
  const empty = render({ ...props, historyWeekCount: 0 });
  assert.match(text(empty), /Building your estimate.*Log a run/);
  assert.doesNotMatch(text(empty), /60|confidence/);
  const early = render({ ...props, historyWeekCount: 1 });
  assert.match(text(early, false), /Early estimate.*Limited running history/);
  const ready = render({ ...props, historyWeekCount: 2 });
  assert.match(text(ready, false), /Needs work.*47% confidence/);
  assert.doesNotMatch(text(ready, false), /Aerobic base|Consistency/);
  assert.match(text(ready), /Consistency.*50 \/ 100.*1 of 2 due sessions complete this week/);
});

test('Insight disclosure exposes its expanded state and uses the existing animation wrapper', () => {
  let open = false;
  const render = loadComponent('InsightDisclosure', {
    react: { useState: () => [open, (update: (previous: boolean) => boolean) => { open = update(open); }] },
    '@expo/vector-icons': { Ionicons: 'Ionicons' },
    '../ui/DisclosureBody': 'DisclosureBody',
  });
  const props = { title: 'Weekly review', children: 'Review details' };
  const before = nodes(render(props));
  const button = before.find(element => element.type === 'Pressable')!;
  assert.equal(button.props.accessibilityRole, 'button');
  assert.equal(button.props.accessibilityState.expanded, false);
  assert.equal(before.find(element => element.type === 'DisclosureBody')?.props.open, false);
  button.props.onPress();
  const after = nodes(render(props));
  assert.equal(after.find(element => element.type === 'Pressable')?.props.accessibilityState.expanded, true);
  assert.equal(after.find(element => element.type === 'DisclosureBody')?.props.open, true);
});
