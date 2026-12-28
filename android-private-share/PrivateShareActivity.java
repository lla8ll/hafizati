package com.threebot.hafizati;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipDescription;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.os.PersistableBundle;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Receives text/plain in a native screen, independently of the web service
 * worker. The incoming Intent is never forwarded. Only an explicit user tap
 * copies to the OS clipboard or launches the regular app entry point.
 */
public final class PrivateShareActivity extends Activity {
    private PrivateShareDraft draft;

    @Override public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        if (savedInstanceState != null && savedInstanceState.containsKey("draft-text")) {
            draft = new PrivateShareDraft(savedInstanceState.getString("draft-text"),
                    savedInstanceState.getString("draft-title", ""));
        } else {
            try {
                Intent incoming = getIntent();
                CharSequence plain = null;
                ClipData clip = incoming.getClipData();
                // Only inspect in-memory plain text, never dereference URI or Intent clips.
                if (clip != null && clip.getItemCount() == 1)
                    plain = clip.getItemAt(0).getText();
                draft = PrivateShareDraft.from(incoming.getAction(), incoming.getType(),
                    incoming.getCharSequenceExtra(Intent.EXTRA_TEXT),
                    incoming.getCharSequenceExtra(Intent.EXTRA_SUBJECT), plain);
            } catch (RuntimeException ignored) {
                draft = null;
            }
        }
        render();
    }

    private int dp(int n) {
        return Math.round(n * getResources().getDisplayMetrics().density);
    }

    private TextView text(String value, int size) {
        TextView view = new TextView(this);
        view.setTextSize(size);
        view.setText(value);
        view.setTextDirection(View.TEXT_DIRECTION_FIRST_STRONG);
        view.setPadding(0, dp(8), 0, dp(8));
        return view;
    }

    private void button(LinearLayout parent, String label, Runnable onClick) {
        Button button = new Button(this);
        button.setText(label);
        button.setOnClickListener(v -> onClick.run());
        parent.addView(button, new LinearLayout.LayoutParams(-1, -2));
    }

    private void render() {
        ScrollView scroll = new ScrollView(this);
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
        content.setPadding(dp(20), dp(16), dp(20), dp(16));
        scroll.addView(content);
        setContentView(scroll);
        content.addView(text("مشاركة محلية آمنة | حافظتي", 22));
        if (draft == null || draft.text == null) {
            content.addView(text("لم يصل نص صالح. أعد المشاركة أو افتح حافظتي والصق النص يدويًا.", 16));
            button(content, "فتح حافظتي", this::openApp);
            button(content, "إغلاق", this::finish);
            return;
        }
        content.addView(text("هذا النص موجود على جهازك فقط. راجعه ثم انسخه باختيارك، وافتح حافظتي واضغط لصق من الحافظة. لن يُحفظ تلقائيًا.", 15));
        if (!draft.title.isEmpty()) {
            TextView title = text(draft.title, 18);
            title.setTextIsSelectable(true);
            content.addView(title);
            button(content, "نسخ العنوان", () -> copy(draft.title));
        }
        TextView preview = text(draft.text, 16);
        preview.setTextIsSelectable(true);
        content.addView(preview);
        button(content, "نسخ النص", () -> copy(draft.text));
        button(content, "نسخ النص وفتح حافظتي", () -> { if (copy(draft.text)) openApp(); });
        button(content, "فتح حافظتي دون نسخ", this::openApp);
        button(content, "إلغاء وإغلاق المسودة", this::finish);
    }

    private boolean copy(String value) {
        try {
            ClipboardManager clipboard = (ClipboardManager) getSystemService(CLIPBOARD_SERVICE);
            if (clipboard == null) throw new IllegalStateException();
            ClipData clip = ClipData.newPlainText("حافظتي", value);
            if (Build.VERSION.SDK_INT >= 33) {
                PersistableBundle flags = new PersistableBundle();
                flags.putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true);
                clip.getDescription().setExtras(flags);
            }
            clipboard.setPrimaryClip(clip);
            Toast.makeText(this, "تم النسخ على جهازك", Toast.LENGTH_SHORT).show();
            return true;
        } catch (RuntimeException ignored) {
            Toast.makeText(this, "تعذّر النسخ. يبقى النص هنا؛ حدده وانسخه يدويًا.", Toast.LENGTH_LONG).show();
            return false;
        }
    }

    private void openApp() {
        try {
            Intent launcher = getPackageManager().getLaunchIntentForPackage(getPackageName());
            ComponentName target = launcher == null ? null : launcher.getComponent();
            if (target == null || !getPackageName().equals(target.getPackageName())
                    || getClass().getName().equals(target.getClassName())) {
                throw new IllegalStateException();
            }
            // Start a new, clean launcher intent. Never reuse the inbound share.
            Intent clean = new Intent(Intent.ACTION_MAIN)
                    .addCategory(Intent.CATEGORY_LAUNCHER).setComponent(target);
            startActivity(clean);
        } catch (RuntimeException ignored) {
            Toast.makeText(this, "تعذّر فتح حافظتي. لم تُرسل المسودة، ويمكنك نسخها.", Toast.LENGTH_LONG).show();
        }
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        // Keep large inbound extras in the original Intent rather than duplicating them in Binder state.
        if (draft != null && draft.text != null && draft.text.length() + draft.title.length() <= 65536) {
            state.putString("draft-text", draft.text);
            state.putString("draft-title", draft.title);
        }
    }
}
