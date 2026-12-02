package com.jodo.demo;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.ContentResolver;
import android.content.pm.PackageManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import androidx.annotation.RequiresApi;
import androidx.core.app.NotificationManagerCompat;
import com.google.androidbrowserhelper.trusted.DelegationService;

/** The browser supplies the actual click and action PendingIntents and verifies the site. */
public final class GateNotificationService extends DelegationService {
    private static final String GATE = "jodo_gate_arrivals_v1";
    private static final String QUIET = "jodo_gate_updates_v1";
    private static final String TAG_MARKER = "jodo-gate-";

    @Override
    public boolean onAreNotificationsEnabled(String channelName) {
        if (!super.onAreNotificationsEnabled(channelName)) return false;
        if (Build.VERSION.SDK_INT < 26) return true;
        NotificationChannel channel = getSystemService(NotificationManager.class).getNotificationChannel(GATE);
        return channel == null || channel.getImportance() != NotificationManager.IMPORTANCE_NONE;
    }

    @Override
    public boolean onNotifyNotificationWithChannel(String tag, int id, Notification source, String channelName) {
        if (!tag.contains(TAG_MARKER)) return super.onNotifyNotificationWithChannel(tag, id, source, channelName);
        if ((Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED)
                || !NotificationManagerCompat.from(this).areNotificationsEnabled()) return false;

        // Browsers may append their own notification-settings action to feedback.
        // Only the paired resident decisions make a gate ticket actionable.
        boolean actionable = hasDecisionActions(source.actions);
        boolean ring = actionable && !tag.contains("jodo-gate-quiet-");
        NotificationManager manager = getSystemService(NotificationManager.class);
        Uri sound = new Uri.Builder().scheme(ContentResolver.SCHEME_ANDROID_RESOURCE)
                .authority(getPackageName()).appendPath("raw").appendPath("jodo_gate").build();
        Notification notification;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = ensureChannel(manager, ring, sound);
            if (channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
            Notification.Builder builder = Notification.Builder.recoverBuilder(this, source)
                    .setChannelId(channel.getId())
                    .setVisibility(Notification.VISIBILITY_SECRET)
                    .setOnlyAlertOnce(true);
            if (ring) builder.setGroupAlertBehavior(Notification.GROUP_ALERT_ALL);
            if (actionable && Build.VERSION.SDK_INT >= 31) {
                builder.setVisibility(Notification.VISIBILITY_PRIVATE);
                builder.setPublicVersion(new Notification.Builder(this, channel.getId())
                        .setSmallIcon(R.drawable.ic_gate_notification)
                        .setContentTitle(getString(R.string.gate_title)).build());
                protectActions(builder, source.actions);
            }
            notification = builder.build();
        } else {
            // Android 6 lacks recoverBuilder. Cloning retains content/delete and action intents.
            notification = source.clone();
            notification.defaults &= ~(Notification.DEFAULT_SOUND | Notification.DEFAULT_VIBRATE);
            notification.sound = ring ? sound : null;
            notification.vibrate = null;
            notification.audioAttributes = audioAttributes();
            notification.priority = ring ? Notification.PRIORITY_HIGH : Notification.PRIORITY_LOW;
            notification.visibility = Notification.VISIBILITY_SECRET;
            notification.flags |= Notification.FLAG_ONLY_ALERT_ONCE;
        }
        manager.notify(tag, id, notification);
        return true;
    }

    private static boolean hasDecisionActions(Notification.Action[] actions) {
        boolean approve = false, deny = false;
        if (actions != null) {
            for (Notification.Action action : actions) {
                if (action == null || action.title == null || action.actionIntent == null) continue;
                approve |= "Approve entry".contentEquals(action.title);
                deny |= "Deny entry".contentEquals(action.title);
            }
        }
        return approve && deny;
    }

    @RequiresApi(31)
    private static void protectActions(Notification.Builder builder, Notification.Action[] original) {
        Notification.Action[] actions = new Notification.Action[original.length];
        for (int i = 0; i < original.length; i++) {
            actions[i] = new Notification.Action.Builder(original[i]).setAuthenticationRequired(true).build();
        }
        builder.setActions(actions);
    }

    private static AudioAttributes audioAttributes() {
        return new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
    }

    @RequiresApi(26)
    private NotificationChannel ensureChannel(NotificationManager manager, boolean ring, Uri sound) {
        String id = ring ? GATE : QUIET;
        NotificationChannel saved = manager.getNotificationChannel(id);
        if (saved != null) return saved; // Preserve the resident's chosen sound, volume and importance.
        NotificationChannel channel = new NotificationChannel(id,
                getString(ring ? R.string.gate_channel : R.string.gate_quiet_channel),
                ring ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_LOW);
        channel.setSound(ring ? sound : null, audioAttributes());
        channel.setLockscreenVisibility(Build.VERSION.SDK_INT >= 31
                ? Notification.VISIBILITY_PRIVATE : Notification.VISIBILITY_SECRET);
        manager.createNotificationChannel(channel);
        return manager.getNotificationChannel(id);
    }
}
