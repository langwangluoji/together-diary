package app.together.diary;
final class MapTarget {
    static android.net.Uri appUri(android.net.Uri uri) {
        boolean route="amapuri".equals(uri.getScheme()) && "route".equals(uri.getHost()) && "/plan/".equals(uri.getPath());
        boolean marker="androidamap".equals(uri.getScheme()) && "viewMap".equals(uri.getHost());
        if(!route && !marker) throw new IllegalArgumentException("地图地址无效");
                double lat=Double.parseDouble(uri.getQueryParameter(route?"dlat":"lat")), lon=Double.parseDouble(uri.getQueryParameter(route?"dlon":"lon"));
                if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180||!"1".equals(uri.getQueryParameter("dev"))) throw new IllegalArgumentException("地图坐标无效");
                android.net.Uri.Builder safe=new android.net.Uri.Builder().scheme(route?"amapuri":"androidamap").authority(route?"route":"viewMap");
                if(route) safe.path("/plan/");
                safe.appendQueryParameter("sourceApplication","两人日记").appendQueryParameter(route?"dlat":"lat",Double.toString(lat)).appendQueryParameter(route?"dlon":"lon",Double.toString(lon)).appendQueryParameter(route?"dname":"poiname","选中的位置").appendQueryParameter("dev","1");
                if(route) safe.appendQueryParameter("t","0");
        return safe.build();
    }
}
