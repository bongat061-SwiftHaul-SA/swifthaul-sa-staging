# Firebase Android configuration for staging APKs

The staging APK workflow expects one GitHub Actions repository secret:

- Name: `FIREBASE_GOOGLE_SERVICES_JSON_B64`
- Value: base64-encoded contents of the Firebase Android `google-services.json` file containing the three SwiftHaul Android clients.

The approved Firebase project is `swifthaul-sa` (project number `215054333250`). The workflow validates the selected package name for each matrix build:

- Customer: `za.co.swifthaul.customer`
- Driver: `za.co.swifthaul.driver`
- Company Admin: `za.co.swifthaul.company`

The same combined JSON can be supplied to each app build because the Google Services Gradle plugin selects the matching client by the generated Android application ID. The workflow fails closed if the secret is missing, malformed, belongs to another Firebase project, or does not contain exactly one matching client for the app being built.

## Create the repository secret

On a trusted local machine, encode the downloaded Firebase `google-services.json` file without printing its contents:

```sh
base64 -w 0 google-services.json
```

On macOS, use:

```sh
base64 < google-services.json | tr -d '\\n'
```

Copy the resulting single-line value into GitHub:

**Repository → Settings → Secrets and variables → Actions → New repository secret**

Set the name to `FIREBASE_GOOGLE_SERVICES_JSON_B64` and paste the encoded value. Do not commit the JSON file or encoded value to the repository, and do not add a Firebase service-account private key to this secret.

## Workflow behaviour

For each app, the staging workflow:

1. Generates and syncs the Capacitor Android project.
2. Decodes the secret only into the generated Android app module at `android/app/google-services.json`.
3. Validates the Firebase project and exact package registration without printing configuration contents.
4. Applies the pinned Google Services Gradle plugin version `4.4.4`.
5. Bundles the native FCM bridge with the exact app ID and adds it to the Android entry page.
6. Continues through the existing staging debug APK build and artifact upload steps.

The workflow change does not itself run a build. A future workflow dispatch or a push to a configured build branch will run the existing APK build job. APK generation, physical-device testing, merge, deployment and release remain separately approval-gated.
