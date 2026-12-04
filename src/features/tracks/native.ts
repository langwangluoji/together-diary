import { Capacitor, registerPlugin } from "@capacitor/core";
import type { TrackPoint } from "./model";
export const isNative = Capacitor.getPlatform() === "android";
export interface NativeRecorder {
  start(options: { ownerId: string; mode: "daily" | "trip" }): Promise<void>;
  stop(): Promise<void>;
  status(): Promise<{ recording: boolean; ownerId?: string; count: number;pendingOwnerId?:string;uploadStatus?:string }>;
  read(options: {
    ownerId: string;
    limit: number;
  }): Promise<{ points: TrackPoint[] }>;
  acknowledge(options: { ownerId: string; ids: string[] }): Promise<void>;
  configureUpload(options: {
    ownerId: string;
    token: string;
    apiKey: string;
  }): Promise<void>;
  uploadReady(options: { ownerId: string }): Promise<{ ready: boolean }>;
  clearUpload(): Promise<void>;
  openMap(options: { url: string }): Promise<void>;
}
export const nativeRecorder =
  registerPlugin<NativeRecorder>("TogetherLocation");
