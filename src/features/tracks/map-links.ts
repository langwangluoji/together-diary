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

/** Route preview leaves the decision to start navigation to the user. */
export function amapRoute(point: { latitude: number; longitude: number }) {
  amapMarker(point);
  return 'amapuri://route/plan/?' + new URLSearchParams({sourceApplication:'两人日记',dlat:point.latitude.toFixed(6),dlon:point.longitude.toFixed(6),dname:'选中的位置',dev:'1',t:'0'});
}
export function amapAppMarker(point: { latitude: number; longitude: number }) {
  amapMarker(point);
  return 'androidamap://viewMap?' + new URLSearchParams({sourceApplication:'两人日记',lat:point.latitude.toFixed(6),lon:point.longitude.toFixed(6),poiname:'选中的位置',dev:'1'});
}
