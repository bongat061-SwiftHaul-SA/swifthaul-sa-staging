from pathlib import Path
import subprocess
import sys
import tempfile

root = Path(__file__).resolve().parents[1]
installer = root / "scripts" / "install-android-pdf-download-listener.py"
allowed = "https://swifthaul-sa.co.za/customer/customer-guide/downloads/v1.0.0/"
description = "SwiftHaul Customer Guide PDF"

fixtures = {
    "MainActivity.java": """package za.co.swiftHaul.test;
import com.getcapacitor.BridgeActivity;
public class MainActivity extends BridgeActivity {}
""",
    "MainActivity.kt": """package za.co.swiftHaul.test
import com.getcapacitor.BridgeActivity
class MainActivity : BridgeActivity()
""",
}

for filename, original in fixtures.items():
    with tempfile.TemporaryDirectory() as temp:
        java_root = Path(temp) / "android" / "app" / "src" / "main" / "java" / "za" / "co" / "swiftHaul" / "test"
        java_root.mkdir(parents=True)
        activity = java_root / filename
        activity.write_text(original)
        subprocess.run([sys.executable, str(installer), allowed, description], cwd=temp, check=True)
        output = activity.read_text()
        assert "setDownloadListener" in output, filename + " missing WebView download listener"
        assert allowed in output, filename + " missing allow-listed PDF URL"
        assert "DownloadManager.Request" in output, filename + " missing DownloadManager request"
        assert "Environment.DIRECTORY_DOWNLOADS" in output, filename + " missing Downloads destination"
        assert "onCreate" in output, filename + " missing Capacitor onCreate hook"

print("Android PDF download installer fixtures passed for Java and Kotlin MainActivity.")
