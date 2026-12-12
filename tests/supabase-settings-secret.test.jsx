import test from 'node:test';
import assert from 'node:assert/strict';
import {
    createCloudSettingsSnapshot,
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
