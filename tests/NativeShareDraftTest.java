import java.nio.file.*;
import java.net.*;
import java.lang.reflect.*;
import javax.tools.ToolProvider;

class NativeShareDraftTest {
    public static void main(String[] args) throws Exception {
        Path out = Files.createTempDirectory("share-test");
        try {
            int status = ToolProvider.getSystemJavaCompiler().run(null, null, null, "-d", out.toString(), args[0]);
            if (status != 0) throw new AssertionError("compile failed");
            try (URLClassLoader loader = new URLClassLoader(new URL[]{out.toUri().toURL()})) {
                Class<?> type = loader.loadClass("com.threebot.hafizati.PrivateShareDraft");
                Method read = type.getMethod("from", String.class, String.class, CharSequence.class, CharSequence.class, CharSequence.class);
                Field text = type.getField("text"), title = type.getField("title");
                String action = "android.intent.action.SEND", marker = "  عربي 🧪✨\nنص  ";
                // The pure input boundary does not depend on web/worker state or connectivity.
                for (String state : new String[]{"cold", "warm", "offline"}) {
                    Object draft = read.invoke(null, action, "text/plain", marker, "عنوان", null);
                    if (!marker.equals(text.get(draft)) || !"عنوان".equals(title.get(draft)))
                        throw new AssertionError("lost text in " + state);
                }
                Object clip = read.invoke(null, action, "text/plain", null, null, marker);
                if (!marker.equals(text.get(clip))) throw new AssertionError("lost plain clip");
                if (read.invoke(null, action, "image/png", marker, null, null) != null
                    || read.invoke(null, "android.intent.action.VIEW", "text/plain", marker, null, null) != null
                    || read.invoke(null, action, "text/plain", "  ", null, null) != null)
                    throw new AssertionError("accepted unsupported input");
                // Preserve data across a local restored draft, not a network request.
                Object restored = type.getConstructor(String.class, String.class).newInstance(marker, "عنوان");
                if (!marker.equals(text.get(restored))) throw new AssertionError("lost restored draft");
                System.out.println("native draft assertions passed");
            }
        } finally {
            try (var files = Files.walk(out)) {
                for (Path f : files.sorted(java.util.Comparator.reverseOrder()).toList()) Files.deleteIfExists(f);
            }
        }
    }
}
