import java.net.MalformedURLException
import java.net.URL

private object DownloadManager {
    class Request(val url: String) {
        companion object { const val VISIBILITY_VISIBLE_NOTIFY_COMPLETED = 1 }
        fun addRequestHeader(name: String, value: String) {}
        fun setTitle(title: String) {}
        fun setDescription(description: String) {}
        fun allowScanningByMediaScanner() {}
        fun setNotificationVisibility(value: Int) {}
        fun setDestinationInExternalPublicDir(dir: String, name: String) {}
    }
}

private class RNCWebViewModule {
    private lateinit var pending: DownloadManager.Request
    fun setDownloadRequest(request: DownloadManager.Request) { pending = request }
    fun grantFileDownloaderPermissions(message: String, error: String) = true
    fun downloadFile(message: String) { println(pending.url) }
}

private val WebView.reactApplicationContext get() = this
private fun WebView.getNativeModule(type: Class<*>) = RNCWebViewModule()
private object Uri { fun parse(url: String) = url }
private object URLUtil { fun guessFileName(url: String, disposition: String, type: String) = "notes.pdf" }
private object Environment { const val DIRECTORY_DOWNLOADS = "Downloads" }
private object CookieManager {
    fun getInstance() = this
    fun getCookie(url: String) = ""
}
private const val TAG = "WebView"
private object Log { fun w(tag: String, message: String, error: Exception) { throw error } }
private val invalidCharRegex = Regex("/")
private fun getDownloadingMessageOrDefault() = "Downloading"
private fun getLackPermissionToDownloadMessageOrDefault() = "Denied"

private fun interface DownloadListener {
    fun start(url: String, agent: String, disposition: String, type: String, length: Long)
}

private fun WebView.setDownloadListener(listener: DownloadListener) {
    download = java.util.function.Consumer { listener.start(it, TAG, "", "application/pdf", 10) }
}

private fun register(webView: WebView) {
    // Download listener
}

private fun mount(view: WebView, source: Map<String, String>) {
    // Window source
}

private fun Map<String, String>.getString(key: String) = get(key)

fun main(args: Array<String>) {
    val chrome = RNCWebChromeClient()
    repeat(2) {
        check(chrome.onCreateWindow(chrome.mWebView, false, true, Message(args.single())))
        val child = WebView()
        register(child)
        mount(child, mapOf("uri" to readln(), "baseUrl" to readln()))
    }
}
