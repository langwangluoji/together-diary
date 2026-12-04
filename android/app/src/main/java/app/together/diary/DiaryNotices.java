package app.together.diary;

import android.app.*;
import android.content.*;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

final class DiaryNotices {
    static final String CHANNEL="diary-updates";
    static final int ID=742;
    static void channels(Context c) {
        if(Build.VERSION.SDK_INT>=26) {
            NotificationChannel ch=new NotificationChannel(CHANNEL,"日记更新",NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("同一空间的日记更新提醒，不显示正文");
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
        }
    }
    static boolean allowed(Context c) {
        if(!NotificationManagerCompat.from(c).areNotificationsEnabled())return false;
        if(Build.VERSION.SDK_INT>=26){NotificationChannel ch=c.getSystemService(NotificationManager.class).getNotificationChannel(CHANNEL);if(ch!=null&&ch.getImportance()==NotificationManager.IMPORTANCE_NONE)return false;}
        return true;
    }
    static Notification build(Context c) {
        PendingIntent open=PendingIntent.getActivity(c,2,new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new NotificationCompat.Builder(c,CHANNEL).setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle("两人日记").setContentText("对方更新了日记，打开查看")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(open).build();
    }
    static void show(Context c) {channels(c);if(NotificationManagerCompat.from(c).areNotificationsEnabled())try{NotificationManagerCompat.from(c).notify(ID,build(c));}catch(SecurityException ignored){}}
    static void clear(Context c) {NotificationManagerCompat.from(c).cancel(ID);}
}
