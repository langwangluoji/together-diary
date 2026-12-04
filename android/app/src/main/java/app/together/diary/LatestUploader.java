package app.together.diary;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.Base64;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** A revocable write-only capability; never stores an account access/refresh token. */
final class LatestUploader implements AutoCloseable {
 static final String ORIGIN="https://fxilhcnqgxatjphzffgo.supabase.co";
 private final Context context;
 private final String owner;
 private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor();
 private volatile boolean closed;
 private volatile HttpURLConnection connection;
 private long uploaded;
 static volatile String status="等待联网";
 private static SharedPreferences prefs(Context c){return c.getSharedPreferences("latest-upload",Context.MODE_PRIVATE);}
 private static byte[] aad(){return "together/latest-upload/v1".getBytes(StandardCharsets.UTF_8);}
 static synchronized void save(Context c,JSONObject value) throws Exception {
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,TrackQueue.key());cipher.updateAAD(aad());
  byte[] data=cipher.doFinal(value.toString().getBytes(StandardCharsets.UTF_8));
  if(!prefs(c).edit().putString("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP)).putString("ciphertext",Base64.encodeToString(data,Base64.NO_WRAP)).commit())throw new IllegalStateException("无法保存同步配置");
 }
 static synchronized JSONObject load(Context c) throws Exception {
  String raw=prefs(c).getString("ciphertext",null);if(raw==null)return null;
  Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
  cipher.init(Cipher.DECRYPT_MODE,TrackQueue.key(),new GCMParameterSpec(128,Base64.decode(prefs(c).getString("iv",""),Base64.NO_WRAP)));cipher.updateAAD(aad());
  return new JSONObject(new String(cipher.doFinal(Base64.decode(raw,Base64.NO_WRAP)),StandardCharsets.UTF_8));
 }
 static synchronized void clear(Context c){prefs(c).edit().clear().commit();status="尚未配置";}
 static synchronized void configure(Context c,JSONObject config) throws Exception {
  JSONObject old=load(c);
  if(old!=null&&config.getString("ownerId").equals(old.optString("ownerId"))&&old.has("point"))config.put("point",old.getJSONObject("point"));
  save(c,config);
 }
 static synchronized void invalidate(Context c,String token) throws Exception {
  JSONObject config=load(c);
  if(config!=null&&token.equals(config.optString("token"))){config.put("expiresAt",0);save(c,config);}
 }
 static synchronized boolean available(Context c,String owner) throws Exception {
  JSONObject config=load(c);return config!=null && owner.equals(config.optString("ownerId")) && config.optLong("expiresAt")>System.currentTimeMillis();
 }
 static synchronized void offer(Context c,String owner,JSONObject point) throws Exception {
  JSONObject config=load(c);if(config==null||!owner.equals(config.optString("ownerId")))return;
  JSONObject previous=config.optJSONObject("point");
  if(previous==null||point.getLong("capturedAt")>previous.optLong("capturedAt")){config.put("point",point);save(c,config);}
 }
 LatestUploader(Context c,String owner){this.context=c.getApplicationContext();this.owner=owner;worker.scheduleWithFixedDelay(this::flush,0,30,TimeUnit.SECONDS);}
 private void flush(){
  if(closed)return;
  try {
   JSONObject config=load(context);
   if(config==null||!owner.equals(config.optString("ownerId")))return;
   if(config.optLong("expiresAt")<=System.currentTimeMillis()){status="请打开 App 更新同步授权";return;}
   JSONObject point=config.optJSONObject("point");if(point==null||point.getLong("capturedAt")<=uploaded)return;
   HttpURLConnection request=(HttpURLConnection)new URL(ORIGIN+"/rest/v1/rpc/couple_device_position").openConnection();
   connection=request;
   if(closed){request.disconnect();return;}
   request.setInstanceFollowRedirects(false);request.setConnectTimeout(8000);request.setReadTimeout(8000);
   request.setRequestMethod("POST");request.setDoOutput(true);request.setRequestProperty("Content-Type","application/json");request.setRequestProperty("apikey",config.getString("apiKey"));
   byte[] body=new JSONObject().put("p_token",config.getString("token")).put("p_point",point).toString().getBytes(StandardCharsets.UTF_8);
   request.setFixedLengthStreamingMode(body.length);
   try(java.io.OutputStream out=request.getOutputStream()){out.write(body);}
   int code=request.getResponseCode();
   if(code>=200&&code<300){uploaded=point.getLong("capturedAt");status="最新位置已同步";}
   else if(code==401||code==403){invalidate(context,config.getString("token"));status="请打开 App 更新同步授权";}
   else status="位置同步待重试";
  }catch(Exception ignored){status="离线或网络受限 · 稍后重试";}
  finally{HttpURLConnection c=connection;connection=null;if(c!=null)c.disconnect();}
 }
 @Override public void close(){closed=true;worker.shutdownNow();HttpURLConnection c=connection;if(c!=null)c.disconnect();}
}
