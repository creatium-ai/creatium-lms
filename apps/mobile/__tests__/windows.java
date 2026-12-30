// Android keeps the original request until the transport receives a child view.
class Message {
    final WebView.WebViewTransport obj = new WebView.WebViewTransport();
    final String file;

    Message(String file) { this.file = file; }
    void sendToTarget() { obj.view.download.accept(file); }
}

class WebView {
    String lmsOrigin;
    java.util.function.Consumer<String> download;
    void post(Runnable action) { action.run(); }
    void postDelayed(Runnable action, long delay) {}
    void dispatchEvent(WebView view, TopOpenWindowEvent event) {
        System.out.println(event.data().get("targetUrl"));
    }

    static class WebViewTransport {
        WebView view;
        void setWebView(WebView child) { view = child; }
    }
}

class WritableMap extends java.util.HashMap<String, String> {
    void putString(String name, String value) { put(name, value); }
}
class Arguments {
    static WritableMap createMap() { return new WritableMap(); }
}
class RNCWebViewWrapper {
    static int getReactTagFromWebView(WebView view) { return 1; }
}
record TopOpenWindowEvent(int tag, WritableMap data) {}

abstract class Chrome {
    abstract boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, Message message);
}

class RNCWebChromeClient extends Chrome {
    final boolean mHasOnOpenWindowEvent = true;
    final WebView mWebView = new WebView();

    // Window methods
}
