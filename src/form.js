/** The same test as in database.rules.json, so the server never refuses an address the page accepts. */
const isAddress = (text) =>
  text.length >= 6 &&
  text.length <= 254 &&
  /^[a-z0-9][a-z0-9._%+'-]*@([a-z0-9]([a-z0-9-]*[a-z0-9])?[.])+[a-z]{2,}$/.test(text);

/** Checks the interest form. `save` gets a valid sign-up and returns the message to show. */
export function setUpForm(save) {
  const form = document.querySelector('form');
  const button = form.querySelector('button');
  const email = document.getElementById('email');
  const consent = document.getElementById('consent');
  const status = document.getElementById('status');
  const fields = [email, consent];
  const address = () => email.value.trim().toLowerCase();

  function check(input) {
    const ok = input === consent ? consent.checked : isAddress(address());
    input.setAttribute('aria-invalid', String(!ok));
    document.getElementById(`${input.id}-error`).textContent = ok ? '' : input.dataset.error;
    return ok;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    // Set by hand and not with "disabled", which would drop the keyboard's place on the page.
    if (button.getAttribute('aria-disabled') === 'true') return;
    status.textContent = '';
    const invalid = fields.filter((input) => !check(input));
    if (invalid.length) {
      invalid[0].focus();
      return;
    }
    button.setAttribute('aria-disabled', 'true');
    status.textContent = form.dataset.sending;
    const signUp = { email: address(), test: document.getElementById('test').checked };
    const { saved, message } = await save(signUp, form.dataset);
    button.setAttribute('aria-disabled', 'false');
    if (saved) form.reset();
    status.textContent = message;
  });

  for (const input of fields) {
    input.addEventListener(input === consent ? 'change' : 'input', () => {
      status.textContent = '';
      if (input.getAttribute('aria-invalid') === 'true') check(input);
    });
  }

  button.disabled = false;
}
