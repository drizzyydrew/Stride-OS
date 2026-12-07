import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  routeOfflineBounds,
  routeOfflineButtonLabel,
  routeOfflineDeleteButtonLabel,
  routeOfflinePackName,
  routeOfflinePackOptions,
  routeOfflineStatusLabel,
} from '../../src/lib/mapboxOffline';
import type { RunRoute } from '../../src/store/routeStore';

const route: RunRoute = {
  id: 'route:with/slashes',
  name: 'Pilot Butte Loop',
  folder: 'custom',
  difficulty: 'Custom',
  distanceMiles: 4,
  elevationGainFt: 240,
  estimatedMinutes: 42,
  segments: [],
  points: [
    { latitude: 44.050, longitude: -121.310 },
    { latitude: 44.060, longitude: -121.300 },
    { latitude: 44.055, longitude: -121.320 },
  ],
};

test('Mapbox Expo config plugin is registered for native builds', () => {
  const appConfig = JSON.parse(fs.readFileSync('app.json', 'utf8')) as {
    expo?: { plugins?: unknown[] };
  };
  assert.ok(appConfig.expo?.plugins?.some(plugin => plugin === '@rnmapbox/maps'));
});

test('shared native map adapter uses Mapbox instead of Apple MapKit', () => {
  const nativeMap = fs.readFileSync('src/components/maps/MapComponents.native.tsx', 'utf8');
  const training = fs.readFileSync('app/(tabs)/training/index.tsx', 'utf8');
  const routeBuilder = fs.readFileSync('app/(tabs)/training/route-builder.tsx', 'utf8');

  assert.match(nativeMap, /@rnmapbox\/maps/);
  assert.match(nativeMap, /MapboxMapView/);
  assert.match(nativeMap, /PointAnnotation/);
  assert.match(nativeMap, /ShapeSource/);
  assert.doesNotMatch(nativeMap, /react-native-maps/);
  assert.match(training, /from '..\/..\/..\/src\/components\/maps\/MapComponents'/);
  assert.match(routeBuilder, /from '..\/..\/..\/src\/components\/maps\/MapComponents'/);
});

test('route offline pack names are deterministic and filesystem-safe', () => {
  assert.equal(routeOfflinePackName(route.id), 'strideos-route-route-with-slashes');
});

test('route offline bounds use Mapbox northeast and southwest coordinate ordering', () => {
  const bounds = routeOfflineBounds(route.points, 0.01);
  assert.deepEqual(bounds, [
    [-121.29000000000001, 44.07],
    [-121.33, 44.04],
  ]);
});

test('route offline pack options carry route metadata and outdoor style defaults', () => {
  const options = routeOfflinePackOptions(route, 123);
  assert.equal(options?.name, 'strideos-route-route-with-slashes');
  assert.equal(options?.styleURL, 'mapbox://styles/mapbox/outdoors-v11');
  assert.equal(options?.minZoom, 10);
  assert.equal(options?.maxZoom, 17);
  assert.deepEqual(options?.metadata, {
    routeId: route.id,
    routeName: route.name,
    provider: 'mapbox',
    createdAt: 123,
  });
});

test('route offline labels stay explicit for the saved-route UI', () => {
  assert.equal(routeOfflineStatusLabel(undefined), 'Offline map not saved');
  assert.equal(routeOfflineStatusLabel('ready'), 'Offline map ready');
  assert.equal(routeOfflineButtonLabel('failed'), 'Retry Offline Map');
  assert.equal(routeOfflineDeleteButtonLabel('ready'), 'Delete Offline Map');
});

test('routes tab exposes offline-map deletion and saved-route deletion controls', () => {
  const training = fs.readFileSync('app/(tabs)/training/index.tsx', 'utf8');
  assert.match(training, /deleteRouteOfflinePack/);
  assert.match(training, /removeRouteOfflineMap/);
  assert.match(training, /Delete Saved Route/);
  assert.match(training, /routeOfflineDeleteButtonLabel/);
});

test('route builder calculates paths automatically without a snap-to-path control', () => {
  const routeBuilder = fs.readFileSync('app/(tabs)/training/route-builder.tsx', 'utf8');
  assert.doesNotMatch(routeBuilder, /Snap to paths/);
  assert.match(routeBuilder, /await snapRouteToPaths\(waypoints\)/);
  assert.doesNotMatch(routeBuilder, />Direct</);
  assert.match(routeBuilder, /routeMarker/);
  assert.match(routeBuilder, /routeMarkerCore/);
  assert.match(routeBuilder, /backgroundColor: isStart \? C\.positive : isEnd \? C\.primary : C\.card/);
  assert.match(routeBuilder, /backgroundColor: '#FFFFFF'/);
  // Crisp 18-point marker with a 6-point white core.
  assert.match(routeBuilder, /routeMarker: \{\s+width: 18,\s+height: 18,/);
  assert.match(routeBuilder, /routeMarkerCore: \{\s+width: 6,\s+height: 6,/);
  assert.doesNotMatch(routeBuilder, /shadowOpacity: 0\.18/);
  // Width-relative dash units, applied to the main line only.
  assert.match(routeBuilder, /lineDashPattern=\{snapUnresolved \? \[2, 1\.5\] : undefined\}/);
  assert.doesNotMatch(routeBuilder, /routed\?\.provider === 'direct'/);
  assert.doesNotMatch(routeBuilder, /routeMarkerText/);
});

test('route editor separates two-finger camera gestures from held marker moves and reversible stats', () => {
  const map = fs.readFileSync('src/components/maps/MapComponents.native.tsx', 'utf8');
  const editor = fs.readFileSync('app/(tabs)/training/route-builder.tsx', 'utf8');
  assert.match(map, /scrollEnabled=\{!editableRoute && scrollEnabled\}/);
  assert.match(map, /Gesture\.Pan\(\)\.minPointers\(2\)\.maxPointers\(2\)/);
  assert.match(map, /numberOfPointers === 2 && \(x \|\| y\)\) scheduleOnRN\(moveCamera/);
  assert.match(map, /Gesture\.Pinch\(\)[\s\S]*?numberOfPointers !== 2[\s\S]*?scheduleOnRN\(scaleCamera/);
  assert.match(map, /MARKER_HOLD_MS = 1000/);
  assert.match(map, /activateAfterLongPress\(MARKER_HOLD_MS\)[\s\S]*?scheduleOnRN\(startDrag/);
  assert.match(map, /onTouchesDown[\s\S]*?event.numberOfTouches !== 1[\s\S]*?scheduleOnRN\(cancelDrag/);
  assert.match(map, /pointerEvents="none">\{map\}<\/View>[\s\S]*?<GestureDetector gesture=\{editor.gesture\}>\s*<View style=\{StyleSheet.absoluteFill\}/);
  const marker = map.slice(map.indexOf('export function EditableRouteMarker'), map.indexOf('export function Marker('));
  assert.doesNotMatch(marker, /GestureDetector/);
  assert.match(editor, /text: 'Move point'/);
  assert.match(editor, /Tap the map to move/);
  assert.match(editor, /waypointHistory.current.pop\(\)/);
  assert.match(editor, /editableRoute/);
  assert.match(editor, /onLift=.*impactAsync\(ImpactFeedbackStyle\.Light\)/);
  assert.match(editor, /setStatsExpanded\(expanded => !expanded\);\s+void selectionAsync\(\)/);
  assert.match(editor, /statsExpanded \? 'chevron-down' : 'chevron-up'/);
  assert.match(editor, /<DisclosureBody open=\{statsExpanded\}/);
});

test('planned and saved route lines are solid; only snap failure is dashed and labeled', () => {
  const runScreen = fs.readFileSync('app/(tabs)/training/index.tsx', 'utf8');
  const routeBuilder = fs.readFileSync('app/(tabs)/training/route-builder.tsx', 'utf8');
  assert.doesNotMatch(runScreen, /lineDashPattern/);
  assert.equal((routeBuilder.match(/lineDashPattern=/g) ?? []).length, 1);
  assert.match(routeBuilder, /Couldn’t find a route between these points\./);
  assert.match(routeBuilder, /Couldn’t calculate a route/);
});

test('native Mapbox route lines render as solid cased lines without route-dot fallback', () => {
  const nativeMap = fs.readFileSync('src/components/maps/MapComponents.native.tsx', 'utf8');
  // Layers are declared shadow -> casing -> line so the colored line is on top.
  const shadowAt = nativeMap.indexOf('-shadow-layer');
  const casingAt = nativeMap.indexOf('-casing-layer');
  const lineAt = nativeMap.indexOf('-line-layer');
  assert.ok(shadowAt > 0 && casingAt > shadowAt && lineAt > casingAt, 'layer order must be shadow, casing, line');
  // layerIndex/slot are not valid for the classic outdoors style and can
  // prevent the line from rendering at all.
  assert.doesNotMatch(nativeMap, /layerIndex=/);
  assert.doesNotMatch(nativeMap, /slot="top"/);
  assert.doesNotMatch(nativeMap, /aboveLayerID/);
  assert.match(nativeMap, /lineColor: '#FFFFFF'/);
  assert.match(nativeMap, /lineColor: 'rgba\(9, 8, 7, 0\.22\)'/);
  // Stable source id: geometry changes update in place instead of remounting.
  assert.doesNotMatch(nativeMap, /routeGeometryDigest/);
  assert.match(nativeMap, /const id = idRef\.current;/);
  // Dashing is limited to the single unresolved-path line, with butt caps.
  assert.match(nativeMap, /if \(lineDashPattern\) \{/);
  assert.match(nativeMap, /lineCap: 'butt'/);
  assert.equal((nativeMap.match(/lineDasharray/g) ?? []).length, 1);
  assert.doesNotMatch(nativeMap, /routeDotCoordinates/);
  assert.doesNotMatch(nativeMap, /MAX_ROUTE_DOT_ANNOTATIONS/);
  assert.doesNotMatch(nativeMap, /routeDotCore/);
  assert.doesNotMatch(nativeMap, /route-dot/);
});
