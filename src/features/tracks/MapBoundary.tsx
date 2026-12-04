import { Component, useEffect, useState } from "react";
import type { ReactNode } from "react";
export class MapBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? (
      <div className="map-fallback" role="alert">
        <h2>地图暂时无法打开</h2>
        <p>
          同步和轨迹仍可使用。请重新加载页面；安卓 App 可更新系统 WebView
          后重试，也可用下方高德入口查看位置。
        </p>
        <button className="secondary" onClick={() => location.reload()}>
          重新加载页面
        </button>
      </div>
    ) : (
      this.props.children
    );
  }
}
export function MapLoading() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 12000);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="map-fallback" role="status">
      <p>
        {slow
          ? "地图加载时间较长，请检查网络，或使用下方高德入口。"
          : "正在打开地图…"}
      </p>
      {slow && (
        <button className="secondary" onClick={() => location.reload()}>
          重新加载页面
        </button>
      )}
    </div>
  );
}
