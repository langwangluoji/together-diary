import { registerPlugin } from "@capacitor/core";
export type NoticeStatus = { allowed:boolean;diaryAllowed:boolean;configured:boolean;enabled:boolean;registered:boolean;registrationId:string;bindingId:string;ownerId:string;spaceId:string };
export const notifications=registerPlugin<{
 status():Promise<NoticeStatus>;
 requestPermission():Promise<NoticeStatus>;
 openSettings():Promise<void>;
 openBackgroundSettings():Promise<void>;
 markRegistered(options:{ownerId:string;bindingId:string}):Promise<void>;
 enable(options:{ownerId:string;spaceId:string;bindingId:string;consent:boolean}):Promise<NoticeStatus>;
 disable():Promise<void>;
 resume(options:{ownerId:string;spaceId:string}):Promise<NoticeStatus>;
 setIdentity(options:{ownerId:string;spaceId:string}):Promise<void>;
 locating():Promise<void>;
}>("TogetherNotifications");
