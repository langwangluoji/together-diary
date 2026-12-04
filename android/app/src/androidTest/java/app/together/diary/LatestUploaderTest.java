package app.together.diary;

import android.content.Context;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class LatestUploaderTest {
 @Test public void credentialsAreEncryptedScopedAndClearable() throws Exception {
  Context context=InstrumentationRegistry.getInstrumentation().getTargetContext();
  String token=new String(new char[64]).replace('\0','a');
  JSONObject config=new JSONObject().put("ownerId","owner-a").put("token",token).put("apiKey","publishable-test")
   .put("expiresAt",System.currentTimeMillis()+86400000L);
  LatestUploader.save(context,config);
  try {
   assertEquals(token,LatestUploader.load(context).getString("token"));
   assertFalse(context.getSharedPreferences("latest-upload",0).getAll().toString().contains(token));
   assertTrue(LatestUploader.available(context,"owner-a"));
   assertFalse(LatestUploader.available(context,"owner-b"));
   LatestUploader.offer(context,"owner-b",new JSONObject().put("capturedAt",5));
   assertFalse(LatestUploader.load(context).has("point"));
   LatestUploader.offer(context,"owner-a",new JSONObject().put("capturedAt",10));
   LatestUploader.offer(context,"owner-a",new JSONObject().put("capturedAt",5));
   assertEquals(10,LatestUploader.load(context).getJSONObject("point").getLong("capturedAt"));
   JSONObject rotated=new JSONObject(config.toString()).put("token",new String(new char[64]).replace('\0','b'));
   LatestUploader.configure(context,rotated);
   assertEquals(10,LatestUploader.load(context).getJSONObject("point").getLong("capturedAt"));
   LatestUploader.invalidate(context,token);
   assertTrue(LatestUploader.available(context,"owner-a"));
   LatestUploader.invalidate(context,rotated.getString("token"));
   assertFalse(LatestUploader.available(context,"owner-a"));
  } finally {LatestUploader.clear(context);}
  assertNull(LatestUploader.load(context));
 }
}
