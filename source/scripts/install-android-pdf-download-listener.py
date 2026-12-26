#!/usr/bin/env python3
"""Install a restricted Android DownloadManager handler into generated Capacitor MainActivity."""
from pathlib import Path
import re
import sys

if len(sys.argv) != 3:
    raise SystemExit("Usage: install-android-pdf-download-listener.py <allowed-url-prefix> <description>")

allowed_prefix, description = sys.argv[1], sys.argv[2]
root = Path("android/app/src/main/java")
files = list(root.rglob("MainActivity.java")) + list(root.rglob("MainActivity.kt"))
if len(files) != 1:
    raise SystemExit(f"Expected one generated MainActivity.java or MainActivity.kt, found {len(files)}")

path = files[0]
source = path.read_text()
if "setDownloadListener" in source:
    raise SystemExit("Download listener already exists; refusing to patch twice.")

imports = [
    "android.app.DownloadManager",
    "android.content.Context",
    "android.net.Uri",
    "android.os.Bundle",
    "android.os.Environment",
    "android.webkit.CookieManager",
    "android.webkit.URLUtil",
]
for name in imports:
    line = f"import {name}" + (";" if path.suffix == ".java" else "")
    if line not in source:
        package = re.search(r"^package[ \t]+[^\r\n;]+;?[ \t]*$", source, re.MULTILINE)
        if package:
            source = source[:package.end()] + "\n" + line + source[package.end():]
        else:
            source = line + "\n" + source

if path.suffix == ".java":
    if not re.search(r"class\s+MainActivity\s+extends\s+BridgeActivity", source):
        raise SystemExit("Generated Java MainActivity does not extend BridgeActivity.")
    if "onCreate(" in source:
        raise SystemExit("Unexpected existing Java onCreate method; refusing an ambiguous patch.")
    method = f"""
    @Override
    public void onCreate(Bundle savedInstanceState) {{
        super.onCreate(savedInstanceState);
        if (getBridge() == null || getBridge().getWebView() == null) return;
        getBridge().getWebView().setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {{
            if (url == null || !url.startsWith("{allowed_prefix}")) return;
            DownloadManager manager = (DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE);
            if (manager == null) return;
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            String filename = URLUtil.guessFileName(url, contentDisposition, "application/pdf");
            request.setTitle(filename);
            request.setDescription("{description}");
            request.setMimeType("application/pdf");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
            String cookie = CookieManager.getInstance().getCookie(url);
            if (cookie != null) request.addRequestHeader("Cookie", cookie);
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent);
            manager.enqueue(request);
        }});
    }}
"""
    class_close = source.rfind("}")
    if class_close < 0:
        raise SystemExit("Java MainActivity class closing brace not found.")
    source = source[:class_close] + method + source[class_close:]
else:
    if not re.search(r"class\s+MainActivity\s*:\s*BridgeActivity", source):
        raise SystemExit("Generated Kotlin MainActivity does not extend BridgeActivity.")
    if "onCreate(" in source:
        raise SystemExit("Unexpected existing Kotlin onCreate method; refusing an ambiguous patch.")
    method = f"""
    override fun onCreate(savedInstanceState: Bundle?) {{
        super.onCreate(savedInstanceState)
        val webView = getBridge()?.webView ?: return
        webView.setDownloadListener {{ url, userAgent, contentDisposition, mimeType, contentLength ->
            if (url == null || !url.startsWith("{allowed_prefix}")) return@setDownloadListener
            val manager = getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return@setDownloadListener
            val request = DownloadManager.Request(Uri.parse(url))
            val filename = URLUtil.guessFileName(url, contentDisposition, "application/pdf")
            request.setTitle(filename)
            request.setDescription("{description}")
            request.setMimeType("application/pdf")
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename)
            val cookie = CookieManager.getInstance().getCookie(url)
            if (cookie != null) request.addRequestHeader("Cookie", cookie)
            if (userAgent != null) request.addRequestHeader("User-Agent", userAgent)
            manager.enqueue(request)
        }}
    }}
"""
    if re.search(r"class\s+MainActivity\s*:\s*BridgeActivity\(\)\s*$", source.rstrip()):
        source = re.sub(r"class\s+MainActivity\s*:\s*BridgeActivity\(\)\s*$", "class MainActivity : BridgeActivity() {\n" + method + "\n}", source.rstrip()) + "\n"
    else:
        class_close = source.rfind("}")
        if class_close < 0:
            raise SystemExit("Kotlin MainActivity class body not found.")
        source = source[:class_close] + method + source[class_close:]

if "setDownloadListener" not in source:
    raise SystemExit("Failed to install the Android DownloadManager listener.")
path.write_text(source)
print(f"Installed allow-listed DownloadManager handler in {path}.")
