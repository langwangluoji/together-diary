package app.together.diary;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.List;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONArray;
import org.json.JSONObject;

final class TrackQueue extends SQLiteOpenHelper {
    private static final String ALIAS = "together.diary.tracks.v1";
    private static TrackQueue instance;

    static synchronized TrackQueue open(Context context) {
        if (instance == null) instance = new TrackQueue(context.getApplicationContext());
        return instance;
    }

    private TrackQueue(Context context) {
        super(context, "private_tracks.db", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE points (id TEXT PRIMARY KEY, owner TEXT NOT NULL, iv BLOB NOT NULL, payload BLOB NOT NULL)");
        db.execSQL("CREATE INDEX owner_points ON points(owner)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int from, int to) {
        throw new IllegalStateException("Unsupported track schema upgrade");
    }

    private static synchronized SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        SecretKey existing = (SecretKey) store.getKey(ALIAS, null);
        if (existing != null) return existing;
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return generator.generateKey();
    }

    private static byte[] binding(String owner, String id) {
        return (owner + "/" + id).getBytes(StandardCharsets.UTF_8);
    }

    void append(String owner, JSONObject point) throws Exception {
        String id = point.getString("id");
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key());
        cipher.updateAAD(binding(owner, id));
        ContentValues row = new ContentValues();
        row.put("id", id);
        row.put("owner", owner);
        row.put("iv", cipher.getIV());
        row.put("payload", cipher.doFinal(point.toString().getBytes(StandardCharsets.UTF_8)));
        getWritableDatabase().insertOrThrow("points", null, row);
    }

    JSONArray read(String owner, int limit) throws Exception {
        JSONArray out = new JSONArray();
        try (Cursor rows = getReadableDatabase().query("points", new String[]{"id","iv","payload"},
                "owner=?", new String[]{owner}, null, null, "rowid ASC", Integer.toString(limit))) {
            SecretKey secret = rows.getCount() == 0 ? null : key();
            while (rows.moveToNext()) {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.DECRYPT_MODE, secret, new GCMParameterSpec(128, rows.getBlob(1)));
                cipher.updateAAD(binding(owner, rows.getString(0)));
                out.put(new JSONObject(new String(cipher.doFinal(rows.getBlob(2)), StandardCharsets.UTF_8)));
            }
        }
        return out;
    }

    int count(String owner) {
        try (Cursor rows = getReadableDatabase().rawQuery("SELECT COUNT(*) FROM points WHERE owner=?", new String[]{owner})) {
            rows.moveToFirst();
            return rows.getInt(0);
        }
    }

    void acknowledge(String owner, List<String> ids) {
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try {
            for (String id : ids) db.delete("points", "owner=? AND id=?", new String[]{owner, id});
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }
}

