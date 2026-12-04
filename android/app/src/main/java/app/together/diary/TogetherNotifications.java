package app.together.diary;
import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import cn.jpush.android.api.JPushInterface;

@CapacitorPlugin(name="TogetherNotifications",permissions={@Permission(alias="notice",strings={Manifest.permission.POST_NOTIFICATIONS})})
public class TogetherNotifications extends Plugin {
 private final Object promptOwner = new Object();
 @PluginMethod public void status(PluginCall call){
  android.content.SharedPreferences p=PushState.prefs(getContext());boolean enabled=p.getBoolean("enabled",false);
  String id=enabled?JPushInterface.getRegistrationID(getContext()):"";
  call.resolve(new JSObject().put("allowed",NotificationManagerCompat.from(getContext()).areNotificationsEnabled()).put("diaryAllowed",DiaryNotices.allowed(getContext())).put("configured",PushState.configured(getContext())).put("enabled",enabled).put("registered",p.getBoolean("registered",false)).put("registrationId",id==null?"":id).put("bindingId",p.getString("binding","")).put("ownerId",p.getString("owner","")).put("spaceId",p.getString("space","")));
 }
 @PluginMethod public void requestPermission(PluginCall call){getActivity().runOnUiThread(()->{
  if(TrackService.pending!=null){call.reject("请先完成当前权限请求");return;}
  if(Build.VERSION.SDK_INT>=33 && getPermissionState("notice")!=PermissionState.GRANTED){
   if(!PermissionPrompt.shared.begin(promptOwner)){call.reject("请先完成当前权限请求");return;}
   try {requestPermissionForAlias("notice",call,"afterPermission");}
   catch(RuntimeException e){PermissionPrompt.shared.finish(promptOwner);call.reject("无法打开通知权限请求",e);}
  }
  else status(call);
 });}
 @PermissionCallback private void afterPermission(PluginCall call){PermissionPrompt.shared.finish(promptOwner);if(call!=null)status(call);}
 @Override protected void handleOnDestroy(){PermissionPrompt.shared.finish(promptOwner);}
 @PluginMethod public void openSettings(PluginCall call){try{getActivity().startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getContext().getPackageName()));call.resolve();}catch(Exception e){call.reject("请在手机设置中打开两人日记的通知权限");}}
 @PluginMethod public void enable(PluginCall call){try{
  if(!Boolean.TRUE.equals(call.getBoolean("consent")))throw new IllegalArgumentException("请先同意使用极光推送");
  String owner=call.getString("ownerId",""),space=call.getString("spaceId",""),binding=call.getString("bindingId","");
  java.util.UUID.fromString(owner);java.util.UUID.fromString(space);java.util.UUID.fromString(binding);
  if(!PushState.configured(getContext()))throw new IllegalStateException("推送配置尚未完成");
  if(!NotificationManagerCompat.from(getContext()).areNotificationsEnabled())throw new IllegalStateException("请先允许通知权限");
  if(!DiaryNotices.allowed(getContext()))throw new IllegalStateException("请在系统通知设置中开启日记更新类别");
  PushState.enable(getContext(),owner,space,binding);status(call);
 }catch(Exception e){call.reject(e.getMessage());}}
 @PluginMethod public void resume(PluginCall call){PushState.resume(getContext(),call.getString("ownerId",""),call.getString("spaceId",""));status(call);}
 @PluginMethod public void markRegistered(PluginCall call){android.content.SharedPreferences p=PushState.prefs(getContext());if(p.getBoolean("enabled",false)&&p.getString("owner","").equals(call.getString("ownerId",""))&&p.getString("binding","").equals(call.getString("bindingId",""))){p.edit().putBoolean("registered",true).commit();call.resolve();}else call.reject("账号或推送状态已改变");}
 @PluginMethod public void openBackgroundSettings(PluginCall call){try{getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));call.resolve();}catch(Exception e){call.reject("请在手机设置中允许两人日记后台运行");}}
 @PluginMethod public void disable(PluginCall call){PushState.disable(getContext());call.resolve();}
 @PluginMethod public void setIdentity(PluginCall call){android.content.SharedPreferences p=PushState.prefs(getContext());
  if(!p.getString("owner","").equals(call.getString("ownerId",""))||!p.getString("space","").equals(call.getString("spaceId","")))PushState.disable(getContext());call.resolve();}
 @PluginMethod public void locating(PluginCall call){getActivity().runOnUiThread(()->{if(TrackService.active!=null)TrackService.active.showLocating();call.resolve();});}
}
