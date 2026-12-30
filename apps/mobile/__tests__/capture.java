// The app's own permission code with a pretend Android around it.
import java.util.*;

class Capture {
    interface PermissionListener {
        boolean onRequestPermissionsResult(int code, String[] permissions, int[] results);
    }
    static class PackageManager { static final int PERMISSION_GRANTED = 0; }
    static class Manifest {
        static class permission {
            static final String RECORD_AUDIO = "RECORD_AUDIO";
            static final String CAMERA = "CAMERA";
            static final String ACCESS_FINE_LOCATION = "LOCATION";
        }
    }
    static class ContextCompat {
        static int checkSelfPermission(Object context, String permission) {
            return allowed.contains(permission) ? 0 : -1;
        }
    }
    static class PermissionRequest {
        static final String RESOURCE_AUDIO_CAPTURE = "audio";
        static final String RESOURCE_VIDEO_CAPTURE = "video";
        static final String RESOURCE_PROTECTED_MEDIA_ID = "protected";
        record Origin(String scheme, String authority) {
            String getScheme() { return scheme; }
            String getAuthority() { return authority; }
        }
        Origin getOrigin() { return new Origin("https", "learn.example.org"); }
        String[] getResources() { return resources; }
        void grant(String[] devices) { System.out.println("grant " + String.join(" ", devices)); }
        void deny() { System.out.println("deny"); }
    }
    static class Activity {}
    static class Context { Activity getCurrentActivity() { return new Activity(); } }
    static class View {
        String lmsOrigin = "https://learn.example.org";
        String url = lmsOrigin + "/learner/first";
        String getUrl() { return url; }
        Context getThemedReactContext() { return new Context(); }
    }
    static class Geo { void invoke(String origin, boolean yes, boolean keep) {} }

    static Set<String> allowed;
    static String[] resources;
    final View mWebView = new View();
    final boolean mAllowsProtectedMedia = false;
    boolean permissionsRequestShown;
    List<String> grantedPermissions;
    List<String> pendingPermissions = new ArrayList<>();
    PermissionRequest permissionRequest;
    Geo geolocationPermissionCallback;
    String geolocationPermissionOrigin;

    void requestPermissions(List<String> permissions) {
        permissionsRequestShown = true;
        System.out.println("android " + String.join(" ", permissions));
    }

    // Capture methods

    // Arguments: what the page asks for, what the app may use, the answers to Android, the next page.
    public static void main(String[] args) {
        resources = args[0].split(",");
        allowed = new HashSet<>(List.of(args[1].split(",")));
        Capture app = new Capture();
        app.onPermissionRequest(new PermissionRequest());
        if (!app.permissionsRequestShown) return;
        if (args.length > 3) app.mWebView.url = args[3];
        String[] asked = Arrays.stream(resources)
            .map(one -> one.equals("audio") ? "RECORD_AUDIO" : "CAMERA")
            .filter(one -> !allowed.contains(one)).toArray(String[]::new);
        int[] answers = Arrays.stream(args[2].split(",")).mapToInt(Integer::parseInt).toArray();
        app.webviewPermissionsListener.onRequestPermissionsResult(1, asked, answers);
    }
}
