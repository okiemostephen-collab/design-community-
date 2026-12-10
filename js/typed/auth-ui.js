"use strict";
/**
 * Accessible show/hide control for password inputs.
 * This file is generated from src/auth/password-visibility.ts.
 */
window.SteveAuthUI = {
    togglePasswordVisibility(button) {
        const inputId = button.dataset.togglePassword;
        if (!inputId)
            return;
        const input = document.getElementById(inputId);
        if (!(input instanceof HTMLInputElement))
            return;
        const shouldReveal = input.type === "password";
        input.type = shouldReveal ? "text" : "password";
        button.setAttribute("aria-pressed", String(shouldReveal));
        button.setAttribute("aria-label", shouldReveal ? "Hide password" : "Show password");
        const visibleIcon = button.querySelector(".eye-visible");
        const hiddenIcon = button.querySelector(".eye-hidden");
        if (visibleIcon)
            visibleIcon.toggleAttribute("hidden", shouldReveal);
        if (hiddenIcon)
            hiddenIcon.toggleAttribute("hidden", !shouldReveal);
    },
};
