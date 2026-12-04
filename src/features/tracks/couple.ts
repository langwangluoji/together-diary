import { call } from "../../lib/cloud";
import type { TrackPoint } from "./model";
export interface CoupleState {
 share_live:boolean;
 share_history:boolean;
 own_point:TrackPoint|null;
 note:string;
 note_at:string|null;
 partner:null|{id:string;sharing:boolean;point:TrackPoint|null;note:string;note_at:string|null};
}
export const loadCouple=(actor:string)=>call<CoupleState>("couple_state",{p_actor:actor});
export const shareCouple=(actor:string,live:boolean,history:boolean)=>call<void>("couple_share",{p_actor:actor,p_live:live,p_history:history});
export const publishPosition=(actor:string,point:TrackPoint)=>call<void>("couple_position",{p_actor:actor,p_point:point});
export const checkIn=(actor:string,note:string)=>call<void>("couple_checkin",{p_actor:actor,p_note:note});
