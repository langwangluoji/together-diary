package app.together.diary;
import android.app.Notification;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import static org.junit.Assert.*;
public class DiaryNoticesTest {
 @Test public void reminderIsGenericPrivateAndOpensTheApp() {
  Notification n=DiaryNotices.build(InstrumentationRegistry.getInstrumentation().getTargetContext());
  assertEquals("对方更新了日记，打开查看",n.extras.getString(Notification.EXTRA_TEXT));
  assertEquals(Notification.VISIBILITY_PRIVATE,n.visibility);assertNotNull(n.contentIntent);
 }
 @Test public void staleAccountSpaceBindingAndDuplicateEventsAreRejected() throws Exception {
  android.content.Context c=InstrumentationRegistry.getInstrumentation().getTargetContext();
  PushState.prefs(c).edit().clear().putBoolean("enabled",true).putString("owner","me").putString("space","ours").putString("binding","current").commit();
  org.json.JSONObject event=new org.json.JSONObject().put("recipient_id","other").put("space_id","ours").put("binding_id","current").put("event_id",java.util.UUID.randomUUID().toString());
  assertFalse(PushState.accept(c,event));event.put("recipient_id","me").put("binding_id","old");assertFalse(PushState.accept(c,event));
  event.put("binding_id","current").put("space_id","old-space");assertFalse(PushState.accept(c,event));event.put("space_id","ours");
  assertTrue(PushState.accept(c,event));assertFalse(PushState.accept(c,event));
  PushState.prefs(c).edit().clear().commit();
 }
}
