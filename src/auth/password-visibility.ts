interface Window {
  SteveAuthUI: {
    togglePasswordVisibility(button: HTMLButtonElement): void;
  };
}

/**
 * Accessible show/hide control for password inputs.
 * This module is compiled to js/typed/auth-ui.js for the static GitHub Pages app.
 */
window.SteveAuthUI = {
  togglePasswordVisibility(button: HTMLButtonElement): void {
    const inputId = button.dataset.togglePassword;
    if (!inputId) return;

    const input = document.getElementById(inputId);
    if (!(input instanceof HTMLInputElement)) return;

    const shouldReveal = input.type === "password";
    input.type = shouldReveal ? "text" : "password";
    button.setAttribute("aria-pressed", String(shouldReveal));
    button.setAttribute(
      "aria-label",
      shouldReveal ? "Hide password" : "Show password",
    );

    const visibleIcon = button.querySelector<SVGElement>(".eye-visible");
    const hiddenIcon = button.querySelector<SVGElement>(".eye-hidden");
    if (visibleIcon) visibleIcon.toggleAttribute("hidden", shouldReveal);
    if (hiddenIcon) hiddenIcon.toggleAttribute("hidden", !shouldReveal);
  },
};
