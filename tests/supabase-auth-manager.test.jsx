import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { SupabaseAuthManager } from '../js/supabase-auth-manager.js';
import { OWNER_EMAIL, OWNER_USER_ID } from '../js/supabase-owner.js';
import { CloudSync } from '../js/oop-core.js';

function setupDom() {
    const dom = new JSDOM('<!doctype html><html><body></body></html>', {
        url: 'https://app.example.test/'
    });
    globalThis.window = dom.window;
    globalThis.document = dom.window.document;
    return dom;
}

test('requireSession restores and verifies an existing persisted session', async () => {
    const dom = setupDom();
    const user = { id: OWNER_USER_ID, email: OWNER_EMAIL };
    let subscribed = false;
    const client = {
        auth: {
            getSession: async () => ({ data: { session: { user } }, error: null }),
            getUser: async () => ({ data: { user }, error: null }),
            onAuthStateChange: () => {
                subscribed = true;
                return { data: { subscription: { unsubscribe() {} } } };
            }
        }
    };
    const manager = new SupabaseAuthManager({ cloud: { client }, config: { useSupabase: true } });

    const result = await manager.requireSession();

    assert.equal(result.mode, 'authenticated');
    assert.equal(result.user.id, user.id);
    assert.equal(manager.user.id, user.id);
    assert.equal(subscribed, true);
    assert.ok(document.getElementById('supabaseAuthAccountBar'));

    await manager.dispose();
    dom.window.close();
});

test('unverified persisted session is rejected and offline mode remains available', async () => {
    const dom = setupDom();
    const user = { id: OWNER_USER_ID, email: OWNER_EMAIL };
    const app = {
        cloud: {
            client: {
                auth: {
                    getSession: async () => ({ data: { session: { user } }, error: null }),
                    getUser: async () => ({ data: { user: null }, error: new Error('invalid token') }),
                    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
                }
            }
        },
        config: { useSupabase: true, setSupabaseEnabled(value) { this.useSupabase = value; } },
        offline: { showBanner() {} }
    };
    const manager = new SupabaseAuthManager(app);
    const pending = manager.requireSession();

    await new Promise(resolve => setImmediate(resolve));
    assert.ok(document.getElementById('supabaseAuthGate'));
    document.getElementById('supabaseAuthOffline').click();
    const result = await pending;

    assert.equal(result.mode, 'offline');
    assert.equal(app.config.useSupabase, false);
    await manager.dispose();
    dom.window.close();
});

test('login gate signs in with password and verifies the returned account', async () => {
    const dom = setupDom();
    const user = { id: OWNER_USER_ID, email: OWNER_EMAIL };
    let signedInWith = null;
    const app = {
        cloud: {
            client: {
                auth: {
                    getSession: async () => ({ data: { session: null }, error: null }),
                    getUser: async () => ({ data: { user }, error: null }),
                    signInWithPassword: async credentials => {
                        signedInWith = credentials;
                        return { data: { user }, error: null };
                    },
                    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })
                }
            }
        },
        config: { useSupabase: true },
        offline: { showBanner() {} }
    };
    const manager = new SupabaseAuthManager(app);
    const pending = manager._showLoginGate();

    document.getElementById('supabaseAuthEmail').value = user.email;
    document.getElementById('supabaseAuthPassword').value = 'correct-horse';
    document.getElementById('supabaseAuthForm').dispatchEvent(new dom.window.Event('submit', { bubbles: true, cancelable: true }));

    const result = await pending;
    assert.equal(signedInWith.email, OWNER_EMAIL);
    assert.equal(signedInWith.password, 'correct-horse');
    assert.equal(result.mode, 'authenticated');
    assert.equal(result.user.id, user.id);
    assert.equal(document.getElementById('supabaseAuthGate'), null);

    await manager.dispose();
    dom.window.close();
});

test('CloudSync rejects anonymous sessions when production auth enforcement is enabled', async () => {
    const anonymousCloud = {
        config: { requireSupabaseAuth: true },
        client: { auth: { getSession: async () => ({ data: { session: null }, error: null }) } }
    };
    await assert.rejects(
        CloudSync.prototype.assertAuthenticated.call(anonymousCloud),
        error => error.code === 'AUTH_REQUIRED'
    );

    const owner = { id: OWNER_USER_ID };
    const authenticatedCloud = {
        config: { requireSupabaseAuth: true },
        client: { auth: { getSession: async () => ({ data: { session: { user: owner } }, error: null }) } }
    };
    assert.deepEqual(
        await CloudSync.prototype.assertAuthenticated.call(authenticatedCloud),
        owner
    );
});
