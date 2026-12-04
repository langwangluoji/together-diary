/** Official AMap marker URI accepts WGS84; do not send GPS as GCJ-02. */
export function amapMarker(point: { latitude: number; longitude: number }) {
  if (
    !Number.isFinite(point.latitude) ||
    !Number.isFinite(point.longitude) ||
    Math.abs(point.latitude) > 90 ||
    Math.abs(point.longitude) > 180
  )
    throw new Error("坐标无效");
  const params = new URLSearchParams({
    position: `${point.longitude.toFixed(6)},${point.latitude.toFixed(6)}`,
    name: "选中的位置",
    coordinate: "wgs84",
    src: "together-diary",
    callnative: "1",
  });
  return `https://uri.amap.com/marker?${params}`;
}

/** AMap Android navigation consumes raw GPS with dev=1. */
export function amapNavigation(point: { latitude: number; longitude: number }) {
  amapMarker(point); // same finite/range validation
  return (
    "androidamap://navi?" +
    new URLSearchParams({
      sourceApplication: "两人日记",
      poiname: "伴侣最后共享的位置",
      lat: point.latitude.toFixed(6),
      lon: point.longitude.toFixed(6),
      dev: "1",
      style: "0",
    })
  );
}
