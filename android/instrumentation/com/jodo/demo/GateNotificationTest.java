package com.jodo.demo;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.service.notification.StatusBarNotification;
import android.support.customtabs.trusted.ITrustedWebActivityService;

import androidx.browser.trusted.Token;
import androidx.browser.trusted.TrustedWebActivityService;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.google.androidbrowserhelper.trusted.SharedPreferencesTokenStore;

import org.junit.Test;
import org.junit.runner.RunWith;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

@RunWith(AndroidJUnit4.class)
public final class GateNotificationTest {
    @Test public void delegatedDecisionKeepsBrowserIntentsAndHonoursQuietUpdates() throws Exception {
        assumeTrue(Build.VERSION.SDK_INT >= 31);
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        if (Build.VERSION.SDK_INT >= 33) {
            InstrumentationRegistry.getInstrumentation().getUiAutomation()
                    .grantRuntimePermission(app.getPackageName(), Manifest.permission.POST_NOTIFICATIONS);
        }
        NotificationManager manager = app.getSystemService(NotificationManager.class);
        SharedPreferencesTokenStore tokens = new SharedPreferencesTokenStore(app);
        Token previous = tokens.load();
        ArrayBlockingQueue<ITrustedWebActivityService> bound = new ArrayBlockingQueue<>(1);
        ServiceConnection connection = new ServiceConnection() {
            public void onServiceConnected(ComponentName name, IBinder binder) {
                bound.offer(ITrustedWebActivityService.Stub.asInterface(binder));
            }
            public void onServiceDisconnected(ComponentName name) {}
        };
        String tag = "p#https://jodo-private-demo.vercel.app/#jodo-gate-test";
        String quietTag = tag.replace("gate-test", "gate-quiet-test");
        Intent launch = new Intent(app, MainActivity.class);
        PendingIntent open = PendingIntent.getActivity(app, 0, launch, PendingIntent.FLAG_IMMUTABLE);
        PendingIntent approved = PendingIntent.getBroadcast(app, 1, new Intent("gate.test.approve")
                .setPackage(app.getPackageName()), PendingIntent.FLAG_IMMUTABLE);
        PendingIntent denied = PendingIntent.getBroadcast(app, 2, new Intent("gate.test.deny")
                .setPackage(app.getPackageName()), PendingIntent.FLAG_IMMUTABLE);
        boolean connected = false;
        try {
            // Represent a provider trusted by this isolated test installation.
            tokens.store(Token.create(app.getPackageName(), app.getPackageManager()));
            connected = app.bindService(new Intent(app, GateNotificationService.class)
                            .setAction(TrustedWebActivityService.ACTION_TRUSTED_WEB_ACTIVITY_SERVICE),
                    connection, Context.BIND_AUTO_CREATE);
            assertTrue(connected);
            ITrustedWebActivityService service = bound.poll(10, TimeUnit.SECONDS);
            assertNotNull(service);
            Notification.Builder original = new Notification.Builder(app, "browser-channel")
                    .setSmallIcon(R.drawable.ic_gate_notification).setContentTitle("Gate")
                    .setContentIntent(open).setDeleteIntent(open)
                    .addAction(new Notification.Action.Builder(null, "Approve entry", approved).build())
                    .addAction(new Notification.Action.Builder(null, "Deny entry", denied).build());
            Notification posted = deliver(service, manager, tag, original.build());
            assertEquals(open, posted.contentIntent);
            assertEquals(open, posted.deleteIntent);
            assertEquals(approved, posted.actions[0].actionIntent);
            assertEquals(denied, posted.actions[1].actionIntent);
            assertTrue(posted.actions[0].isAuthenticationRequired());
            assertTrue(posted.actions[1].isAuthenticationRequired());
            assertEquals(Notification.VISIBILITY_PRIVATE, posted.visibility);
            assertNotNull(posted.publicVersion);
            assertNull(posted.publicVersion.actions);
            NotificationChannel arrival = manager.getNotificationChannel(posted.getChannelId());
            assertEquals(NotificationManager.IMPORTANCE_HIGH, arrival.getImportance());
            assertEquals(Uri.parse("android.resource://com.jodo.demo/raw/jodo_gate"), arrival.getSound());
            Notification quiet = deliver(service, manager, quietTag, original.build());
            assertNull(manager.getNotificationChannel(quiet.getChannelId()).getSound());
            Notification receipt = new Notification.Builder(app, "browser-channel")
                    .setSmallIcon(R.drawable.ic_gate_notification).setContentTitle("Entry approved")
                    .setContentIntent(open).build();
            assertNull(receipt.actions);
            Notification feedback = deliver(service, manager, tag, receipt);
            assertEquals(quiet.getChannelId(), feedback.getChannelId());
        } finally {
            manager.cancel(tag, 381);
            manager.cancel(quietTag, 381);
            if (connected) app.unbindService(connection);
            tokens.store(previous);
        }
    }

    private static Notification deliver(ITrustedWebActivityService service, NotificationManager manager,
                                        String tag, Notification source) throws Exception {
        Bundle envelope = new Bundle();
        String key = "android.support.customtabs.trusted.";
        envelope.putString(key + "PLATFORM_TAG", tag);
        envelope.putInt(key + "PLATFORM_ID", 381);
        envelope.putString(key + "CHANNEL_NAME", "JODO web");
        long serial = android.os.SystemClock.elapsedRealtimeNanos();
        source.extras.putLong("jodo.test.serial", serial);
        envelope.putParcelable(key + "NOTIFICATION", source);
        assertTrue(service.notifyNotificationWithChannel(envelope).getBoolean(key + "NOTIFICATION_SUCCESS"));
        long deadline = android.os.SystemClock.elapsedRealtime() + 3000;
        while (android.os.SystemClock.elapsedRealtime() < deadline) {
            for (StatusBarNotification item : manager.getActiveNotifications()) {
                if (item.getId() == 381 && tag.equals(item.getTag())
                        && item.getNotification().extras.getLong("jodo.test.serial") == serial) {
                    return item.getNotification();
                }
            }
            Thread.sleep(20);
        }
        throw new AssertionError("Android did not post the notification");
    }
}
