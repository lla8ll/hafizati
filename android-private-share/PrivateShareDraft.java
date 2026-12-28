package com.threebot.hafizati;

/** Pure input boundary for the private Android share screen. No I/O. */
public final class PrivateShareDraft {
    public final String text;
    public final String title;

    public PrivateShareDraft(String text, String title) {
        this.text = text;
        this.title = title == null ? "" : title;
    }

    public static PrivateShareDraft from(String action, String mime, CharSequence text,
                                         CharSequence title, CharSequence plainClip) {
        if (!"android.intent.action.SEND".equals(action) || !"text/plain".equalsIgnoreCase(mime))
            return null;
        String value = text == null ? null : text.toString();
        if (value == null || value.trim().isEmpty())
            value = plainClip == null ? null : plainClip.toString();
        if (value == null || value.trim().isEmpty()) return null;
        // Keep the exact text and title (including Arabic, emoji and whitespace).
        return new PrivateShareDraft(value, title == null ? "" : title.toString());
    }
}
