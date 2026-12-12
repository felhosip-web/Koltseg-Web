/**
 * Supabase single-owner authentication and browser session lifecycle.
 * No public sign-up flow is exposed by the application.
 */
export const OWNER_EMAIL = 'felhosip@gmail.com';
export const OWNER_USER_ID = '10a6f030-ed87-4e7a-971c-53785e0be9aa';

function isOwnerAccount(user) {
    return Boolean(
        user?.id === OWNER_USER_ID &&
        String(user?.email || '').trim().toLowerCase() === OWNER_EMAIL
    );
}
export class SupabaseAuthManager {
    constructor(app) {
        this.app = app;
        this.user = null;
        this.subscription = null;
        this.loginPromise = null;
        this.gate = null;
        this.accountBar = null;
        this.suppressSignOutGate = false;
    }

    get client() {
        return this.app?.cloud?.client || null;
    }

    async requireSession() {
        if (!this.app?.config?.useSupabase) {
            return { mode: 'offline' };
        }

        const auth = this.client?.auth;
        if (!auth?.getSession || !auth?.getUser) {
            throw new Error('A Supabase Auth szolgáltatás nem érhető el. Ellenőrizd a projekt URL-t és a publishable kulcsot.');
        }

        this._subscribeToAuthChanges();

        try {
            const { data, error } = await auth.getSession();
            if (error) throw error;

            if (data?.session?.user?.id) {
                const { data: verified, error: verifyError } = await auth.getUser();
                if (!verifyError && verified?.user?.id === data.session.user.id && isOwnerAccount(verified.user)) {
                    this.user = verified.user;
                    this._renderAccountBar();
                    return { mode: 'authenticated', user: this.user };
                }
            }
        } catch (error) {
            console.warn('[AUTH] A korábbi munkamenet nem állítható helyre:', error);
        }

        return this._showLoginGate('A tulajdonosi fiókkal jelentkezz be.');
    }

    _subscribeToAuthChanges() {
        if (this.subscription || !this.client?.auth?.onAuthStateChange) return;

        const { data } = this.client.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_OUT') {
                const hadUser = Boolean(this.user);
                this.user = null;
                this._renderAccountBar();
                if (hadUser && !this.suppressSignOutGate) {
                    this._showLoginGate().catch(error => {
                        console.error('[AUTH] Új bejelentkezési kapu nem nyitható meg:', error);
                    });
                }
                return;
            }

            if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
                this.user = session?.user || this.user;
                this._renderAccountBar();
            }
        });

        this.subscription = data?.subscription || null;
    }

    _showLoginGate(initialMessage = '') {
        if (this.loginPromise) return this.loginPromise;

        this.loginPromise = new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.id = 'supabaseAuthGate';
            overlay.className = 'fixed inset-0 z-[100000] flex items-center justify-center bg-slate-950/80 p-4';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'supabaseAuthTitle');

            const card = document.createElement('div');
            card.className = 'w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl';
            card.innerHTML = `
                <div class="mb-5 text-center">
                    <div class="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                        <i class="fas fa-lock text-xl"></i>
                    </div>
                    <h2 id="supabaseAuthTitle" class="text-xl font-bold text-slate-900">Biztonságos bejelentkezés</h2>
                    <p class="mt-2 text-sm text-slate-500">A felhőadatok eléréséhez jelentkezz be a saját fiókoddal.</p>
                </div>
                <form id="supabaseAuthForm" class="space-y-3" autocomplete="on">
                    <label class="block text-xs font-semibold text-slate-600" for="supabaseAuthEmail">E-mail cím</label>
                    <input id="supabaseAuthEmail" name="username" type="email" autocomplete="username" required
                        class="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        placeholder="E-mail cím">
                    <label class="block text-xs font-semibold text-slate-600" for="supabaseAuthPassword">Jelszó</label>
                    <input id="supabaseAuthPassword" name="password" type="password" autocomplete="current-password" required
                        class="w-full rounded-xl border border-slate-300 px-3 py-3 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                        placeholder="Jelszó">
                    <p id="supabaseAuthMessage" class="min-h-5 text-sm text-rose-600" role="alert"></p>
                    <button id="supabaseAuthSubmit" type="submit"
                        class="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-60">
                        Bejelentkezés
                    </button>
                </form>
                <div class="mt-4 border-t border-slate-200 pt-4">
                    <button id="supabaseAuthOffline" type="button"
                        class="w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                        Folytatás offline módban
                    </button>
                    <p class="mt-2 text-center text-xs text-slate-400">Offline módban csak az eszközön tárolt adatok érhetők el.</p>
                </div>
            `;

            overlay.appendChild(card);
            document.body.appendChild(overlay);
            this.gate = overlay;

            const form = card.querySelector('#supabaseAuthForm');
            const email = card.querySelector('#supabaseAuthEmail');
            email.value = OWNER_EMAIL;
            const password = card.querySelector('#supabaseAuthPassword');
            const message = card.querySelector('#supabaseAuthMessage');
            const submit = card.querySelector('#supabaseAuthSubmit');

            if (initialMessage) message.textContent = initialMessage;

            const finish = result => {
                overlay.remove();
                this.gate = null;
                this.loginPromise = null;
                resolve(result);
            };

            form.addEventListener('submit', async event => {
                event.preventDefault();
                if (submit.disabled) return;
                submit.disabled = true;
                submit.textContent = 'Bejelentkezés...';
                message.textContent = '';

                try {
                    const { data, error } = await this.client.auth.signInWithPassword({
                        email: email.value.trim(),
                        password: password.value
                    });
                    if (error) throw error;

                    const { data: verified, error: verifyError } = await this.client.auth.getUser();
                    if (verifyError) throw verifyError;
                    if (!verified?.user?.id || verified.user.id !== data?.user?.id) {
                        throw new Error('A bejelentkezett fiók ellenőrzése nem sikerült.');
                    }
                    if (!isOwnerAccount(verified.user)) {
                        await this.client.auth.signOut({ scope: 'local' });
                        throw new Error('Ez a fiók nem jogosult az alkalmazás használatára. A tulajdonosi fiók: ' + OWNER_EMAIL);
                    }

                    this.user = verified.user;
                    this._renderAccountBar();
                    finish({ mode: 'authenticated', user: this.user });
                } catch (error) {
                    message.textContent = this._friendlyError(error);
                    submit.disabled = false;
                    submit.textContent = 'Bejelentkezés';
                    password.value = '';
                    password.focus();
                }
            });

            card.querySelector('#supabaseAuthOffline').addEventListener('click', () => {
                this.app.config.useSupabase = false;
                this.app.isOfflineMode = true;
                this.app.offline?.showBanner?.();
                finish({ mode: 'offline' });
            });

            email.focus();
        });

        return this.loginPromise;
    }

    _friendlyError(error) {
        const message = String(error?.message || 'Ismeretlen bejelentkezési hiba');
        if (/invalid login credentials/i.test(message)) return 'Hibás e-mail cím vagy jelszó.';
        if (/email not confirmed/i.test(message)) return 'Az e-mail cím megerősítése még nem történt meg.';
        if (/fetch|network|timeout/i.test(message)) return 'A Supabase nem érhető el. Próbáld újra, vagy válaszd az offline módot.';
        return message;
    }

    _renderAccountBar() {
        if (!this.user) {
            this.accountBar?.remove();
            this.accountBar = null;
            return;
        }

        if (!this.accountBar) {
            const bar = document.createElement('div');
            bar.id = 'supabaseAuthAccountBar';
            bar.className = 'fixed right-3 top-3 z-[9990] flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-lg';
            bar.innerHTML = `
                <span class="max-w-[45vw] truncate font-semibold text-slate-700" id="supabaseAuthAccountEmail"></span>
                <button type="button" id="supabaseAuthSignOut" class="rounded-full bg-slate-100 px-3 py-1.5 font-bold text-slate-700 hover:bg-rose-100 hover:text-rose-700">Kilépés</button>
            `;
            document.body.appendChild(bar);
            bar.querySelector('#supabaseAuthSignOut').addEventListener('click', async () => {
                const button = bar.querySelector('#supabaseAuthSignOut');
                button.disabled = true;
                button.textContent = 'Kilépés...';
                this.suppressSignOutGate = true;
                try {
                    const { error } = await this.client.auth.signOut({ scope: 'local' });
                    if (error) throw error;
                    this.user = null;
                    this._renderAccountBar();
                    await this._showLoginGate();
                } catch (error) {
                    button.disabled = false;
                    button.textContent = 'Kilépés';
                    console.error('[AUTH] Kijelentkezési hiba:', error);
                } finally {
                    this.suppressSignOutGate = false;
                }
            });
            this.accountBar = bar;
        }

        const email = this.accountBar.querySelector('#supabaseAuthAccountEmail');
        if (email) email.textContent = this.user.email || 'Bejelentkezett fiók';
    }

    async dispose() {
        if (this.subscription?.unsubscribe) {
            this.subscription.unsubscribe();
            this.subscription = null;
        }
        this.gate?.remove();
        this.accountBar?.remove();
        this.user = null;
    }
}
