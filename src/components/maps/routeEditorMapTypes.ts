import type { ReactNode } from 'react';

export type RouteMarkerProps = {
  coordinate: { latitude: number; longitude: number };
  label: string;
  children: ReactNode;
  onLift: () => void;
  onMove: (coordinate: { latitude: number; longitude: number }) => void;
  onSelect: () => void;
};
