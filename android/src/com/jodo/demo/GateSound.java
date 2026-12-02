package com.jodo.demo;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.MediaStore;
import androidx.annotation.RequiresApi;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

final class GateSound {
    static final String FILE = "JODO Gate.wav";

    private GateSound() {}

    @RequiresApi(29)
    static synchronized void install(Context context) throws IOException {
        ContentResolver resolver = context.getContentResolver();
        Uri audio = MediaStore.Audio.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY);
        String directory = Environment.DIRECTORY_NOTIFICATIONS + "/JODO/";
        Uri item = null;
        // Resume a file interrupted before publication so Android doesn't append "(1)".
        try (Cursor saved = resolver.query(MediaStore.setIncludePending(audio),
                new String[]{MediaStore.Audio.Media._ID, MediaStore.Audio.Media.IS_PENDING},
                MediaStore.Audio.Media.DISPLAY_NAME + " = ? AND " + MediaStore.Audio.Media.RELATIVE_PATH + " = ?",
                new String[]{FILE, directory}, null)) {
            if (saved != null && saved.moveToFirst()) {
                if (saved.getInt(1) == 0) return;
                item = ContentUris.withAppendedId(audio, saved.getLong(0));
            }
        }
        ContentValues values = new ContentValues();
        values.put(MediaStore.Audio.Media.DISPLAY_NAME, FILE);
        values.put(MediaStore.Audio.Media.TITLE, "JODO Gate");
        values.put(MediaStore.Audio.Media.MIME_TYPE, "audio/wav");
        values.put(MediaStore.Audio.Media.RELATIVE_PATH, directory);
        values.put(MediaStore.Audio.Media.IS_NOTIFICATION, 1);
        values.put(MediaStore.Audio.Media.IS_MUSIC, 0);
        values.put(MediaStore.Audio.Media.IS_PENDING, 1);
        if (item == null) item = resolver.insert(audio, values);
        if (item == null) throw new IOException("Cannot create sound");
        boolean published = false;
        try {
            write(context, item);
            values.clear();
            values.put(MediaStore.Audio.Media.IS_PENDING, 0);
            if (resolver.update(item, values, null, null) != 1) throw new IOException("Cannot publish sound");
            published = true;
        } finally {
            if (!published) resolver.delete(item, null, null);
        }
    }

    static void write(Context context, Uri item) throws IOException {
        if (item == null) throw new IOException("No sound destination");
        try (InputStream in = context.getResources().openRawResource(R.raw.jodo_gate);
             OutputStream out = context.getContentResolver().openOutputStream(item, "wt")) {
            if (out == null) throw new IOException("Cannot open destination");
            byte[] buffer = new byte[8192];
            int n;
            while ((n = in.read(buffer)) != -1) out.write(buffer, 0, n);
        }
    }
}
