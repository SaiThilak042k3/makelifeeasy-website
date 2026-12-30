# What the website must do

| Page         | Passes when                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------- |
| Home         | It says what the app does, claims only what is in "What we may say", and links to the other pages |
| Support      | It shows the contact email and answers the common questions                                       |
| Sign-up page | It follows "Sign-up list" below                                                                   |
| Legal pages  | `/privacy` and `/delete-account` lead to the app's own pages                                      |

Every page meets WCAG 2.2 level AA, doesn't scroll sideways at 360 px, and has no cookies or tracking. The only exception is reCAPTCHA on the sign-up page. The security headers in `firebase.json` stay.

## What we may say

Claim nothing about the app that isn't here. Ask the owner before adding a claim.

- MLE: Expense Tracker, for Android and iPhone, in testing and not in the app stores yet. No launch date.
- Bank accounts and credit cards, with balances and card dues. A pie chart by category, for a day, a month, a quarter or your own dates.
- Ready-made categories, which can be hidden, and own ones with a name, icon and colour, which can be deleted.
- Similar notes while typing, search, export as a CSV file, app lock, a tutorial, and inviting a friend by email.
- Budgets are "coming soon", never more.
- Two themes, Purple and Mono, each light and dark.
- Sign-in with Google, with Apple on an iPhone, or with an email address and password set up by an emailed code.
- Works without internet after sign-in. Records are kept with the account and are there on every phone signed in to it. Don't use the word "sync".
- It never connects to a bank, moves money, or asks for a bank password, UPI PIN, OTP or full card number. No ads, and no selling data.

The launch is in India only. The publisher is "Make Life Easy Studios". Don't publish a person's name.

## Look

The app's own Purple look, light by default and dark when the visitor's device asks for it. The colours are at the top of `src/style.css`. Fonts are Fraunces for headings and Figtree for the rest, served from our own site. Pictures of the app come from the owner, with made-up data, and show no real bank or brand.

A shared link shows `src/link-preview.png` (1200 by 630).

## Sign-up list

People leave an email address to hear about the launch. These are real people's details, so:

- Ask only for the email address, and whether they would like to test the app.
- Show the purpose beside the form, link to the privacy policy, and use a consent box that starts empty.
- Use the list only for launch news and test invitations. Every email says how to be removed, because addresses aren't verified.
- It is deleted 90 days after launch. Remove anyone who asks, every copy.
- Only the owner reads the list. Never copy an address anywhere.

It is protected in this order:

1. **The switch:** nothing is saved unless `open` is `true` in the database. Only the owner can set it, and it works at once.
2. **App Check:** Google refuses a request that doesn't carry a token from our page.
3. **The gate:** one request adds one sign-up, one every 2 seconds, and none after 1,000 until the owner deletes `gate`. The form tries up to 4 times.
4. **Add only:** nobody can read, change or delete anything. Fixed fields, a random ID, and an address that can't be a formula in a spreadsheet.

Each sign-up, `signups/{id}`: `email` (lowercase, 6 to 254 characters), `test` (true or false), `consent` (always true) and `at` (server time). The same address can be there twice.

What is left: a person with a real token can use every turn or fill the list to 1,000, and a script can use up the free monthly limits. The form then stops for others. The answer is to set `open` to `false`.

## Who can do what

| Person      | GitHub                                                       | Firebase                                          |
| ----------- | ------------------------------------------------------------ | ------------------------------------------------- |
| Owner       | Everything. The only one who can merge, into `dev` or `main` | Everything. Publishes, and reads the sign-up list |
| Team member | Write: branches and pull requests into `dev`                 | None. The preview runs on their own computer      |

Everyone uses their own account with two-step sign-in. Access is removed on the day someone leaves.

## Publishing

`.github/workflows/publish.yml` runs after a merge into `main`:

1. **Build**, without any login: the checks, the database rules tests, and the pages.
2. **Publish**, with a login of 10 minutes: `.github/publish.mjs` puts the pages online and compares them with the live site. It uses no package and runs none of the website's own code.

- **No key exists.** Google trusts only that workflow file, on `main`, in this repository. A branch or a fork gets no login.
- **The login can only publish this site.** It can't delete the site, read the sign-ups, change the database rules or reach any other project.
- **The database, app and keys** a sign-up uses must match the fingerprint in `publish.mjs`.
- **Only the newest commit of `main` is published,** so starting an old run again can't bring back an old site.
- **New database rules stop the run.** The owner's side publishes that release by hand, rules and pages together. The next pull request then puts the new fingerprint in `publish.mjs`.
- **The text pages hold Markdown only,** and link only to the hosts listed in `check.mjs`.
- **The merge is the last human check.** "Careful" is green only for a pull request that changes nothing but text, colours and the icon. Merge only when it is there and green. If it is red or missing, the owner's side reads the pull request first. The owner's side reads every pull request from `dev` to `main`.
- **"Careful" needs one GitHub setting.** GitHub blocks its event, `pull_request_target`, in public repositories since 2 December 2026. The owner allows it under Settings, Actions, Policies, for `.github/workflows/careful.yml` and that event only. It is safe because the workflow can only read pull requests, uses no secret, and never downloads or runs their code. Before anyone adds a checkout or a secret to that file, the policy must go.
- **Tested on 26 December 2026:** green on pull request 6 (text only), red on pull request 7 (the workflow itself). After any change to that file or its policy, test both ways again before relying on it.
- **To switch publishing off at once,** the owner runs this in Cloud Shell: `gcloud iam workload-identity-pools providers update-oidc website --location=global --workload-identity-pool=github --project=makelifeeasy-studios --disabled`. With `--no-disabled` it's on again.

## Releases

Later releases are listed on GitHub under Actions, "Publish", and in the Firebase console under Hosting.

| Date             | Published by   | Commit in `main` | Checked                                                                       |
| ---------------- | -------------- | ---------------- | ----------------------------------------------------------------------------- |
| 26 December 2026 | Owner, by hand | 26d6c10          | Every page and the headers match the tested files                             |
| 26 December 2026 | By itself      | b6f04a4          | Every page matches the tested files                                           |
| 26 December 2026 | By itself      | 3606e25          | The app's new name. Every page matches. Refused first, to test the off switch |
