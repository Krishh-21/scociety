package com.jodo.demo;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.TextView;

import androidx.browser.customtabs.CustomTabsCallback;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import androidx.core.view.ViewCompat;
import com.google.androidbrowserhelper.trusted.TwaLauncher;

import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Shares the system browser's sign-in and Web Push registration with JODO. */
public final class MainActivity extends Activity {
    private static final Uri HOME = Uri.parse("https://jodo-private-demo.vercel.app/");
    private static final int EXPORT_SOUND = 1;
    private final ExecutorService files = Executors.newSingleThreadExecutor();
    private TwaLauncher launcher;
    private MediaPlayer preview;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_main);
        launcher = new TwaLauncher(this);
        findViewById(R.id.open_jodo).setOnClickListener(view -> openJodo(HOME));
        findViewById(R.id.save_chime).setOnClickListener(view -> saveChime());
        findViewById(R.id.preview_chime).setOnClickListener(view -> togglePreview());
        ViewCompat.setAccessibilityHeading(findViewById(R.id.chime_heading), true);

        if (savedInstanceState == null) {
            Uri incoming = getIntent().getData();
            if (Intent.ACTION_VIEW.equals(getIntent().getAction()) && incoming != null
                    && HOME.getScheme().equals(incoming.getScheme())
                    && HOME.getAuthority().equals(incoming.getAuthority())) {
                openJodo(incoming);
            } else if (getPreferences(MODE_PRIVATE).getBoolean("opened", false)) {
                openJodo(HOME);
            }
        }
    }

    private void togglePreview() {
        if (preview != null) {
            stopPreview();
            return;
        }
        try {
            AudioAttributes media = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            preview = MediaPlayer.create(this, R.raw.jodo_gate, media, AudioManager.AUDIO_SESSION_ID_GENERATE);
            if (preview == null) {
                showSoundStatus(R.string.preview_gate_error);
                return;
            }
            preview.setOnCompletionListener(player -> stopPreview());
            preview.setOnErrorListener((player, what, extra) -> {
                stopPreview();
                showSoundStatus(R.string.preview_gate_error);
                return true;
            });
            preview.start();
            Button button = findViewById(R.id.preview_chime);
            button.setText(R.string.stop_gate_sound);
            button.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.gate_stop, 0, 0, 0);
        } catch (RuntimeException unavailable) {
            stopPreview();
            showSoundStatus(R.string.preview_gate_error);
        }
    }

    private void stopPreview() {
        if (preview == null) return;
        preview.setOnCompletionListener(null);
        preview.setOnErrorListener(null);
        preview.release();
        preview = null;
        Button button = findViewById(R.id.preview_chime);
        button.setText(R.string.preview_gate_sound);
        button.setCompoundDrawablesRelativeWithIntrinsicBounds(R.drawable.gate_play, 0, 0, 0);
    }

    private void showSoundStatus(int message) {
        TextView status = findViewById(R.id.sound_status);
        status.setVisibility(View.VISIBLE);
        status.setText(message);
    }

    private void openJodo(Uri uri) {
        View error = findViewById(R.id.browser_error);
        error.setVisibility(View.GONE);
        // The helper records the selected browser's signing token. The delegated
        // service only accepts that provider. The browser checks the web origin.
        launcher.launch(new TrustedWebActivityIntentBuilder(uri), new CustomTabsCallback(), null,
                () -> getPreferences(MODE_PRIVATE).edit().putBoolean("opened", true).apply(),
                (context, builder, provider, done) -> {
                    if (provider == null) {
                        error.setVisibility(View.VISIBLE);
                        return;
                    }
                    try {
                        TwaLauncher.CCT_FALLBACK_STRATEGY.launch(context, builder, provider, done);
                    } catch (ActivityNotFoundException missing) {
                        error.setVisibility(View.VISIBLE);
                    }
                });
    }

    private void saveChime() {
        if (Build.VERSION.SDK_INT >= 29) {
            writeSound(null);
        } else {
            Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("audio/wav").putExtra(Intent.EXTRA_TITLE, GateSound.FILE);
            try {
                startActivityForResult(pick, EXPORT_SOUND);
            } catch (ActivityNotFoundException missing) {
                showSoundStatus(R.string.gate_sound_error);
            }
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == EXPORT_SOUND && result == RESULT_OK && data != null && data.getData() != null) {
            writeSound(data.getData());
        }
    }

    private void writeSound(Uri document) {
        Button button = findViewById(R.id.save_chime);
        button.setEnabled(false);
        button.setText(R.string.saving_gate_sound);
        files.execute(() -> {
            int result;
            try {
                if (document == null && Build.VERSION.SDK_INT >= 29) {
                    GateSound.install(this);
                    result = R.string.gate_sound_saved;
                } else {
                    GateSound.write(this, document);
                    result = R.string.gate_sound_exported;
                }
            } catch (IOException | RuntimeException failure) {
                result = R.string.gate_sound_error;
            }
            final int message = result;
            runOnUiThread(() -> {
                if (isDestroyed()) return;
                showSoundStatus(message);
                button.setText(R.string.save_gate_sound);
                button.setEnabled(true);
            });
        });
    }

    @Override
    protected void onPause() {
        stopPreview();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        launcher.destroy();
        files.shutdown();
        super.onDestroy();
    }
}
