import { lazy, Suspense } from "react";
import type { MapProps } from "./AMapView";
import { MapLoading } from "./MapBoundary";
const TrackMap = lazy(() => import("./TrackMap"));
export default function ConfiguredMap(props: MapProps) {
  return (
    <Suspense fallback={<MapLoading />}>
      <TrackMap {...props} />
    </Suspense>
  );
}
