# Firebase Authentication and Firestore setup

The app uses Firebase Authentication and Cloud Firestore for signed-in users. Signed-out progress continues to use browser local storage.

## 1. Create a Firebase project and register the web app

1. Open the [Firebase Console](https://console.firebase.google.com/) and create or select a project.
2. On the project overview page, click **Add app** and choose the **Web** (`</>`) app.
3. Give the app a name and register it. Hosting setup is not required.
4. Open **Project settings** (gear icon) > **General** > **Your apps**. Find the web app's **SDK setup and configuration** and choose **Config**.
5. Copy the values for `apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, and `appId` into `js/firebase-config.js`. Keep the property names as they are.

The Firebase web config is used by browser code and is not a server secret. Do not put passwords or service-account credentials in this file.

## 2. Enable sign-in providers

1. In Firebase Console, open **Build** > **Authentication** > **Get started**.
2. Open **Sign-in method** (in some console layouts this is under the **Providers** tab).
3. Enable **Email/Password**, then save.
4. Enable **Google**. Select a project support email if prompted, then save.

## 3. Authorize the GitHub Pages domain

1. In **Authentication**, open **Settings** > **Authorized domains**.
2. Click **Add domain** and enter `aibar518.github.io` without `https://`, slashes, or a page path.
3. If testing locally, add `localhost` if it is not already listed.

## 4. Deploy and test

Commit/publish the updated site to GitHub Pages and test registration, email/password sign-in, Google sign-in, and sign-out on `https://aibar518.github.io`. Until all required config fields are filled in, the auth form will explain that Firebase must be configured.

## 5. Enable Cloud Firestore

1. In Firebase Console, open **Build** > **Firestore Database** and click **Create database**.
2. Select **Production mode**, choose a location close to your users, and finish setup.
3. Open the **Rules** tab and publish these rules:

```text
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function validProfile() {
      return !('profile' in request.resource.data)
             || (request.resource.data.profile is map
                 && (!('displayName' in request.resource.data.profile)
                     || request.resource.data.profile.displayName == null
                     || (request.resource.data.profile.displayName is string
                         && request.resource.data.profile.displayName.size() >= 2
                         && request.resource.data.profile.displayName.size() <= 40))
                 && (!('email' in request.resource.data.profile)
                     || request.resource.data.profile.email == null
                     || (request.resource.data.profile.email is string
                         && request.resource.data.profile.email.size() >= 5
                         && request.resource.data.profile.email.size() <= 100)));
    }

    match /users/{userId} {
      allow get: if request.auth != null
                 && request.auth.uid == userId;
      allow create, update: if request.auth != null
                            && request.auth.uid == userId
                            && validProfile();
      allow list, delete: if false;
    }
  }
}
```

These rules allow a signed-in user to read, create, and update only `/users/{their UID}`. Writes are rejected if `profile.displayName` is not null and is outside 2–40 characters, or if `profile.email` is not null and is outside 5–100 characters. The form additionally validates email format and password length (6–64 characters); passwords are never trimmed. Rules do not allow listing user documents or deleting them. Do not use open/test rules in production.

## 6. Progress document layout

The app writes one document per Firebase Authentication UID at `users/{uid}`:

```text
users/{uid}
  profile:
    email
    displayName
    lastLogin
  progress:
    vocabulary:
      learnedWordIds: ["A1_A2:apple"]
      favorites: ["apple"]
      scores: { ... }
    grammar:
      scores: { ... }
      totals: { ... }
      miniQuizzes: { ... }
    reading:
      results: { ... }
    listening:
      scores: { ... }
    tests:
      bestScores: { ... }
    analytics:
      summary: { ... }
      dailyActivity: [ ... ]
    topicStats:
      "grammar:present-simple":
        name: "Present Simple"
        category: "grammar"
        attempts: 8
        errors: 3
        lastPracticed: "2026-12-20T12:00:00.000Z"
  createdAt
  updatedAt
```

Word IDs are stable level-and-word keys, for example `A1_A2:apple`. A new account starts from the progress already saved in that browser; when an existing account is opened from guest mode, guest progress is merged conservatively: learned words/favorites are unioned and better scores are retained, while daily counts use the greater value per day to avoid double counting. Cloud progress is never replaced with an empty local default. While signed out, the app continues to use local storage. Progress writes are debounced, serialized, and skipped when the saved progress has not changed.

Daily activity history is retained independently of the selected display range. Analytics offers 7-day, 30-day (default), and All Time views; All Time activity is grouped by month when more than 45 daily entries exist.

Per-topic practice is stored in `progress.topicStats` and `talkOnEnglish.topicStats` in local storage. Each entry keeps the skill/topic name, category, cumulative answered-question count (`attempts`), cumulative incorrect answers (`errors`), and ISO timestamp of the latest practice. Focus Areas shows up to three topics after at least three answers with at least one error. On guest-to-account import, topic counters from the device and cloud are added together and the latest practice date is retained. The existing user-document rules already permit this progress map because they validate profile fields and authorize only the owner's document; no rule change is needed.

## 7. Enable the database in the app

No separate database credentials are required. The Firestore client uses the same Firebase project config in `js/firebase-config.js` and the authenticated user session. After publishing, sign in, mark a word as learned or complete a test, then check **Firestore Database** > **Data** for the `users/{uid}` document.

## 8. Deploy the Lumo Cloudflare Worker

The Worker source is [`cloudflare-worker.js`](./cloudflare-worker.js). It keeps the existing endpoint and request/response format, and reads the Gemini secret only from the Worker environment.

1. In the [Cloudflare dashboard](https://dash.cloudflare.com/), open **Workers & Pages** and select the Worker currently serving `lumo.simajbar65.workers.dev` (or create one with that name).
2. Open **Edit code**, replace the current source with the contents of `cloudflare-worker.js`, then choose **Save and Deploy**.
3. Open **Settings** > **Variables and Secrets**. Add `GEMINI_API_KEY` as an encrypted **Secret**, then save and deploy. Never put this value in the website or repository.
4. Keep the existing `lumo.simajbar65.workers.dev` workers.dev address enabled. The Worker accepts requests from `https://aibar518.github.io`, `http://localhost[:port]`, and `http://127.0.0.1[:port]`.
5. Optional: add a **Rate Limiting** binding named `RATE_LIMITER` with a limit of 12 requests per client per 60 seconds. The Worker also has an isolate-local 12-per-minute token bucket if the binding is absent or unavailable; the binding is recommended for more consistent limits across Worker isolates.
6. Publish the site and test Lumo chat and writing review. Chat uses `mode: "chat"`; writing review uses `mode: "grade_writing"`. `speaking_reply` is available for a future speaking UI.

The origin check is a browser-origin filter, not user authentication: non-browser clients can forge headers. The per-isolate fallback can reset on isolate restarts and is best-effort across isolates; use the optional Cloudflare Rate Limiting binding for stronger shared enforcement.
