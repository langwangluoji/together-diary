import { call } from "../../lib/cloud";
import type { TrackPoint } from "./model";
export interface CoupleState {
  space_id: string | null;
  share_live: boolean;
  share_history: boolean;
  own_point: TrackPoint | null;
  note: string;
  note_at: string | null;
  partner: null | {
    id: string;
    sharing: boolean;
    share_history: boolean;
    point: TrackPoint | null;
    note: string;
    note_at: string | null;
  };
}
export const loadCouple = (actor: string) =>
  call<CoupleState>("couple_state", { p_actor: actor });
export const shareCouple = (
  actor: string,
  field: "live" | "history",
  enabled: boolean,
  space: string | null,
) =>
  call<void>("couple_share", {
    p_actor: actor,
    p_field: field,
    p_enabled: enabled,
    p_space: space,
  });
export const publishPosition = (actor: string, point: TrackPoint) =>
  call<void>("couple_position", { p_actor: actor, p_point: point });
export const checkIn = (actor: string, note: string, space: string | null) =>
  call<void>("couple_checkin", {
    p_actor: actor,
    p_note: note,
    p_space: space,
  });
