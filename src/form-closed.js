// Used while sign-ups are closed: sends and stores nothing.
import { setUpForm } from './form.js';

setUpForm(async (signUp, messages) => ({ saved: false, message: messages.closed }));
