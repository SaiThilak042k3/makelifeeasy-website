# How we work

1. Branch from `dev`. One change per branch.
2. Run `npm run check`. If you changed `database.rules.json`, also run `npm run test:rules` (needs Java 21).
3. Open a pull request into `dev`, with pictures at 360, 390 and 1280 px wide if a page looks different.
4. The owner's side reviews it and merges it into `dev`. Only the owner merges `dev` into `main`, and the site is published from `main`. GitHub's free plan can't enforce this in a private repository, so it is a promise: nobody else pushes to `main` or merges into it.

## Never

- Commit a password, a private key, a service account key, or anyone's email address.
- Add ads, tracking, cookies, or a script from another site. reCAPTCHA on the sign-up page is the only exception.
- Collect anything new about visitors. The privacy policy has to change first, and it belongs to the app's owner.
- Weaken a check in `check.mjs` or a rule in `database.rules.json` to make something pass. Ask first.
- Test the form on the live site with real people's details. Use `@example.com` addresses on the emulator.

Write down what you decide in `docs/WEBSITE.md`, in the same pull request.
