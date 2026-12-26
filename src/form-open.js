// Used while sign-ups are open: saves to the Realtime Database's "signups" (docs/WEBSITE.md).
import { initializeApp } from '@firebase/app';
import { getToken, initializeAppCheck, ReCaptchaEnterpriseProvider } from '@firebase/app-check';

import { setUpForm } from './form.js';

/* global FIREBASE, RECAPTCHA_KEY -- build.mjs fills these in from site.json. */
let appCheck;

/** Starts on the first sign-up, so a visitor who only reads the page never loads reCAPTCHA. */
async function appCheckToken() {
  appCheck ??= initializeAppCheck(initializeApp(FIREBASE), {
    provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_KEY),
    isTokenAutoRefreshEnabled: false,
  });
  return (await getToken(appCheck)).token;
}

function newId() {
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let id = '';
  while (id.length < 20) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    // Above 247 the first letters would come up more often.
    if (byte < 248) id += letters[byte % 62];
  }
  return id;
}

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** One small request instead of Google's whole database library. */
async function send({ email, test }, signal) {
  const token = await appCheckToken();
  const id = newId();
  const now = { '.sv': 'timestamp' };
  // Both or neither are saved. The rules (database.rules.json) let one sign-up through every
  // 2 seconds, so a refusal may only mean that someone else was first.
  const body = JSON.stringify({
    [`signups/${id}`]: { email, test, consent: true, at: now },
    'gate/last': id,
    'gate/at': now,
    'gate/count': { '.sv': { increment: 1 } },
  });
  for (let tries = 1; ; tries++) {
    const response = await fetch(
      `${FIREBASE.databaseURL}/.json?print=silent&ac=${encodeURIComponent(token)}`,
      { method: 'PATCH', body, signal },
    );
    if (response.ok) return;
    if (response.status !== 401 || tries === 4)
      throw new Error(String(response.status), { cause: response.status });
    await wait(2000 + Math.random() * 2000);
  }
}

setUpForm(async (signUp, messages) => {
  try {
    if (!navigator.onLine) return { saved: false, message: messages.offline };
    // The whole send, because a blocked reCAPTCHA never answers and never fails.
    const signal = AbortSignal.timeout(20000);
    const tooLong = new Promise((_, fail) => {
      signal.addEventListener('abort', () => fail(signal.reason));
    });
    await Promise.race([send(signUp, signal), tooLong]);
    return { saved: true, message: messages.saved };
  } catch (error) {
    // Never logged: an error could carry the address.
    // Refused every time: the list is full, or the switch is off.
    if (error?.cause === 401) return { saved: false, message: messages.refused };
    return { saved: false, message: navigator.onLine ? messages.failed : messages.offline };
  }
});
