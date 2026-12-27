#!/usr/bin/env python3
"""Install an allow-listed PDF DownloadManager handler in a generated Capacitor Android activity."""
from pathlib import Path
import re
import sys

if len(sys.argv) != 3:
    raise SystemExit("Usage: install-android-pdf-download-listener.py <allowed-url-prefix> <description>")

allowed_prefix, description = sys.argv[1], sys.argv[2]
if not allowed_prefix.startswith("https://swifthaul-sa.co.za/") or not allowed_prefix.endswith("/"):
    raise SystemExit("Only an official SwiftHaul HTTPS download path may be allow-listed.")

root = Path("android/app/src/main/java")
activities = list(root.rglob("MainActivity.java")) + list(root.rglob("MainActivity.kt"))
if len(activities) != 1:
    raise SystemExit(f"Expected exactly one generated MainActivity, found {len(activities)}")

path = activities[0]
source = path.read_text()
if "setDownloadListener" in source:
    raise SystemExit("A WebView download listener already exists; refusing to patch twice.")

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
    statement = f"import {name}" + (";" if path.suffix == ".java" else "")
    if statement not in source:
        package = re.search(r"^package[ \t]+[^\r\n;]+;?[ \t]*$", source, re.MULTILINE)
        if package:
            source = source[:package.end()] + "\n" + statement + source[package.end():]
        else:
            source = statement + "\n" + source

if path.suffix == ".java":
    if not re.search(r"class\s+MainActivity\s+extends\s+BridgeActivity", source):
        raise SystemExit("Generated Java MainActivity does not extend BridgeActivity.")
    handler = f"""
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
"""
    on_create = re.search(r"super\.onCreate\(savedInstanceState\);", source)
    if on_create:
        source = source[:on_create.end()] + "\n" + handler + source[on_create.end():]
    else:
        class_close = source.rfind("}")
        if class_close < 0:
            raise SystemExit("Java MainActivity class closing brace not found.")
        method = f"""
    @Override
    public void onCreate(Bundle savedInstanceState) {{
        super.onCreate(savedInstanceState);
{handler}    }}
"""
        source = source[:class_close] + method + source[class_close:]
else:
    if not re.search(r"class\s+MainActivity\s*:\s*BridgeActivity", source):
        raise SystemExit("Generated Kotlin MainActivity does not extend BridgeActivity.")
    handler = f"""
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
"""
    on_create = re.search(r"super\.onCreate\(savedInstanceState\)", source)
    if on_create:
        source = source[:on_create.end()] + "\n" + handler + source[on_create.end():]
    else:
        class_close = source.rfind("}")
        if class_close < 0:
            source = source.rstrip() + "\n"
            source += f"class MainActivity : BridgeActivity() {{\n    override fun onCreate(savedInstanceState: Bundle?) {{\n        super.onCreate(savedInstanceState)\n{handler}    }}\n}}\n"
        else:
            method = f"""
    override fun onCreate(savedInstanceState: Bundle?) {{
        super.onCreate(savedInstanceState)
{handler}    }}
"""
            source = source[:class_close] + method + source[class_close:]

if "setDownloadListener" not in source:
    raise SystemExit("Failed to install the PDF download listener.")
path.write_text(source)
print(f"Installed allow-listed SwiftHaul PDF DownloadManager handler in {path}.")
