package app.together.diary;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;
import java.util.ArrayList;
import org.json.JSONObject;

@CapacitorPlugin(name = "TogetherLocation", permissions = {
    @Permission(alias = "position", strings = {Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(alias = "notice", strings = {Manifest.permission.POST_NOTIFICATIONS})
})
public class TogetherLocation extends Plugin {
    private boolean promptOpen;

    private String owner(PluginCall call) {
        String value = call.getString("ownerId");
        if (value == null || value.trim().isEmpty() || value.length() > 128)
            throw new IllegalArgumentException("账户标识无效");
        return value;
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean positionGranted() {
        return granted(Manifest.permission.ACCESS_COARSE_LOCATION) || granted(Manifest.permission.ACCESS_FINE_LOCATION);
    }

    @PluginMethod public void start(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                owner(call);
                String mode = call.getString("mode");
                if (!"daily".equals(mode) && !"trip".equals(mode)) throw new IllegalArgumentException("记录模式无效");
                if (promptOpen || TrackService.pending != null || TrackService.owner != null)
                    throw new IllegalStateException("已有足迹记录或授权请求，请先停止");
                TrackService.pending = call;
                ++TrackService.generation;
                ArrayList<String> missing = new ArrayList<>();
                if (!positionGranted()) missing.add("position");
                if (Build.VERSION.SDK_INT >= 33 && !granted(Manifest.permission.POST_NOTIFICATIONS)) missing.add("notice");
                if (missing.isEmpty()) launch(call);
                else {
                    promptOpen = true;
                    requestPermissionForAliases(missing.toArray(new String[0]), call, "afterPermissions");
                }
            } catch (Exception e) {
                if (TrackService.pending == call) TrackService.pending = null;
                call.reject(e.getMessage(), e);
            }
        });
    }

    @PermissionCallback private void afterPermissions(PluginCall call) {
        promptOpen = false;
        if (call != null && TrackService.pending == call) launch(call);
    }

    private void launch(PluginCall call) {
        try {
            if (!positionGranted()) throw new IllegalStateException("需要系统位置权限");
            if (!NotificationManagerCompat.from(getContext()).areNotificationsEnabled())
                throw new IllegalStateException("请开启系统通知，以便随时停止足迹记录");
            Intent service = new Intent(getContext(), TrackService.class)
                .putExtra("owner", owner(call)).putExtra("mode", call.getString("mode"))
                .putExtra("generation", TrackService.generation);
            ContextCompat.startForegroundService(getContext(), service);
        } catch (Exception e) {
            TrackService.pending = null;
            call.reject(e.getMessage(), e);
        }
    }

    @PluginMethod public void stop(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            TrackService.cancel(getContext());
            call.resolve();
        });
    }

    @PluginMethod public void status(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            try {
                String id = TrackService.owner;
                JSObject result = new JSObject();
                result.put("recording", id != null);
                result.put("ownerId", id == null ? JSONObject.NULL : id);
                result.put("count", id == null ? 0 : TrackQueue.open(getContext()).count(id));
                result.put("uploadStatus", LatestUploader.status);
                result.put("pendingOwnerId", TrackService.pending == null ? JSONObject.NULL : TrackService.pending.getString("ownerId"));
                call.resolve(result);
            } catch (Exception e) { call.reject("无法读取定位状态", e); }
        });
    }

    @PluginMethod public void configureUpload(PluginCall call) {
        try {
            String id=owner(call),token=call.getString("token"),apiKey=call.getString("apiKey");
            if(token==null||!token.matches("[a-f0-9]{64}")||apiKey==null||apiKey.length()>2048)throw new IllegalArgumentException("同步配置无效");
            JSONObject value=new JSONObject().put("ownerId",id).put("token",token).put("apiKey",apiKey).put("expiresAt",System.currentTimeMillis()+29L*86400000L);
            LatestUploader.configure(getContext(),value);call.resolve();
        } catch(Exception e){call.reject("无法保存后台同步配置");}
    }
    @PluginMethod public void uploadReady(PluginCall call) {
        try {call.resolve(new JSObject().put("ready",LatestUploader.available(getContext(),owner(call))));}
        catch(Exception e){call.resolve(new JSObject().put("ready",false));}
    }
    @PluginMethod public void clearUpload(PluginCall call) {
        LatestUploader.clear(getContext());call.resolve();
    }
    @PluginMethod public void openMap(PluginCall call) {
        try {
            android.net.Uri uri=android.net.Uri.parse(call.getString("url",""));
            if ("androidamap".equals(uri.getScheme()) && "navi".equals(uri.getHost())) {
                double lat=Double.parseDouble(uri.getQueryParameter("lat")), lon=Double.parseDouble(uri.getQueryParameter("lon"));
                if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!"1".equals(uri.getQueryParameter("dev"))) throw new IllegalArgumentException("导航坐标无效");
                try {getActivity().startActivity(new Intent(Intent.ACTION_VIEW,uri).setPackage("com.autonavi.minimap"));}
                catch(android.content.ActivityNotFoundException unavailable) {
                    android.net.Uri fallback=new android.net.Uri.Builder().scheme("https").authority("uri.amap.com").path("/marker")
                        .appendQueryParameter("position",lon+","+lat).appendQueryParameter("coordinate","wgs84")
                        .appendQueryParameter("name","伴侣最后共享的位置").appendQueryParameter("callnative","1").build();
                    getActivity().startActivity(new Intent(Intent.ACTION_VIEW,fallback));
                }
                call.resolve();return;
            }
            if(!"https".equals(uri.getScheme())||!"uri.amap.com".equals(uri.getHost())||!("/marker".equals(uri.getPath())||"/navigation".equals(uri.getPath())))throw new IllegalArgumentException("地图地址无效");
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW,uri));call.resolve();
        }catch(Exception e){call.reject("无法打开外部地图，请确认已安装浏览器或高德地图");}
    }

    @PluginMethod public void read(PluginCall call) {
        try {
            int limit = call.getInt("limit", 100);
            if (limit < 1 || limit > 500) throw new IllegalArgumentException("每批可读取 1–500 点");
            JSObject result = new JSObject();
            result.put("points", TrackQueue.open(getContext()).read(owner(call), limit));
            call.resolve(result);
        } catch (Exception e) { call.reject("无法读取本机轨迹", e); }
    }

    @PluginMethod public void acknowledge(PluginCall call) {
        try {
            JSArray array = call.getArray("ids");
            if (array == null || array.length() > 500) throw new IllegalArgumentException("点位清单无效");
            ArrayList<String> ids = new ArrayList<>();
            for (int i = 0; i < array.length(); i++) ids.add(array.getString(i));
            TrackQueue.open(getContext()).acknowledge(owner(call), ids);
            call.resolve();
        } catch (Exception e) { call.reject("无法确认本机轨迹", e); }
    }

    @Override protected void handleOnDestroy() {
        if (TrackService.pending != null) TrackService.cancel(getContext());
    }
}

