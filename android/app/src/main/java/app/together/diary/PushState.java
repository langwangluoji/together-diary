package app.together.diary;
import android.content.*;
import org.json.JSONObject;
import cn.jpush.android.api.*;
import cn.jpush.android.data.JPushCollectControl;
final class PushState {
 static boolean started;
 static android.content.SharedPreferences prefs(Context c){return c.getSharedPreferences("diary-push",Context.MODE_PRIVATE);}
 static boolean configured(Context c){try{String key=c.getPackageManager().getApplicationInfo(c.getPackageName(),128).metaData.getString("JPUSH_APPKEY","");return key.matches("[a-fA-F0-9]{24}")&&!key.equals("000000000000000000000000");}catch(Exception e){return false;}}
 static synchronized void disable(Context c){boolean enabled=prefs(c).getBoolean("enabled",false);prefs(c).edit().clear().commit();DiaryNotices.clear(c);started=false;if(enabled)JPushInterface.stopPush(c);}
 static synchronized void enable(Context c,String owner,String space,String binding){
  disable(c);
  prefs(c).edit().putString("owner",owner).putString("space",space).putString("binding",binding).putBoolean("enabled",true).commit();
  startSdk(c);
 }
 static synchronized void resume(Context c,String owner,String space){android.content.SharedPreferences p=prefs(c);if(p.getBoolean("enabled",false)&&p.getString("owner","").equals(owner)&&p.getString("space","").equals(space)&&DiaryNotices.allowed(c))startSdk(c);}
 private static void startSdk(Context c){
  if(started)return;
  DiaryNotices.channels(c);
  JPushInterface.setDebugMode(false);
  JPushCollectControl.Builder controls=new JPushCollectControl.Builder();
  controls.imei(false);controls.imsi(false);controls.mac(false);controls.ssid(false);controls.bssid(false);controls.cell(false);
  JPushInterface.setCollectControl(c,controls.build());
  JPushInterface.setSmartPushEnable(c,false);JPushInterface.setGeofenceEnable(c,false);JPushInterface.setDataInsightsEnable(c,false);JPushInterface.setLinkMergeEnable(c,false);
  JPushInterface.init(c);JPushInterface.resumePush(c);started=true;
 }
 static synchronized void deliver(Context c,JSONObject extras){if(accept(c,extras))DiaryNotices.show(c);}
 static synchronized boolean accept(Context c,JSONObject extras){
  android.content.SharedPreferences p=prefs(c);
  if(!p.getBoolean("enabled",false)||!p.getString("owner","").equals(extras.optString("recipient_id"))||!p.getString("binding","").equals(extras.optString("binding_id"))||!p.getString("space","").equals(extras.optString("space_id")))return false;
  String id=extras.optString("event_id","");if(!id.matches("[a-fA-F0-9-]{36}"))return false;
  java.util.Set<String> seen=new java.util.HashSet<>(p.getStringSet("seen",java.util.Collections.emptySet()));
  if(!seen.add(id))return false;
  if(seen.size()>100){seen.clear();seen.add(id);}
  p.edit().putStringSet("seen",seen).commit();return true;
 }
}
