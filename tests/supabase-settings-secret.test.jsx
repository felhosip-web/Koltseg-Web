import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createCloudSettingsSnapshot,
    createLegacySecretCleanupSnapshot,
    applyCloudSettingsSnapshot
} from '../js/sync-service.js';

function createStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        getItem(key) {
            return values.has(key) ? values.get(key) : null;
        },
        setItem(key, value) {
            values.set(key, String(value));
        }
    };
}

test('cloud settings snapshot never includes the local AI API key', () => {
    const storage = createStorage({
        ai_api_key: 'local-secret-key',
        ai_model: 'gemini-3.5-flash',
        appearance_dark_mode: 'true'
    });

    const snapshot = createCloudSettingsSnapshot(storage);

    assert.equal(Object.hasOwn(snapshot, 'ai_api_key'), false);
    assert.equal(snapshot.ai_model, 'gemini-3.5-flash');
    assert.equal(snapshot.appearance_dark_mode, 'true');
});

test('cloud settings cannot overwrite or clear the local AI API key', () => {
    const storage = createStorage({
        ai_api_key: 'keep-this-local',
        ai_model: 'old-model'
    });

    applyCloudSettingsSnapshot({
        ai_api_key: 'remote-secret-must-be-ignored',
        ai_model: 'new-model',
        default_eur_rate: '410'
    }, storage, '2026-12-12T12:00:00.000Z');

    assert.equal(storage.getItem('ai_api_key'), 'keep-this-local');
    assert.equal(storage.getItem('ai_model'), 'new-model');
    assert.equal(storage.getItem('default_eur_rate'), '410');
    assert.equal(storage.getItem('settings_updated_at'), '2026-12-12T12:00:00.000Z');
});


test('legacy secret cleanup refreshes cloud-winning preferences and advances beyond a future cloud timestamp', () => {
    const storage = createStorage({
        ai_api_key: 'device-only-secret',
        ai_model: 'local-model',
        default_eur_rate: '400',
        settings_updated_at: '2026-12-12T10:00:00.000Z'
    });
    const cloudRow = {
        updated_at: '2026-12-13T14:00:00.000Z',
        settings_json: {
            ai_api_key: 'legacy-cloud-secret',
            ai_model: 'cloud-model',
            default_eur_rate: '410'
        }
    };

    applyCloudSettingsSnapshot(cloudRow.settings_json, storage, cloudRow.updated_at);
    const snapshot = createLegacySecretCleanupSnapshot(
        storage,
        cloudRow,
        Date.parse('2026-12-13T13:00:00.000Z')
    );

    assert.equal(snapshot.ai_api_key, undefined);
    assert.equal(snapshot.ai_model, 'cloud-model');
    assert.equal(snapshot.default_eur_rate, '410');
    assert.equal(snapshot.settings_updated_at, '2026-12-13T14:00:00.001Z');
});
