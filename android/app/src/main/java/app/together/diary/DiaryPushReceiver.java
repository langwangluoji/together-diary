package app.together.diary;
import android.content.Context;
import org.json.JSONObject;
import cn.jpush.android.service.JPushMessageReceiver;
import cn.jpush.android.api.CustomMessage;
public class DiaryPushReceiver extends JPushMessageReceiver {
 @Override public void onMessage(Context context,CustomMessage message){
  try {if(message!=null && message.extra!=null && message.extra.length()<4096)PushState.deliver(context,new JSONObject(message.extra));}catch(Exception ignored){}
 }
}
