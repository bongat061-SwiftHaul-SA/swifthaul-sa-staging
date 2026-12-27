const fs = require("node:fs");
const path = require("node:path");
const workflow = fs.readFileSync(path.resolve(__dirname, "../../.github/workflows/build-staging-android-apks.yml"), "utf8");
if (/^  push:/m.test(workflow)) throw new Error("Staging APK builds must not run automatically on pushes.");
if (!workflow.includes("approve_build") || !workflow.includes("type: boolean") || !workflow.includes("default: false")) {
  throw new Error("A required, default-off manual build approval input is missing.");
}
if (!workflow.includes("inputs.approve_build == true")) throw new Error("APK jobs must require explicit manual approval.");
console.log("Staging APK workflow requires explicit manual approval.");
