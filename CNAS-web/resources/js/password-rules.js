// The rules under a new password (portal and admin Settings, form[data-password-form]): each one is ticked as it is met.

/** Which rules a new password meets: the same as Password::defaults() (AppServiceProvider) and "confirmed". */
export function passwordRules(password, again) {
    return {
        length: [...password].length >= 8,
        letter: /\p{L}/u.test(password),
        number: /\p{N}/u.test(password),
        match: password !== '' && password === again,
    };
}

export function initPasswordRules(form) {
    const [password, again] = ['password', 'password_confirmation'].map((name) => form.elements.namedItem(name));
    const show = () => {
        const met = passwordRules(password.value, again.value);
        for (const rule of form.querySelectorAll('[data-rule]')) {
            rule.toggleAttribute('data-met', met[rule.dataset.rule]);
            rule.querySelector('[data-rule-done]').hidden = !met[rule.dataset.rule];
        }
    };
    form.addEventListener('input', show);
    show();
}
