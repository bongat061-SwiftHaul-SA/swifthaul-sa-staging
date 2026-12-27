#!/usr/bin/env python3
"""Install the minimal Android app-details Settings Capacitor plugin into a generated app."""
from pathlib import Path
import re

root = Path("android/app/src/main/java")
files = list(root.rglob("MainActivity.java")) + list(root.rglob("MainActivity.kt"))
if len(files) != 1:
    raise SystemExit(f"Expected exactly one generated MainActivity, found {len(files)}")
main = files[0]
source = main.read_text()
if main.suffix != ".java":
    raise SystemExit("This generated Android project is not using the expected Java MainActivity; refusing an unsafe patch.")
package_match = re.search(r"^package\s+([A-Za-z0-9_.]+)\s*;", source, re.MULTILINE)
if not package_match:
    raise SystemExit("Could not determine the generated Android package.")
package_name = package_match.group(1)
plugin = main.parent / "AndroidAppSettingsPlugin.java"
plugin_source = f"""package {package_name};

import android.content.Intent;
import android.net.Uri;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "AndroidAppSettings")
public class AndroidAppSettingsPlugin extends Plugin {{
    @PluginMethod
    public void openAppSettings(PluginCall call) {{
        try {{
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve(new JSObject().put("opened", true));
        }} catch (Exception error) {{
            call.reject("Unable to open Android app settings.", error);
        }}
    }}
}}
"""
if plugin.exists() and plugin.read_text() != plugin_source:
    raise SystemExit("An AndroidAppSettingsPlugin already exists with different contents.")
plugin.write_text(plugin_source)

registration = "registerPlugin(AndroidAppSettingsPlugin.class);"
if registration not in source:
    if "onCreate(" not in source:
        method = """
    @Override
    public void onCreate(android.os.Bundle savedInstanceState) {
        registerPlugin(AndroidAppSettingsPlugin.class);
        super.onCreate(savedInstanceState);
    }
"""
        close = source.rfind("}")
        if close < 0:
            raise SystemExit("MainActivity class closing brace not found.")
        source = source[:close] + method + source[close:]
    else:
        marker = "super.onCreate(savedInstanceState);"
        if marker not in source:
            raise SystemExit("Could not safely locate super.onCreate in the generated MainActivity.")
        source = source.replace(marker, registration + "\n        " + marker, 1)
    main.write_text(source)

if registration not in main.read_text() or not plugin.exists():
    raise SystemExit("Android app-settings plugin registration verification failed.")
print(f"Installed Android app-settings bridge in {main}.")
