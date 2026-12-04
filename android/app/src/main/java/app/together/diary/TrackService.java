package app.together.diary;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.location.*;
import android.os.*;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import org.json.JSONObject;
import java.util.UUID;

public final class TrackService extends Service {
    static final String STOP = "app.together.diary.STOP_TRACKS";
    private static final String CHANNEL = "location-recording";
    private static final int NOTICE = 741;
    // All session transitions, including pending runtime prompts, run on the main looper.
    static long generation;
    static String owner;
    static TrackService active;
    static com.getcapacitor.PluginCall pending;
    private LocationListener listener;
    private LocationManager locations;
    private LatestUploader uploader;
    private NotificationCompat.Builder noticeBuilder;
    private long lastNotice;

    static void cancel(Context context) {
        ++generation;
        if (pending != null) {
            pending.reject("定位启动已取消");
            pending = null;
        }
        owner = null;
        if (active != null) active.finishSession();
        context.stopService(new Intent(context, TrackService.class));
    }

    private void finishSession() {
        if (uploader != null) uploader.close();
        if (locations != null && listener != null) locations.removeUpdates(listener);
        stopForeground(true);
        stopSelf();
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null || STOP.equals(intent.getAction())) {
            cancel(this);
            stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (pending == null || generation != intent.getLongExtra("generation", -1)) {
            if (owner == null && pending == null) stopSelf(startId);
            return START_NOT_STICKY;
        }
        active = this;
        try {
            NotificationManager notices = getSystemService(NotificationManager.class);
            if (Build.VERSION.SDK_INT >= 26) {
                notices.createNotificationChannel(new NotificationChannel(CHANNEL, "足迹记录", NotificationManager.IMPORTANCE_LOW));
                if (notices.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE)
                    throw new IllegalStateException("请在系统设置开启足迹记录通知");
            }
            PendingIntent stop = PendingIntent.getService(this, 0, new Intent(this, TrackService.class).setAction(STOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            PendingIntent open = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            noticeBuilder = new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle("正在获取当前位置")
                .setContentText("等待手机定位，点此返回日记").setContentIntent(open).setOnlyAlertOnce(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .addAction(android.R.drawable.ic_media_pause, "停止记录", stop).setOngoing(true);
            startForeground(NOTICE, noticeBuilder.build());
            locations = getSystemService(LocationManager.class);
            boolean trip = "trip".equals(intent.getStringExtra("mode"));
            long interval = trip ? 5000L : 60000L;
            // Stationary fixes are evidence of a stay; minDistance must not suppress them.
            float distance = 0f;
            boolean precise = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
            boolean gps = precise && locations.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean network = locations.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            if (!gps && !network) throw new IllegalStateException("请开启系统定位或授予精确位置权限");
            listener = makeListener(intent.getStringExtra("owner"), UUID.randomUUID().toString(), generation);
            if (gps) locations.requestLocationUpdates(LocationManager.GPS_PROVIDER, interval, distance, listener);
            if (network) locations.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, interval, distance, listener);

            owner = intent.getStringExtra("owner");
            uploader = new LatestUploader(this, owner);
            pending.resolve();
            pending = null;
        } catch (Exception e) {
            pending.reject("无法开始足迹记录：" + e.getMessage(), e);
            pending = null;
            cancel(this);
        }
        return START_NOT_STICKY;
    }

    static JSONObject point(Location location, String segment) throws Exception {
        double lat = location.getLatitude(), lon = location.getLongitude();
        if (!Double.isFinite(lat) || !Double.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180
                || !location.hasAccuracy() || !Float.isFinite(location.getAccuracy()) || location.getAccuracy() < 0
                || location.getTime() <= 0) return null;
        JSONObject point = new JSONObject().put("id", UUID.randomUUID().toString()).put("segmentId", segment)
            .put("source", "android").put("coordinateSystem", "WGS84").put("capturedAt", location.getTime())
            .put("latitude", lat).put("longitude", lon).put("accuracy", location.getAccuracy());
        if (location.hasAltitude() && Double.isFinite(location.getAltitude())) point.put("altitude", location.getAltitude());
        if (location.hasSpeed() && Float.isFinite(location.getSpeed()) && location.getSpeed() >= 0) point.put("speed", location.getSpeed());
        if (location.hasBearing() && Float.isFinite(location.getBearing())) point.put("heading", location.getBearing());
        return point;
    }

    private LocationListener makeListener(String sessionOwner, String segment, long sessionGeneration) {
        return new LocationListener() {
            private final LocationQuality quality = new LocationQuality();
            private String currentSegment = segment;
            @Override public void onLocationChanged(Location location) {
                if (generation != sessionGeneration || active != TrackService.this || !sessionOwner.equals(owner)) return;
                try {
                    long receivedAt = System.currentTimeMillis();
                    LocationQuality.Result verdict = quality.evaluate(new LocationQuality.Fix(
                        location.getLatitude(), location.getLongitude(),
                        location.hasAccuracy() ? location.getAccuracy() : Double.NaN,
                        location.getTime(), location.getElapsedRealtimeNanos() / 1000000L),
                        receivedAt, SystemClock.elapsedRealtime());
                    if (!verdict.accepted) return;
                    if (verdict.newSegment) currentSegment = UUID.randomUUID().toString();
                    JSONObject point = point(location, currentSegment);
                    if (point != null) {
                        point.put("receivedAt", receivedAt);
                        if (location.getProvider() != null) point.put("provider", location.getProvider());
                        TrackQueue.open(TrackService.this).append(sessionOwner, point);
                        if (lastNotice == 0 || receivedAt-lastNotice >= 30000) {
                            lastNotice=receivedAt;
                            updateNotice("足迹记录中", "已获取位置 · "+new java.text.SimpleDateFormat("HH:mm",java.util.Locale.getDefault()).format(new java.util.Date(location.getTime()))+" · 精度约 "+Math.round(location.getAccuracy())+" 米");
                        }
                        // A network/configuration failure must never interrupt local capture.
                        try { LatestUploader.offer(TrackService.this, sessionOwner, point); }
                        catch (Exception ignored) { LatestUploader.status = "请打开 App 更新同步配置"; }
                    }
                } catch (Exception e) {
                    cancel(TrackService.this);
                }
            }

            @Override public void onProviderEnabled(String provider) {}
            @Override public void onProviderDisabled(String provider) {}
            @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
        };
    }

    void showLocating() { lastNotice=0; updateNotice("正在获取当前位置","等待下一次定位更新，可在通知中停止记录"); }
    private void updateNotice(String title,String text) {
        if(noticeBuilder==null)return;
        try {getSystemService(NotificationManager.class).notify(NOTICE,noticeBuilder.setContentTitle(title).setContentText(text).build());}catch(SecurityException ignored){}
    }
    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public void onDestroy() {
        if (uploader != null) uploader.close();
        if (locations != null && listener != null) locations.removeUpdates(listener);
        if (active == this) {
            owner = null;
            active = null;
        }
        super.onDestroy();
    }
}
