# Firebase Android configuration for staging APKs

The staging APK workflow expects one GitHub Actions repository secret:

- Name: `FIREBASE_GOOGLE_SERVICES_JSON`
- Value: the complete contents of the Firebase Android `google-services.json` file containing the three SwiftHaul Android clients.

The approved Firebase project is `swifthaul-sa` (project number `215054333250`). The workflow validates the selected package name for each matrix build:

- Customer: `za.co.swifthaul.customer`
- Driver: `za.co.swifthaul.driver`
- Company Admin: `za.co.swifthaul.company`

The same combined JSON can be supplied to each app build because the Google Services Gradle plugin selects the matching client by the generated Android application ID. The workflow fails closed if the secret is missing, malformed, belongs to another Firebase project, or does not contain exactly one matching client for the app being built.

## Existing repository secret

The workflow expects the repository Actions secret named `FIREBASE_GOOGLE_SERVICES_JSON`. If this secret already exists, no duplicate setup is needed. Confirm only that its name matches exactly and that its value is the complete JSON contents for the supplied three-client Firebase configuration.

Secret values cannot be read back through the repository workflow integration. Do not paste the value into issues, pull-request comments or chat. Do not commit the JSON file to the repository, and do not add a Firebase service-account private key to this secret.

If the secret needs to be added or replaced, use:

**Repository → Settings → Secrets and variables → Actions → New repository secret**

## Workflow behaviour

For each app, the staging workflow:

1. Generates and syncs the Capacitor Android project.
2. Writes the secret only into the generated Android app module at `android/app/google-services.json`.
3. Validates the Firebase project and exact package registration without printing configuration contents.
4. Applies the pinned Google Services Gradle plugin version `4.4.4`.
5. Bundles the native FCM bridge with the exact app ID and adds it to the Android entry page.
6. Continues through the existing staging debug APK build and artifact upload steps.

The workflow change does not itself run a build. A future workflow dispatch or a push to a configured build branch will run the existing APK build job. APK generation, physical-device testing, merge, deployment and release remain separately approval-gated.
