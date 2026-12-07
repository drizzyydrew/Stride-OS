import type { RouteMarkerProps } from './routeEditorMapTypes';

type Coordinate = RouteMarkerProps['coordinate'];
type Marker = Omit<RouteMarkerProps, 'children' | 'label'>;
type ScreenPoint = { x: number; y: number };
type Hit = { id: string; marker: Marker; point: ScreenPoint };

const MARKER_HIT_RADIUS = 22;

export function createRoutePointInteractions({
  project, unproject, onMapTap, showLift,
}: {
  project: (coordinate: Coordinate) => Promise<ScreenPoint | null>;
  unproject: (x: number, y: number) => Promise<Coordinate | null>;
  onMapTap: (coordinate: Coordinate) => void;
  showLift: (id: string | null) => void;
}) {
  const markers = new Map<string, Marker>();
  let revision = 0;
  let tapQueue = Promise.resolve();
  let drag: { id: number; hit: Promise<Hit | null> } | null = null;

  async function hitTest(x: number, y: number): Promise<Hit | null> {
    const projected = await Promise.all(Array.from(markers, async ([id, marker]) => {
      const point = await project(marker.coordinate);
      return point ? { id, marker, point } : null;
    }));
    let nearest: Hit | null = null;
    let distance = MARKER_HIT_RADIUS;
    for (const hit of projected) {
      if (!hit || markers.get(hit.id) !== hit.marker) continue;
      const nextDistance = Math.hypot(hit.point.x - x, hit.point.y - y);
      // Later markers are drawn on top at coincident points, such as loops.
      if (nextDistance <= distance) {
        nearest = hit;
        distance = nextDistance;
      }
    }
    return nearest;
  }

  function interrupt() {
    revision += 1;
    drag = null;
    showLift(null);
  }

  return {
    register(id: string, marker: Marker) {
      markers.set(id, marker);
      return () => { if (markers.get(id) === marker) markers.delete(id); };
    },
    interrupt,
    tap(x: number, y: number) {
      if (drag) interrupt();
      const expected = revision;
      tapQueue = tapQueue.then(async () => {
        if (expected !== revision) return;
        const hit = await hitTest(x, y);
        if (expected !== revision) return;
        if (hit) {
          hit.marker.onSelect();
          return;
        }
        const coordinate = await unproject(x, y);
        if (coordinate && expected === revision) onMapTap(coordinate);
      }).catch(() => {
        // A map that is loading or closing does not apply an edit.
      });
      return tapQueue;
    },
    startDrag(id: number, x: number, y: number) {
      interrupt();
      const attempt = { id, hit: hitTest(x, y).catch(() => null) };
      drag = attempt;
      void attempt.hit.then(hit => {
        if (drag !== attempt || !hit || markers.get(hit.id) !== hit.marker) return;
        showLift(hit.id);
        hit.marker.onLift();
      });
    },
    cancelDrag(id: number) {
      if (drag?.id === id) interrupt();
    },
    async drop(id: number, dx: number, dy: number) {
      const attempt = drag;
      if (!attempt || attempt.id !== id) return;
      try {
        if (Math.hypot(dx, dy) < 2) return;
        const hit = await attempt.hit;
        if (!hit || drag !== attempt || markers.get(hit.id) !== hit.marker) return;
        // Preserve the offset between the finger and the marker's center.
        const destination = await unproject(hit.point.x + dx, hit.point.y + dy);
        if (destination && drag === attempt && markers.get(hit.id) === hit.marker) {
          hit.marker.onMove(destination);
        }
      } catch {
        // Failed projection leaves the marker at its original location.
      } finally {
        if (drag === attempt) interrupt();
      }
    },
  };
}
