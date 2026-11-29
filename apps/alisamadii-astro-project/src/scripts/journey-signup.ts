/**
 * "Follow the journey" email signup.
 * Every signup on the page shares one state (like the design): typing in one form mirrors the
 * email into the others, and joining in one shows the success message in all of them.
 *
 * Markup hooks:
 *   <form data-journey-form novalidate> with <input type="email" required> and a submit button
 *   <span data-journey-err hidden>  inside the form
 *   <div data-journey-done hidden>  next to the form
 */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function initJourneySignup(root: ParentNode = document) {
  const forms = [...root.querySelectorAll<HTMLFormElement>("[data-journey-form]:not([data-ready])")];
  if (!forms.length) return;
  forms.forEach((f) => (f.dataset.ready = ""));
  const inputs = forms.map((f) => f.querySelector<HTMLInputElement>('input[type="email"]')!);
  const errors = [...root.querySelectorAll<HTMLElement>("[data-journey-err]")];
  const done = [...root.querySelectorAll<HTMLElement>("[data-journey-done]")];

  const showError = (on: boolean) => errors.forEach((e) => (e.hidden = !on));

  inputs.forEach((input) =>
    input.addEventListener("input", () => {
      inputs.forEach((other) => other !== input && (other.value = input.value));
      showError(false);
    }),
  );

  forms.forEach((form, i) =>
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const email = inputs[i].value.trim();
      if (!EMAIL.test(email)) return showError(true);
      // TODO: send `email` to the newsletter platform (subscribe to the Journal list) here.
      showError(false);
      forms.forEach((f) => (f.hidden = true));
      done.forEach((d) => (d.hidden = false));
    }),
  );
}
