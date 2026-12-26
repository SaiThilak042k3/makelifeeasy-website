# Website

The public website of the expense tracker app by Make Life Easy Studios. Static pages made from `content/*.md` and `site.json`. Requirements are in [docs/WEBSITE.md](docs/WEBSITE.md), and the way we work in [CONTRIBUTING.md](CONTRIBUTING.md).

You need Node 22.

| Task               | Command              |
| ------------------ | -------------------- |
| Install            | `npm ci`             |
| Build into `dist/` | `npm run build`      |
| Preview            | `npm run preview`    |
| Check              | `npm run check`      |
| Attack the rules   | `npm run test:rules` |

The preview at http://localhost:5050 sends the headers from `firebase.json`.

**App name, contact email and links to the legal pages** are only in `site.json`. The values under `firebase` and `recaptchaKey` are sent to every visitor, so they aren't secrets.

**Privacy policy and account deletion pages** aren't in this repository. They belong to the app, at the addresses in `site.json`, because the app and Google Play link to them. To change the wording, ask the owner.

## Publish

Only the owner, from `main`. GitHub doesn't protect `main` here, so before each release:

1. `git log --first-parent --format='%h %cn %an %s' LAST_RELEASE..origin/main` must show only merges of pull requests by the owner. Undo anything else.
2. Read everything that changed: `git diff LAST_RELEASE origin/main`.
3. Run `npm run check` and `npm run test:rules`, then `npm run bundle`, which makes `website-publish.zip`.

In the website's Firebase project, open Cloud Shell, upload the zip and run, with the project's ID:

```sh
rm -rf site && unzip website-publish.zip -d site && cd site && firebase deploy --only hosting,database --project PROJECT_ID
```

To undo a release, use "Rollback" in the Firebase console under Hosting.

## Sign-ups

`signUps` in `site.json` is `before`, `open` or `after`. Only `open` saves anything (`src/form-open.js`, to `signups` in the Realtime Database). The other two use `src/form-closed.js`, which sends and stores nothing.

`database.rules.json` holds the rules. App Check must be enforced for the Realtime Database.

To open, the owner:

1. Creates the Realtime Database in Singapore (`asia-southeast1`), in locked mode.
2. Makes a score-based reCAPTCHA key for the site's address, and registers the web app with it in App Check, under **Apps**. It takes about a minute to apply. Until then the form says "Couldn't save your email".
3. Enforces App Check for the Realtime Database.
4. Has `site.json` filled in, `signUps` set to `open`, and an entry for `/interested` added to `headers` in `firebase.json`, with `openPolicy` from `check.mjs`. The check refuses anything else.
5. Publishes, then adds `open` with the value `true` at the top of the database.
6. At once, sends one complete sign-up without an App Check token. Put the database's address in `DB`:

   ```sh
   ID=notoken$(date +%s)aaa
   curl -sS -w ' %{http_code}\n' -X PATCH "$DB/.json" -d '{"signups/'$ID'":{"email":"no-token@example.com","test":false,"consent":true,"at":{".sv":"timestamp"}},"gate/last":"'$ID'","gate/at":{".sv":"timestamp"},"gate/count":{".sv":{"increment":1}}}'
   ```

   It must give 401. If it gives 200, App Check isn't enforced: set `open` to `false`, and delete the sign-up and `gate`. While `open` is off, a 401 proves nothing.

7. Signs up once in a real browser, and sees that it is saved.

**To close at once:** set `open` to `false` in the console. Nothing has to be published. Then set `signUps` to `after`, remove the `/interested` entry, and publish.

**If the form refuses everybody:** look at `gate/count`. At 1,000 the gate shuts. In an attack, set `open` to `false` first. Delete junk, then delete `gate` to start counting again.
