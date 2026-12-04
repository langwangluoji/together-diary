import { validatePoint, type TrackPoint } from "./model";
export function locationError(code: number) {
  return code === 1
    ? "定位权限未允许：请在手机系统和浏览器的网站设置中允许位置权限，然后重试。"
    : code === 2
      ? "手机暂时无法确定位置：请开启系统定位，走到窗边或室外后重试。"
      : "定位超时：请检查系统定位和网络后重试；已有位置仍保留。";
}
export function requestPosition(): Promise<TrackPoint> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(
        new Error("当前浏览器不支持定位，请使用系统浏览器或两人日记 App。"),
      );
      return;
    }
    const timer = setTimeout(() => reject(new Error(locationError(3))), 22000);
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer);
        try {
          resolve(
            validatePoint({
              id: crypto.randomUUID(),
              segmentId: crypto.randomUUID(),
              capturedAt: Math.round(p.timestamp),
              latitude: p.coords.latitude,
              longitude: p.coords.longitude,
              accuracy: p.coords.accuracy,
              source: "browser",
              coordinateSystem: "WGS84",
            }),
          );
        } catch (e) {
          reject(e);
        }
      },
      (e) => {
        clearTimeout(timer);
        reject(new Error(locationError(e.code)));
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
    );
  });
}
