import { lazy, Suspense } from "react";
import { amapConfigured } from "./amap";
import type { MapProps } from "./AMapView";
import { MapLoading } from "./MapBoundary";
const AMapView = lazy(() => import("./AMapView"));
const TrackMap = lazy(() => import("./TrackMap"));
export default function ConfiguredMap(props: MapProps) {
  return (
    <Suspense fallback={<MapLoading />}>
      {amapConfigured ? <AMapView {...props} /> : <TrackMap {...props} />}
    </Suspense>
  );
}
