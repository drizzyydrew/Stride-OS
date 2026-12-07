import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useId,
  type ReactNode,
} from 'react';
import { PixelRatio, Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import Mapbox, {
  Camera,
  LineLayer,
  MapView as MapboxMapView,
  MarkerView,
  PointAnnotation,
  ShapeSource,
  UserLocation,
  type Camera as CameraRef,
} from '@rnmapbox/maps';
import { MAPBOX_ACCESS_TOKEN, MAPBOX_STYLE_URL, isMapboxConfigured } from '../../lib/mapboxConfig';
import type { RouteMarkerProps } from './routeEditorMapTypes';
import { createRoutePointInteractions } from './routePointInteractions';

export type LatLng = {
  latitude: number;
  longitude: number;
};

export type Region = LatLng & {
  latitudeDelta: number;
  longitudeDelta: number;
};

export type MapViewRef = {
  animateToRegion: (region: Region, duration?: number) => void;
};

type MapViewProps = {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  initialRegion?: Region;
  region?: Region;
  customMapStyle?: unknown;
  scrollEnabled?: boolean;
  editableRoute?: boolean;
  zoomEnabled?: boolean;
  rotateEnabled?: boolean;
  pitchEnabled?: boolean;
  showsUserLocation?: boolean;
  followsUserLocation?: boolean;
  showsMyLocationButton?: boolean;
  mapType?: 'standard' | 'satellite' | 'hybrid' | 'terrain' | string;
  onMapReady?: () => void;
  onPanDrag?: () => void;
  onPress?: (event: { nativeEvent: { coordinate: LatLng } }) => void;
};

type MarkerProps = {
  coordinate: LatLng;
  children?: ReactNode;
  draggable?: boolean;
  title?: string;
  description?: string;
  pinColor?: string;
  anchor?: { x: number; y: number };
  onDragEnd?: (event: { nativeEvent: { coordinate: LatLng } }) => void;
  onCalloutPress?: () => void;
};

type PolylineProps = {
  coordinates: LatLng[];
  strokeColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
};

const EDITOR_GESTURE_SETTINGS = {
  panEnabled: false,
  pinchPanEnabled: false,
  pinchZoomEnabled: false,
  doubleTapToZoomInEnabled: false,
  doubleTouchToZoomOutEnabled: false,
  quickZoomEnabled: false,
};

const RouteEditorContext = createContext<{
  register: ReturnType<typeof createRoutePointInteractions>['register'];
  liftedId: ReturnType<typeof useSharedValue<string | null>>;
  dragX: ReturnType<typeof useSharedValue<number>>;
  dragY: ReturnType<typeof useSharedValue<number>>;
} | null>(null);
const CAMERA_PIXEL_RATIO = Platform.OS === 'android' ? PixelRatio.get() : 1;
const MARKER_HOLD_MS = 1000;

if (isMapboxConfigured()) {
  void Mapbox.setAccessToken(MAPBOX_ACCESS_TOKEN);
}

function center(region: Region): [number, number] {
  return [region.longitude, region.latitude];
}

function zoomForRegion(region: Region): number {
  const delta = Math.max(region.latitudeDelta, region.longitudeDelta, 0.0001);
  return Math.max(3, Math.min(18, Math.log2(360 / delta)));
}

function styleUrlForMapType(mapType?: string): string {
  if (mapType === 'satellite' || mapType === 'hybrid') return Mapbox.StyleURL.SatelliteStreet;
  return MAPBOX_STYLE_URL;
}

function eventCoordinate(event: unknown): LatLng | null {
  const payload = event as {
    geometry?: { coordinates?: unknown };
    coordinates?: unknown;
    nativeEvent?: { payload?: string };
  };
  let coordinates = payload.geometry?.coordinates ?? payload.coordinates;
  if (!coordinates && typeof payload.nativeEvent?.payload === 'string') {
    try {
      const parsed = JSON.parse(payload.nativeEvent.payload) as { geometry?: { coordinates?: unknown } };
      coordinates = parsed.geometry?.coordinates;
    } catch {
      coordinates = undefined;
    }
  }
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;
  const [longitude, latitude] = coordinates;
  if (typeof latitude !== 'number' || typeof longitude !== 'number') return null;
  return { latitude, longitude };
}

function lineFeature(coordinates: LatLng[]) {
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: {
      type: 'LineString' as const,
      coordinates: coordinates.map(point => [point.longitude, point.latitude]),
    },
  };
}

function layerSafeId(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '-');
}

const MapView = forwardRef<MapViewRef, MapViewProps>(({
  children,
  style,
  initialRegion,
  region,
  scrollEnabled = true,
  editableRoute = false,
  zoomEnabled = true,
  rotateEnabled = true,
  pitchEnabled = true,
  showsUserLocation = false,
  followsUserLocation = false,
  mapType,
  onMapReady,
  onPanDrag,
  onPress,
}, ref) => {
  const mapRef = useRef<MapboxMapView>(null);
  const cameraRef = useRef<CameraRef>(null);
  const [cameraRegion, setCameraRegion] = useState<Region | undefined>(region ?? initialRegion);
  const initialCamera = useRef(cameraRegion && {
    centerCoordinate: center(cameraRegion),
    zoomLevel: zoomForRegion(cameraRegion),
  });
  const mapReady = useRef(false);
  const editorBounds = useRef({ width: 0, height: 0 });
  const lastPanX = useSharedValue(0);
  const lastPanY = useSharedValue(0);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    if (region) setCameraRegion(region);
  }, [region]);

  const cameraProps = useMemo(() => cameraRegion
    ? {
      centerCoordinate: center(cameraRegion),
      zoomLevel: zoomForRegion(cameraRegion),
      animationDuration: 0,
    }
    : {}, [cameraRegion]);

  const coordinateFromPoint = useCallback(async (x: number, y: number) => {
    const { width, height } = editorBounds.current;
    if (!mapReady.current || x < 0 || y < 0 || x >= width || y >= height) return null;
    const coordinates = await mapRef.current?.getCoordinateFromView([x, y]);
    return coordinates ? eventCoordinate({ coordinates }) : null;
  }, []);

  const liftedId = useSharedValue<string | null>(null);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const dragSequence = useSharedValue(0);
  const touchX = useSharedValue(0);
  const touchY = useSharedValue(0);
  const interactions = useMemo(() => createRoutePointInteractions({
    project: async coordinate => {
      if (!mapReady.current) return null;
      const point = await mapRef.current?.getPointInView([coordinate.longitude, coordinate.latitude]);
      if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
      return { x: point[0]!, y: point[1]! };
    },
    unproject: coordinateFromPoint,
    onMapTap: coordinate => onPressRef.current?.({ nativeEvent: { coordinate } }),
    showLift: id => { liftedId.value = id; },
  }), [coordinateFromPoint, liftedId]);
  useEffect(() => () => interactions.interrupt(), [interactions]);

  function onEditorLayout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    if (width === editorBounds.current.width && height === editorBounds.current.height) return;
    interactions.interrupt();
    editorBounds.current = { width, height };
  }

  useImperativeHandle(ref, () => ({
    animateToRegion(nextRegion: Region, duration = 0) {
      interactions.interrupt();
      setCameraRegion(nextRegion);
      cameraRef.current?.setCamera({
        centerCoordinate: center(nextRegion),
        zoomLevel: zoomForRegion(nextRegion),
        animationDuration: duration,
      });
    },
  }), [interactions]);

  const editor = useMemo(() => {
    const { tap, startDrag, drop, cancelDrag, interrupt } = interactions;
    function moveCamera(dx: number, dy: number) {
      if (mapReady.current) cameraRef.current?.moveBy({ x: dx * CAMERA_PIXEL_RATIO, y: dy * CAMERA_PIXEL_RATIO });
    }
    function scaleCamera(x: number, y: number, scaleFactor: number) {
      if (mapReady.current) cameraRef.current?.scaleBy({ x: x * CAMERA_PIXEL_RATIO, y: y * CAMERA_PIXEL_RATIO, scaleFactor });
    }
    const pan = Gesture.Pan().minPointers(2).maxPointers(2).averageTouches(true)
      .onStart(event => {
        scheduleOnRN(interrupt);
        lastPanX.value = event.translationX;
        lastPanY.value = event.translationY;
      })
      .onUpdate(event => {
        const x = event.translationX - lastPanX.value;
        const y = event.translationY - lastPanY.value;
        lastPanX.value = event.translationX;
        lastPanY.value = event.translationY;
        if (event.numberOfPointers === 2 && (x || y)) scheduleOnRN(moveCamera, x, y);
      });
    const pinch = Gesture.Pinch().onStart(() => { scheduleOnRN(interrupt); }).onChange(event => {
      if (event.numberOfPointers !== 2 || !Number.isFinite(event.scaleChange) || event.scaleChange <= 0) return;
      if (event.scaleChange !== 1) scheduleOnRN(scaleCamera, event.focalX, event.focalY, event.scaleChange);
    });
    const mapTap = Gesture.Tap().maxDuration(300).maxDistance(8)
      .onTouchesDown((event, manager) => { if (event.numberOfTouches !== 1) manager.fail(); })
      .onEnd((event, success) => { if (success) scheduleOnRN(tap, event.x, event.y); });
    const markerDrag = Gesture.Pan().maxPointers(1).activateAfterLongPress(MARKER_HOLD_MS)
      .onTouchesDown((event, manager) => {
        if (event.numberOfTouches !== 1) {
          scheduleOnRN(cancelDrag, dragSequence.value);
          manager.fail();
          return;
        }
        const touch = event.changedTouches[0];
        if (!touch) { manager.fail(); return; }
        dragSequence.value += 1;
        touchX.value = touch.x;
        touchY.value = touch.y;
      })
      .onStart(() => {
        dragX.value = 0;
        dragY.value = 0;
        scheduleOnRN(startDrag, dragSequence.value, touchX.value, touchY.value);
      })
      .onUpdate(event => {
        if (event.numberOfPointers !== 1) return;
        dragX.value = event.translationX;
        dragY.value = event.translationY;
      })
      .onEnd((event, success) => {
        if (success) scheduleOnRN(drop, dragSequence.value, event.translationX, event.translationY);
      })
      .onFinalize((_event, success) => {
        if (!success) scheduleOnRN(cancelDrag, dragSequence.value);
      });
    return {
      gesture: Gesture.Simultaneous(pan, pinch, mapTap, markerDrag),
      context: { register: interactions.register, liftedId, dragX, dragY },
    };
  }, [interactions, lastPanX, lastPanY, liftedId, dragX, dragY, dragSequence, touchX, touchY]);

  const map = (
    <MapboxMapView
      ref={mapRef}
      style={editableRoute ? StyleSheet.absoluteFill : [styles.map, style]}
      styleURL={styleUrlForMapType(mapType)}
      scrollEnabled={!editableRoute && scrollEnabled}
      zoomEnabled={!editableRoute && zoomEnabled}
      rotateEnabled={!editableRoute && rotateEnabled}
      pitchEnabled={!editableRoute && pitchEnabled}
      gestureSettings={editableRoute ? EDITOR_GESTURE_SETTINGS : undefined}
      logoEnabled={false}
      attributionEnabled={false}
      compassEnabled={false}
      scaleBarEnabled={false}
      onDidFinishLoadingMap={() => { mapReady.current = true; onMapReady?.(); }}
      onCameraChanged={onPanDrag ? state => { if (state.gestures.isGestureActive) onPanDrag(); } : undefined}
      onPress={editableRoute ? undefined : (event) => {
        const coordinate = eventCoordinate(event);
        if (coordinate) onPress?.({ nativeEvent: { coordinate } });
      }}
    >
      <Camera
        ref={cameraRef}
        followUserLocation={followsUserLocation}
        followZoomLevel={cameraRegion ? zoomForRegion(cameraRegion) : undefined}
        {...(editableRoute ? { defaultSettings: initialCamera.current } : cameraProps)}
      />
      {showsUserLocation ? <UserLocation visible animated /> : null}
      {children}
    </MapboxMapView>
  );
  if (!editableRoute) return map;
  return (
    <GestureHandlerRootView style={[styles.map, style]}>
      <RouteEditorContext.Provider value={editor.context}>
        <View style={styles.editorArea} onLayout={onEditorLayout}>
          {/* Mapbox mounts its annotation views in native containers. Keep
              touch handling on a single React view in map-local coordinates. */}
          <View style={StyleSheet.absoluteFill} pointerEvents="none">{map}</View>
          <GestureDetector gesture={editor.gesture}>
            <View style={StyleSheet.absoluteFill} collapsable={false} />
          </GestureDetector>
        </View>
      </RouteEditorContext.Provider>
    </GestureHandlerRootView>
  );
});

MapView.displayName = 'MapboxMapComponentsMapView';

export function EditableRouteMarker({ coordinate, label, children, onLift, onMove, onSelect }: RouteMarkerProps) {
  const editor = useContext(RouteEditorContext);
  const id = useId();
  const latest = useRef({ onLift, onMove, onSelect });
  latest.current = { onLift, onMove, onSelect };
  useLayoutEffect(() => editor?.register(id, {
    coordinate,
    onLift: () => latest.current.onLift(),
    onMove: point => latest.current.onMove(point),
    onSelect: () => latest.current.onSelect(),
  }), [editor, id, coordinate]);
  const liftedId = editor?.liftedId;
  const dragX = editor?.dragX;
  const dragY = editor?.dragY;
  const dragStyle = useAnimatedStyle(() => {
    const lifted = liftedId?.value === id;
    return {
      zIndex: lifted ? 1 : 0,
      transform: [
        { translateX: lifted ? dragX?.value ?? 0 : 0 },
        { translateY: lifted ? dragY?.value ?? 0 : 0 },
        { scale: lifted ? 1.24 : 1 },
      ],
    };
  });

  return (
    <MarkerView coordinate={[coordinate.longitude, coordinate.latitude]} allowOverlap allowOverlapWithPuck>
      <Animated.View style={[styles.editableMarker, dragStyle]} accessible accessibilityRole="button" accessibilityLabel={label}
        accessibilityHint="Hold and drag to move. Activate for point options."
        onAccessibilityTap={onSelect}>
        {children}
      </Animated.View>
    </MarkerView>
  );
}

export function Marker({
  coordinate,
  children,
  draggable,
  pinColor = '#7B96A4',
  onDragEnd,
  onCalloutPress,
}: MarkerProps) {
  const idRef = useRef<string | null>(null);
  if (!idRef.current) idRef.current = `marker-${Math.random().toString(36).slice(2)}`;
  return (
    <PointAnnotation
      id={idRef.current}
      coordinate={[coordinate.longitude, coordinate.latitude]}
      draggable={draggable}
      onSelected={() => onCalloutPress?.()}
      onDragEnd={(event) => {
        const next = eventCoordinate(event);
        if (next) onDragEnd?.({ nativeEvent: { coordinate: next } });
      }}
    >
      {React.isValidElement(children) ? children : (
        <View style={[styles.marker, { backgroundColor: pinColor }]}>
          <View style={styles.markerCore} />
        </View>
      )}
    </PointAnnotation>
  );
}

export function Polyline({
  coordinates,
  strokeColor = '#7B96A4',
  strokeWidth = 4,
  lineDashPattern,
}: PolylineProps) {
  // Stable ids: the ShapeSource updates its geometry in place. Ids that change
  // with the geometry remount the source and layers on every waypoint edit,
  // which flickers and can leave a stale layer behind.
  const idRef = useRef<string | null>(null);
  if (!idRef.current) idRef.current = layerSafeId(`polyline-${Math.random().toString(36).slice(2)}`);
  const shape = useMemo(() => lineFeature(coordinates), [coordinates]);
  if (coordinates.length < 2) return null;
  const id = idRef.current;

  // Unresolved / unsnapped path: one thin dashed line, no casing. Dashing the
  // casing and shadow as well makes their (different-width) dash periods drift
  // apart and reads as a beaded trail.
  if (lineDashPattern) {
    return (
      <ShapeSource id={id} shape={shape}>
        <LineLayer
          id={`${id}-dashed-layer`}
          style={{
            lineColor: strokeColor,
            lineWidth: strokeWidth,
            lineCap: 'butt',
            lineJoin: 'round',
            lineOpacity: 0.9,
            lineDasharray: lineDashPattern,
          }}
        />
      </ShapeSource>
    );
  }

  // Solid route: soft outer shadow, white casing, then the colored line on
  // top. Layers added after the style loads already render above the basemap
  // road/trail layers, so no layerIndex or slot is needed (slots only exist in
  // the Mapbox Standard style).
  const lineWidth = Math.max(strokeWidth, 5);
  const casingWidth = lineWidth + 4;
  const shadowWidth = casingWidth + 3;

  return (
    <ShapeSource id={id} shape={shape}>
      <LineLayer
        id={`${id}-shadow-layer`}
        style={{
          lineColor: 'rgba(9, 8, 7, 0.22)',
          lineWidth: shadowWidth,
          lineCap: 'round',
          lineJoin: 'round',
          lineBlur: 1.5,
        }}
      />
      <LineLayer
        id={`${id}-casing-layer`}
        style={{
          lineColor: '#FFFFFF',
          lineWidth: casingWidth,
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
      <LineLayer
        id={`${id}-line-layer`}
        style={{
          lineColor: strokeColor,
          lineWidth,
          lineCap: 'round',
          lineJoin: 'round',
        }}
      />
    </ShapeSource>
  );
}

export default MapView;

const styles = StyleSheet.create({
  editorArea: { flex: 1 },
  editableMarker: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  map: {
    overflow: 'hidden',
  },
  marker: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  markerCore: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
});
