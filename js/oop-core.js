import { isValidStrictIso8601 } from './utils/work-validation.js';
import { OWNER_USER_ID } from './supabase-owner.js';
// js/oop-core.js - OOP HMI Core Infrastruktúra v5.0 (UUID-alapú IndexedDB)
import { generateUUID } from './uuid-utils.js';
import { parseCellKey, buildCellKey } from './utils/cell-key-utils.js';
export class SecurityManager {
    static async generateChecksum(obj) {
        const { checksum, ...cleanObj } = obj;
        const str = JSON.stringify(cleanObj);
        const msgUint8 = new TextEncoder().encode(str);
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgUint8);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    static validateSchema(storeName, data) {
        if (!data || typeof data !== 'object') return false;
        switch (storeName) {
            case 'entries':
                return (typeof data.cellKey === 'string' || (typeof data.itemId === 'string' && typeof data.month === 'string')) && !isNaN(data.amount);
            case 'items':
                return typeof data.name === 'string' && data.name.trim() !== '';
            case 'months':
                return /^\d{4}-\d{2}$/.test(data.month);
            case 'reminders':
                return typeof data.title === 'string' && !isNaN(data.amount) && typeof data.due_date === 'string';
            case 'incomings':
                return typeof data.sender === 'string' &&
                    data.sender.trim() !== '' &&
                    /^\d{4}-\d{2}-\d{2}$/.test(data.date) &&
                    !isNaN(data.amount) &&
                    (data.currency === undefined || typeof data.currency === 'string');
            case 'incoming_senders':
                return typeof data.id !== 'undefined' &&
                    typeof data.name === 'string' &&
                    data.name.trim() !== '';
            case 'works':
                return typeof data.name === 'string' &&
                    data.name.trim() !== '' &&
                    typeof data.date === 'string';
            case 'plugin_fuel_logs':
                return typeof data.id === 'string' && typeof data.odo === 'number';
            case 'plugin_shopping_list':
                return typeof data.id === 'string' && typeof data.name === 'string';
            case 'plugin_quick_notes':
                return typeof data.id === 'string' && typeof data.title === 'string';
            case 'plugin_mileage_saved_trips':
                return typeof data.id === 'string' && typeof data.dist === 'number';
            case 'plugin_calc_history':
                return typeof data.id === 'string' && typeof data.expr === 'string';
            case 'plugin_records':
                return typeof data.id === 'string' &&
                    typeof data.plugin_id === 'string' &&
                    typeof data.collection === 'string';
            default:
                return true;
        }
    }
}

export class Database {

    _getTempItemId(entry) {
        let tempItemId = entry.itemId;
        if (!tempItemId && entry.cellKey) {
             const parts = entry.cellKey.split('_');
             tempItemId = parts[0];
             if (!/^[0-9]+$/.test(tempItemId) && parts.length >= 2 && /^[0-9]{4}-[0-9]{2}$/.test(parts[0])) {
                  tempItemId = parts[1];
             }
        }
        return tempItemId;
    }

    constructor(dbName = 'KoltsegNyilvantarto', version = 12) {  // ← verzió 12: Plugin tables
        let finalDbName = dbName;
        try {
            const path = typeof window !== 'undefined' && window.location ? window.location.pathname : '';
            const cleanPath = path ? path.replace(/^\/|\/$/g, '').replace(/[^a-zA-Z0-9_-]/g, '_') : '';
            if (cleanPath && cleanPath !== 'index.html' && cleanPath !== 'index_html' && cleanPath !== 'src') {
                finalDbName = `${dbName}_${cleanPath}`;
            }
        } catch (e) {
            console.warn('[DB] Nem sikerült egyedi adatbázis nevet generálni:', e);
        }
        this.dbName = finalDbName;
        this.version = version;
        this.db = null;
    }

    _enableMockDb() {
        this.isMock = true;
        this.mockStore = {
            entries: {},
            items: {},
            months: {},
            templates: {},
            reminders: {},
            incomings: {},
            incoming_senders: {},
            deleted_records: {},
            works: {},
            plugin_records: {}
        };
        this.mockIdCounter = {};
        console.log('[DB] ℹ️ Memóriabeli adatbázis sikeresen inicializálva.');
    }

    connect() {
        return new Promise((resolve) => {
            // Ellenőrizzük, hogy az IndexedDB egyáltalán létezik-e a window-ban
            if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
                console.warn('[DB] Az IndexedDB nem támogatott ebben a környezetben. Memóriabeli adatbázis mód bekapcsolva.');
                this._enableMockDb();
                return resolve(this);
            }

            try {
                const request = window.indexedDB.open(this.dbName, this.version);
                
                request.onupgradeneeded = (e) => {
                    try {
                        const transaction = e.target.transaction;
                        this._handleUpgrade(e.target.result, e.oldVersion, transaction);
                    } catch (err) {
                        console.error('[DB] Upgrade hiba:', err);
                    }
                };
                
                request.onsuccess = (e) => {
                    this.db = e.target.result;
                    console.log(`[DB] ✅ IndexedDB csatlakoztatva (v${this.version})`);
                    resolve(this);
                };
                
                request.onerror = (e) => {
                    const errObj = e?.target?.error || e || new Error('Ismeretlen adatbázis hiba');
                    console.warn('[DB] Kapcsolódási hiba, áttérés memóriabeli adatbázisra:', errObj);
                    this._enableMockDb();
                    resolve(this); // Mindig resolve-olunk, hogy az alkalmazás el tudjon indulni!
                };
            } catch (err) {
                console.warn('[DB] Kivétel az IndexedDB megnyitásakor, áttérés memóriabeli adatbázisra:', err);
                this._enableMockDb();
                resolve(this); // Mindig resolve-olunk, hogy az alkalmazás el tudjon indulni!
            }
        });
    }

    _handleUpgrade(db, oldVersion, transaction) {
        console.log(`[DB] Upgrade: ${oldVersion} → ${this.version}`);

        // ================================================================
        // v11 UUID MIGRÁCIÓ: Táblák újraépítése autoIncrement nélkül
        // ================================================================
        
        // Segédfüggvény: object store újraépítése UUID-vel
        const _migrateStoreToUUID = (storeName, options = {}) => {
            const { indexes = [], keyPath = 'id' } = options;
            
            if (db.objectStoreNames.contains(storeName) && oldVersion < 11) {
                // Meglévő adatok kiolvasása a tranzakcióból
                const existingStore = transaction.objectStore(storeName);
                const getAllReq = existingStore.getAll();
                
                getAllReq.onsuccess = () => {
                    const existingData = getAllReq.result || [];
                    
                    // Store törlése és újraépítése autoIncrement NÉLKÜL
                    db.deleteObjectStore(storeName);
                    const newStore = db.createObjectStore(storeName, { keyPath });
                    
                    // Indexek létrehozása
                    indexes.forEach(idx => {
                        try {
                            newStore.createIndex(idx.name, idx.keyPath || idx.name, { unique: idx.unique || false });
                        } catch (e) {
                            console.warn(`[DB] Index hiba (${storeName}.${idx.name}):`, e);
                            if (idx.unique) {
                                try { newStore.createIndex(idx.name, idx.keyPath || idx.name, { unique: false }); } catch (e2) {}
                            }
                        }
                    });
                    
                    // Meglévő adatok visszaírása UUID-vel
                    existingData.forEach(record => {
                        if (keyPath === 'id') {
                            // Integer ID → UUID konverzió
                            const oldId = record.id;
                            if (typeof oldId === 'number' || (typeof oldId === 'string' && /^\d+$/.test(oldId))) {
                                record._old_autoincrement_id = oldId;
                                record.id = generateUUID();
                            }
                        }
                        try {
                            newStore.put(record);
                        } catch (e) {
                            console.warn(`[DB] Migráció hiba (${storeName}):`, e, record);
                        }
                    });
                    
                    console.log(`[DB] ${storeName}: ${existingData.length} rekord migrálva UUID-re (v11)`);
                };
                return true; // Migráció indítva
            }
            return false; // Nem volt szükséges
        };

        // === Entries tábla ===
        if (!db.objectStoreNames.contains('entries')) {
            const store = db.createObjectStore('entries', { keyPath: 'id' });
            store.createIndex('cellKey', 'cellKey', { unique: false });
            store.createIndex('updated_at', 'updated_at', { unique: false });
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('entries', {
                indexes: [
                    { name: 'cellKey', unique: false },
                    { name: 'updated_at', unique: false }
                ]
            });
        } else if (transaction) {
            const store = transaction.objectStore('entries');
            try {
                if (store.indexNames.contains('cellKey')) store.deleteIndex('cellKey');
                if (store.indexNames.contains('updated_at')) store.deleteIndex('updated_at');
                store.createIndex('cellKey', 'cellKey', { unique: false });
                store.createIndex('updated_at', 'updated_at', { unique: false });
                console.log('[DB] Entries indexek sikeresen újjáépítve upgrade során');
            } catch (err) {
                console.warn('[DB] Entries index újjáépítési hiba:', err);
            }
        }

        // === Items tábla ===
        if (!db.objectStoreNames.contains('items')) {
            db.createObjectStore('items', { keyPath: 'id' });
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('items');
        }

        // === Months tábla (keyPath: 'month' – nem kell UUID) ===
        if (!db.objectStoreNames.contains('months')) {
            db.createObjectStore('months', { keyPath: 'month' });
        }

        // === Templates tábla ===
        if (!db.objectStoreNames.contains('templates')) {
            db.createObjectStore('templates', { keyPath: 'id' });
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('templates');
        }

        // === Reminders tábla ===
        if (!db.objectStoreNames.contains('reminders')) {
            db.createObjectStore('reminders', { keyPath: 'id' });
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('reminders');
        }

        // === Incomings tábla ===
        if (!db.objectStoreNames.contains('incomings')) {
            const store = db.createObjectStore('incomings', { keyPath: 'id' });
            store.createIndex('sender', 'sender', { unique: false });
            store.createIndex('date', 'date', { unique: false });
            try {
                store.createIndex('sender_date', ['sender', 'date'], { unique: true });
            } catch (e) {
                console.warn('[DB] Duplikált bejövő utalások miatt nem-egyedi indexet hozunk létre a(z) sender_date mezőhöz:', e);
                store.createIndex('sender_date', ['sender', 'date'], { unique: false });
            }
            store.createIndex('updated_at', 'updated_at', { unique: false });
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('incomings', {
                indexes: [
                    { name: 'sender', unique: false },
                    { name: 'date', unique: false },
                    { name: 'sender_date', keyPath: ['sender', 'date'], unique: false },
                    { name: 'updated_at', unique: false }
                ]
            });
        } else if (transaction) {
            const store = transaction.objectStore('incomings');
            try {
                if (store.indexNames.contains('sender')) store.deleteIndex('sender');
                if (store.indexNames.contains('date')) store.deleteIndex('date');
                if (store.indexNames.contains('sender_date')) store.deleteIndex('sender_date');
                if (store.indexNames.contains('updated_at')) store.deleteIndex('updated_at');
                
                store.createIndex('sender', 'sender', { unique: false });
                store.createIndex('date', 'date', { unique: false });
                try {
                    store.createIndex('sender_date', ['sender', 'date'], { unique: true });
                } catch (e) {
                    console.warn('[DB] Nem-egyedi index fallback a sender_date mezőhöz:', e);
                    store.createIndex('sender_date', ['sender', 'date'], { unique: false });
                }
                store.createIndex('updated_at', 'updated_at', { unique: false });
                console.log('[DB] Incomings indexek sikeresen újjáépítve upgrade során');
            } catch (err) {
                console.warn('[DB] Incomings index újjáépítési hiba:', err);
            }
        }

        // === Incoming senders tábla ===
        if (!db.objectStoreNames.contains('incoming_senders')) {
            const store = db.createObjectStore('incoming_senders', { keyPath: 'id' });
            try {
                store.createIndex('name', 'name', { unique: true });
            } catch (e) {
                store.createIndex('name', 'name', { unique: false });
            }
        } else if (transaction) {
            const store = transaction.objectStore('incoming_senders');
            try {
                if (store.indexNames.contains('name')) store.deleteIndex('name');
                try {
                    store.createIndex('name', 'name', { unique: true });
                } catch (e) {
                    store.createIndex('name', 'name', { unique: false });
                }
                console.log('[DB] Incoming senders indexek sikeresen újjáépítve upgrade során');
            } catch (err) {
                console.warn('[DB] Incoming senders index újjáépítési hiba:', err);
            }
        }

        // === deleted_records tábla (v9) ===
        if (!db.objectStoreNames.contains('deleted_records')) {
            db.createObjectStore('deleted_records', { keyPath: 'id' });
            console.log('[DB] deleted_records tábla sikeresen létrehozva (v9)');
        }

        // === works tábla ===
        if (!db.objectStoreNames.contains('works')) {
            db.createObjectStore('works', { keyPath: 'id' });
            console.log('[DB] works tábla sikeresen létrehozva (UUID, v11)');
        } else if (oldVersion < 11) {
            _migrateStoreToUUID('works');
        }


        // === Shared Plugin Records Table (PLG0) ===
        if (!db.objectStoreNames.contains('plugin_records')) {
            const store = db.createObjectStore('plugin_records', { keyPath: 'id' });
            try {
                store.createIndex('plugin_id', 'plugin_id', { unique: false });
                store.createIndex('plugin_id_collection', ['plugin_id', 'collection'], { unique: false });
                store.createIndex('plugin_id_collection_key', ['plugin_id', 'collection', 'record_key'], { unique: false });
                store.createIndex('updated_at', 'updated_at', { unique: false });
            } catch (e) {
                console.warn('[DB] plugin_records index creation warning:', e);
            }
            console.log('[DB] plugin_records tábla sikeresen létrehozva');
        }

        // === Plugin Tables (v12) ===
        const pluginTables = [
            'plugin_fuel_logs',
            'plugin_shopping_list',
            'plugin_quick_notes',
            'plugin_mileage_saved_trips',
            'plugin_calc_history'
        ];
        pluginTables.forEach(table => {
            if (!db.objectStoreNames.contains(table)) {
                db.createObjectStore(table, { keyPath: 'id' });
            }
        });

        if (oldVersion < 11) {
            console.log('[DB] ✅ v11 UUID migráció indítva – az összes autoIncrement tábla konvertálva');
        }
    }

    // ================================================================
    // === ADATBÁZIS MŰVELETEK ===
    // ================================================================

    async getByCellKey(cellKeyPrefix) {
        return new Promise((resolve) => {
            const target = parseCellKey(cellKeyPrefix);
            if (!target.itemId || !target.month) return resolve([]);
            if (this.isMock) {
                const results = Object.values(this.mockStore.entries).filter(entry => {
                    const parsed = parseCellKey(entry);
                    return parsed.itemId === target.itemId && parsed.month === target.month;
                });
                return resolve(results);
            }
            if (!this.db) return resolve([]);
            try {
                const tx = this.db.transaction('entries', 'readonly');
                const store = tx.objectStore('entries');

                // If 'cellKey' index is available, use targeted bound index queries instead of a full store.getAll() scan
                if (store.indexNames && store.indexNames.contains('cellKey') && typeof IDBKeyRange !== 'undefined') {
                    const index = store.index('cellKey');

                    // Candidate 1: standard key prefix (itemId_month)
                    const standardPrefix = `${target.itemId}_${target.month}`;
                    const standardRange = IDBKeyRange.bound(standardPrefix, standardPrefix + '\uffff');
                    const reqStandard = index.getAll(standardRange);

                    reqStandard.onsuccess = () => {
                        const candidates = [...(reqStandard.result || [])];

                        // Candidate 2: legacy month-first prefix (month_itemId)
                        const legacyPrefix = `${target.month}_${target.itemId}`;
                        const legacyRange = IDBKeyRange.bound(legacyPrefix, legacyPrefix + '\uffff');
                        const reqLegacy = index.getAll(legacyRange);

                        reqLegacy.onsuccess = () => {
                            const legacyItems = reqLegacy.result || [];
                            candidates.push(...legacyItems);

                            // Deduplicate by entry ID and verify canonical coordinates match target
                            const seen = new Set();
                            const matched = [];
                            for (const entry of candidates) {
                                if (entry && entry.id && !seen.has(entry.id)) {
                                    seen.add(entry.id);
                                    const parsed = parseCellKey(entry);
                                    if (parsed.itemId === target.itemId && parsed.month === target.month) {
                                        matched.push(entry);
                                    }
                                }
                            }
                            resolve(matched);
                        };

                        reqLegacy.onerror = () => {
                            // Fall back to standard candidates if legacy index lookup errors
                            const seen = new Set();
                            const matched = candidates.filter(entry => {
                                if (entry && entry.id && !seen.has(entry.id)) {
                                    seen.add(entry.id);
                                    const parsed = parseCellKey(entry);
                                    return parsed.itemId === target.itemId && parsed.month === target.month;
                                }
                                return false;
                            });
                            resolve(matched);
                        };
                    };

                    reqStandard.onerror = () => {
                        // Fallback to store.getAll() if index query fails
                        this._fallbackGetAllScan(store, target, resolve);
                    };
                } else {
                    // Fallback to store.getAll() if index is not present
                    this._fallbackGetAllScan(store, target, resolve);
                }
            } catch (e) {
                console.warn('[DB] getByCellKey hiba:', e);
                resolve([]);
            }
        });
    }

    _fallbackGetAllScan(store, target, resolve) {
        try {
            const req = store.getAll();
            req.onsuccess = () => {
                const all = req.result || [];
                const matched = all.filter(entry => {
                    const parsed = parseCellKey(entry);
                    return parsed.itemId === target.itemId && parsed.month === target.month;
                });
                resolve(matched);
            };
            req.onerror = () => resolve([]);
        } catch (e) {
            resolve([]);
        }
    }

    async getAll(storeName) {
        return new Promise((resolve) => {
            if (this.isMock) {
                const results = Object.values(this.mockStore[storeName] || {});
                return resolve(results);
            }
            if (!this.db) return resolve([]);
            try {
                const tx = this.db.transaction(storeName, 'readonly');
                const store = tx.objectStore(storeName);
                const req = store.getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => resolve([]);
            } catch (e) {
                console.warn(`[DB] getAll(${storeName}) hiba:`, e);
                resolve([]);
            }
        });
    }

    /**
     * Executes an atomic multi-operation transaction over specified store names.
     * @param {Array<string>|string} storeNames - Target store name or array of store names
     * @param {string} mode - Transaction mode ('readwrite' or 'readonly')
     * @param {Function} txFn - Synchronous callback receiving (tx, stores)
     * @returns {Promise<any>} Resolves when transaction completes successfully
     */
    async runTransaction(storeNames, mode = 'readwrite', txFn = null) {
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        if (typeof txFn !== 'function') {
            return Promise.reject(new Error('[DB] runTransaction requires a txFn callback function.'));
        }

        return new Promise((resolve, reject) => {
            if (this.isMock) {
                try {
                    const mockStores = {};
                    for (const name of names) {
                        this.mockStore[name] = this.mockStore[name] || {};
                        mockStores[name] = {
                            put: (data) => {
                                let key = data.id;
                                if (name === 'months') key = data.month;
                                this.mockStore[name][key] = JSON.parse(JSON.stringify(data));
                            },
                            delete: (key) => {
                                delete this.mockStore[name][key];
                            },
                            get: (key, cb) => {
                                const val = this.mockStore[name][key];
                                if (cb) cb(val ? JSON.parse(JSON.stringify(val)) : null);
                            }
                        };
                    }
                    const result = txFn(null, mockStores);
                    return resolve(result);
                } catch (mockErr) {
                    return reject(mockErr);
                }
            }

            if (!this.db) return reject(new Error('Nincs adatbázis kapcsolat!'));

            try {
                const tx = this.db.transaction(names, mode);
                const stores = {};
                for (const name of names) {
                    stores[name] = tx.objectStore(name);
                }

                let syncFnError = null;
                tx.oncomplete = () => {
                    if (syncFnError) reject(syncFnError);
                    else resolve();
                };
                tx.onerror = (e) => reject(e?.target?.error || tx.error || new Error('Transaction error'));
                tx.onabort = (e) => reject(syncFnError || e?.target?.error || new Error('Transaction aborted'));

                try {
                    txFn(tx, stores);
                } catch (fnErr) {
                    syncFnError = fnErr;
                    try { tx.abort(); } catch (abortErr) {}
                    reject(fnErr);
                }
            } catch (txInitErr) {
                reject(txInitErr);
            }
        });
    }

    async save(storeName, data) {
        if (!SecurityManager.validateSchema(storeName, data)) {
            return Promise.reject(new Error(`Séma hiba: ${storeName}`));
        }
        if (!data.updated_at) data.updated_at = new Date().toISOString();

        return new Promise((resolve, reject) => {
            if (this.isMock) {
                this.mockStore[storeName] = this.mockStore[storeName] || {};
                
                let key;
                if (storeName === 'months') {
                    key = data.month;
                } else if (storeName === 'incoming_senders') {
                    key = data.id;
                } else {
                    if (!data.id) {
                        data.id = generateUUID();
                    }
                    key = data.id;
                }
                
                this.mockStore[storeName][key] = JSON.parse(JSON.stringify(data));
                return resolve(key);
            }
            if (!this.db) return reject(new Error('Nincs adatbázis kapcsolat!'));
            try {
                const tx = this.db.transaction(storeName, 'readwrite');
                const store = tx.objectStore(storeName);
                const req = store.put(data);
                req.onsuccess = (e) => resolve(e.target.result);
                req.onerror = (e) => reject(e.target.error);
            } catch (e) {
                reject(e);
            }
        });
    }

    async _directDelete(storeName, key) {
        return new Promise((resolve, reject) => {
            if (this.isMock) {
                if (this.mockStore[storeName]) {
                    delete this.mockStore[storeName][key];
                }
                return resolve();
            }
            if (!this.db) return reject(new Error('Nincs adatbázis kapcsolat!'));
            try {
                const tx = this.db.transaction(storeName, 'readwrite');
                const store = tx.objectStore(storeName);
                const req = store.delete(key);
                req.onsuccess = () => resolve();
                req.onerror = (e) => reject(e.target.error);
            } catch (e) {
                reject(e);
            }
        });
    }

    async delete(storeName, key) {
        const syncService = this.syncService;
        const isMuted = syncService?.isMuted || syncService?.service?.isMuted;
        let deletedAt = null;

        // Tombstone persistence must succeed before the local row can be removed.
        if (storeName !== 'deleted_records' && !isMuted) {
            deletedAt = new Date().toISOString();
            const deletedRecord = {
                id: generateUUID(),
                record_id: String(key),
                table_name: storeName,
                deleted_at: deletedAt,
                updated_at: deletedAt
            };
            await this.save('deleted_records', deletedRecord);

            if (syncService) {
                const customKey = storeName === 'months' ? 'month' : 'id';
                const payload = storeName === 'months' ? { month: key } : { id: key };
                syncService.addToQueue('delete', payload, storeName, 'high', customKey, deletedAt);
            }
        }

        await this._directDelete(storeName, key);
        return deletedAt;
    }

    async deleteItemWithEntries(itemId) {
        return new Promise((resolve, reject) => {
            if (this.isMock) {
                // Mock implementation
                if (this.mockStore['items']) {
                    delete this.mockStore['items'][itemId];
                }
                const syncService = this.syncService;
                const isMuted = syncService?.isMuted || syncService?.service?.isMuted;
                if (!isMuted && this.mockStore['deleted_records']) {
                    const recId = generateUUID();
                    const deletedAt = new Date().toISOString();
                    this.mockStore['deleted_records'][recId] = {
                        id: recId,
                        record_id: String(itemId),
                        table_name: 'items',
                        deleted_at: deletedAt,
                        updated_at: deletedAt
                    };
                }
                if (this.mockStore['entries']) {
                    const entriesToDelete = Object.values(this.mockStore['entries']).filter(e => {
                        let tempItemId = this._getTempItemId(e);
                        return tempItemId === itemId || (e.cellKey && (e.cellKey.startsWith(`${itemId}_`) || e.cellKey.endsWith(`_${itemId}`)));
                    });
                    entriesToDelete.forEach(e => {
                        delete this.mockStore['entries'][e.id];
                        if (!isMuted && this.mockStore['deleted_records']) {
                            const recId = generateUUID();
                            const deletedAt = new Date().toISOString();
                            this.mockStore['deleted_records'][recId] = {
                                id: recId,
                                record_id: String(e.id),
                                table_name: 'entries',
                                deleted_at: deletedAt,
                                updated_at: deletedAt
                            };
                        }
                    });
                }
                return resolve();
            }
            if (!this.db) return reject(new Error('Nincs adatbázis kapcsolat!'));

            try {
                const tx = this.db.transaction(['items', 'entries', 'deleted_records'], 'readwrite');
                const itemStore = tx.objectStore('items');
                const entryStore = tx.objectStore('entries');
                const deletedStore = tx.objectStore('deleted_records');

                itemStore.delete(itemId);

                const syncService = this.syncService;
                const isMuted = syncService?.isMuted || syncService?.service?.isMuted;
                if (!isMuted) {
                    const deletedAt = new Date().toISOString();
                    deletedStore.put({
                        id: generateUUID(),
                        record_id: String(itemId),
                        table_name: 'items',
                        deleted_at: deletedAt,
                        updated_at: deletedAt
                    });
                }

                const req = entryStore.getAll();
                req.onsuccess = (e) => {
                    const entries = e.target.result || [];
                    const syncService = this.syncService;
                    const isMuted = syncService?.isMuted || syncService?.service?.isMuted;

                    entries.forEach(entry => {
                        let tempItemId = this._getTempItemId(entry);
                        if (tempItemId === itemId || (entry.cellKey && (entry.cellKey.startsWith(`${itemId}_`) || entry.cellKey.endsWith(`_${itemId}`)))) {
                            entryStore.delete(entry.id);

                            // Tombstone rögzítése
                            if (!isMuted) {
                                const deletedAt = new Date().toISOString();
                                const deletedRecord = {
                                    id: generateUUID(),
                                    record_id: String(entry.id),
                                    table_name: 'entries',
                                    deleted_at: deletedAt,
                                    updated_at: deletedAt
                                };
                                deletedStore.put(deletedRecord);
                            }
                        }
                    });
                };
                req.onerror = (e) => {
                    reject(e.target.error);
                };

                tx.oncomplete = () => {
                    resolve();
                };
                tx.onerror = (e) => {
                    reject(e.target.error);
                };
            } catch (e) {
                reject(e);
            }
        });
    }
}

export class TemplateManager {
    constructor(db, syncService) { 
        this.db = db; 
        this.syncService = syncService;
        this.templates = []; 
    }
    
    async load() { 
        try {
            this.templates = await this.db.getAll('templates');
        } catch (e) {
            console.error('[TemplateManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async add(template) {
        try {
            if (!template.id) template.id = generateUUID();
            template.updated_at = new Date().toISOString();
            await this.db.save('templates', template);
            this.templates.push(template);
            await this.syncService.push('templates', template);
            return template;
        } catch (e) {
            console.error('[TemplateManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async delete(id) {
        try {
            await this.db.delete('templates', id);
            this.templates = this.templates.filter(t => t.id !== id);
            await this.syncService.push('templates', id, true);
        } catch (e) {
            console.error('[TemplateManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
}

export class ReminderManager {
    constructor(db, syncService) { 
        this.db = db; 
        this.syncService = syncService;
        this.reminders = []; 
    }
    
    async load() { 
        try {
            this.reminders = await this.db.getAll('reminders');
            await this.autoGenerateRecurring();
        } catch (e) {
            console.error('[ReminderManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
  
    async autoGenerateRecurring() {
        let updated = false;
        const today = dayjs();

        for (const rem of this.reminders) {
            if (!rem.frequency || rem.frequency === 'once') continue;

            let dueDate = dayjs(rem.due_date);
            while (dueDate.isBefore(today, 'day')) {
                if (rem.frequency === 'monthly') dueDate = dueDate.add(1, 'month');
                else if (rem.frequency === 'quarterly') dueDate = dueDate.add(3, 'month');
                else if (rem.frequency === 'yearly') dueDate = dueDate.add(1, 'year');

                rem.due_date = dueDate.format('YYYY-MM-DD');
                rem.updated_at = new Date().toISOString();

                await this.db.save('reminders', rem);
                await this.syncService.push('reminders', rem);
                updated = true;
            }
        }

        if (updated) {
            this.reminders = await this.db.getAll('reminders');
        }
    }
    
    async add(reminder) {
        try {
            if (!reminder.id) reminder.id = generateUUID();
            reminder.updated_at = new Date().toISOString();
            await this.db.save('reminders', reminder);
            this.reminders.push(reminder);
            await this.syncService.push('reminders', reminder);
            return reminder;
        } catch (e) {
            console.error('[ReminderManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async delete(id) {
        try {
            await this.db.delete('reminders', id);
            this.reminders = this.reminders.filter(r => r.id !== id);
            await this.syncService.push('reminders', id, true);
        } catch (e) {
            console.error('[ReminderManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }

    async markAsCompleted(id) {
        const rem = this.reminders.find(r => r.id === id);
        if (!rem) return;

        rem.completed = true;
        rem.updated_at = new Date().toISOString();

        await this.db.save('reminders', rem);
        try {
            await this.syncService.push('reminders', rem);
        } catch (syncErr) {
            console.warn('[ReminderManager] Cloud push failed after local completion save:', syncErr);
        }

        // Ha ismétlődő határidő, akkor léptetjük a dátumot a következő alkalomra
        if (rem.frequency && rem.frequency !== 'once') {
            let dueDate = dayjs(rem.due_date);
            if (rem.frequency === 'monthly') dueDate = dueDate.add(1, 'month');
            else if (rem.frequency === 'quarterly') dueDate = dueDate.add(3, 'month');
            else if (rem.frequency === 'yearly') dueDate = dueDate.add(1, 'year');

            // Létrehozunk egy új (vagyis visszaállított) határidőt a jövőbeli dátumra
            rem.completed = false;
            rem.due_date = dueDate.format('YYYY-MM-DD');
            rem.updated_at = new Date().toISOString();
            
            await this.db.save('reminders', rem);
            try {
                await this.syncService.push('reminders', rem);
            } catch (syncErr) {
                console.warn('[ReminderManager] Cloud push failed after recurring reminder save:', syncErr);
            }
        }

        this.reminders = await this.db.getAll('reminders');
    }
}

// ==================== ITEM, MONTH, ENTRY MANAGER ====================

export class ItemManager {

    _getTempItemId(entry) {
        let tempItemId = entry.itemId;
        if (!tempItemId && entry.cellKey) {
             const parts = entry.cellKey.split('_');
             tempItemId = parts[0];
             if (!/^[0-9]+$/.test(tempItemId) && parts.length >= 2 && /^[0-9]{4}-[0-9]{2}$/.test(parts[0])) {
                  tempItemId = parts[1];
             }
        }
        return tempItemId;
    }

    constructor(db, syncService, entryManager = null) {
        this.db = db; 
        this.syncService = syncService;
        this.entryManager = entryManager;
        this.items = [];
    }

    setEntryManager(entryManager) {
        this.entryManager = entryManager;
    }
    
    async load() { 
        try {
            const data = await this.db.getAll('items');
            this.items = data;
        } catch (e) {
            console.error('[ItemManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async add(name, color = '#dbeafe') {
        try {
            const item = { id: generateUUID(), name, color, updated_at: new Date().toISOString() };
            await this.db.save('items', item);
            this.items = [...this.items, item];
            await this.syncService.push('items', item);
            return item;
        } catch (e) {
            console.error('[ItemManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async update(id, updatedData) {
        try {
            const idx = this.items.findIndex(i => i.id === id);
            if (idx === -1) return;
            const item = { ...this.items[idx], ...updatedData, updated_at: new Date().toISOString() };
            await this.db.save('items', item);
            const newItems = [...this.items];
            newItems[idx] = item;
            this.items = newItems;
            await this.syncService.push('items', item);
            return item;
        } catch (e) {
            console.error('[ItemManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async delete(id) {
        try {
            await this.db.deleteItemWithEntries(id);
            const deletionTombstones = await this.db.getAll('deleted_records');
            const getDeletionTimestamp = (table, recordId) => {
                const matches = deletionTombstones
                    .filter(record => record.table_name === table && String(record.record_id) === String(recordId))
                    .map(record => record.deleted_at)
                    .filter(timestamp => isValidStrictIso8601(timestamp));
                return matches.sort((a, b) => this.syncService?._compareIsoTimestamps(b, a) ?? (Date.parse(b) - Date.parse(a)))[0] || null;
            };
            this.items = this.items.filter(i => i.id !== id);

            const entries = this.entryManager?.entries || [];

            const entriesToDel = entries.filter(e => {
                let tempItemId = e.itemId;
                if (!tempItemId && e.cellKey) {
                     const parts = e.cellKey.split('_');
                     tempItemId = parts[0];
                     if (!/^[0-9]+$/.test(tempItemId) && parts.length >= 2 && /^[0-9]{4}-[0-9]{2}$/.test(parts[0])) {
                          tempItemId = parts[1];
                     }
                }
                return tempItemId === id || (e.cellKey && (e.cellKey.startsWith(`${id}_`) || e.cellKey.endsWith(`_${id}`)));
            });

            if (this.entryManager) {
                this.entryManager.entries = entries.filter(e => {
                    let tempItemId = e.itemId;
                    if (!tempItemId && e.cellKey) {
                         const parts = e.cellKey.split('_');
                         tempItemId = parts[0];
                         if (!/^[0-9]+$/.test(tempItemId) && parts.length >= 2 && /^[0-9]{4}-[0-9]{2}$/.test(parts[0])) {
                              tempItemId = parts[1];
                         }
                    }
                    return !(tempItemId === id || (e.cellKey && (e.cellKey.startsWith(`${id}_`) || e.cellKey.endsWith(`_${id}`))));
                });
            }

            // Push changes
            await this.syncService.push('items', id, true, 'id', false, getDeletionTimestamp('items', id));
            for (const entry of entriesToDel) {
                await this.syncService.push('entries', entry.id, true, 'id', false, getDeletionTimestamp('entries', entry.id));

                // Track in tombstone (már a db.deleteItemWithEntries kezeli belül)
            }

        } catch (e) {
            console.error('[ItemManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
}

export class MonthManager {
    constructor(db, syncService) { 
        this.db = db; 
        this.syncService = syncService;
        this.months = [];
        this.monthRecords = [];
    }
    
    async load() { 
        try {
            const data = await this.db.getAll('months');
            this.monthRecords = data.map(record => ({ ...record }));
            this.months = data.map(m => m.month).sort();
        } catch (e) {
            console.error('[MonthManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async add(month) {
        try {
            const data = { month, updated_at: new Date().toISOString() };
            await this.db.save('months', data);
            const newMonths = [...this.months, month];
            newMonths.sort();
            this.months = newMonths;
            this.monthRecords = [...this.monthRecords.filter(record => record.month !== month), data];
            await this.syncService.push('months', data, false, 'month');
        } catch (e) {
            console.error('[MonthManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async delete(month) {
        try {
            await this.db.delete('months', month);
            this.months = this.months.filter(m => m !== month);
            this.monthRecords = this.monthRecords.filter(record => record.month !== month);
            await this.syncService.push('months', month, true, 'month');
        } catch (e) {
            console.error('[MonthManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
}

export class EntryManager {
    constructor(db, syncService) { 
        this.db = db; 
        this.syncService = syncService;
        this.entries = [];
    }
    
    async load() { 
        try {
            const data = await this.db.getAll('entries');
            // Normalize cellKey and coordinates: explicit valid itemId and month are authoritative.
            // Persist normalized records to DB when conflicting or missing so storage does not remain contradictory.
            const recordsToPersist = [];
            data.forEach(e => {
                const parsed = parseCellKey(e);
                let changed = false;

                if (parsed.itemId && e.itemId !== parsed.itemId) {
                    e.itemId = parsed.itemId;
                    changed = true;
                }
                if (parsed.month && e.month !== parsed.month) {
                    e.month = parsed.month;
                    changed = true;
                }

                // Canonical cellKey normalization: ensure cellKey represents the canonical coordinates when missing or when it parses to conflicting coordinates
                if (e.itemId && e.month) {
                    if (!e.cellKey) {
                        e.cellKey = `${e.itemId}_${e.month}`;
                        changed = true;
                    } else {
                        const keyParsed = parseCellKey(e.cellKey);
                        // A cellKey is conflicting only if it parses to valid coordinates that differ from explicit e.itemId / e.month
                        if (keyParsed.itemId && keyParsed.month && (keyParsed.itemId !== e.itemId || keyParsed.month !== e.month)) {
                            const parts = typeof e.cellKey === 'string' ? e.cellKey.split('_') : [];
                            const lastPart = parts[parts.length - 1];
                            const hasTimestamp = parts.length > 2 && /^[0-9]+$/.test(lastPart);
                            e.cellKey = hasTimestamp ? `${e.itemId}_${e.month}_${lastPart}` : `${e.itemId}_${e.month}`;
                            changed = true;
                        }
                    }
                }

                if (changed) {
                    recordsToPersist.push(e);
                }
            });

            if (recordsToPersist.length > 0 && this.db && typeof this.db.save === 'function') {
                for (const rec of recordsToPersist) {
                    try {
                        await this.db.save('entries', rec);
                    } catch (err) {
                        console.warn('[EntryManager] Warning persisting normalized entry:', err);
                    }
                }
            }

            this.entries = data;
        } catch (e) {
            console.error('[EntryManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async getByCellKey(cellKeyPrefix) {
        const target = parseCellKey(cellKeyPrefix);
        if (!target.itemId || !target.month) return [];
        return this.entries.filter(e => {
            const parsed = parseCellKey(e);
            return parsed.itemId === target.itemId && parsed.month === target.month;
        });
    }
    
    async saveEntry(entry) {
        try {
            if (!entry.id) entry.id = generateUUID();
            if (!entry.updated_at) entry.updated_at = new Date().toISOString();

            // Canonical coordinate resolution: valid explicit itemId and month are authoritative
            const parsed = parseCellKey(entry);
            if (parsed.itemId) entry.itemId = parsed.itemId;
            if (parsed.month) entry.month = parsed.month;

            // Ensure cellKey matches canonical coordinates
            if (entry.itemId && entry.month) {
                if (!entry.cellKey) {
                    entry.cellKey = `${entry.itemId}_${entry.month}_${Date.now()}`;
                } else {
                    const keyParsed = parseCellKey(entry.cellKey);
                    if (keyParsed.itemId && keyParsed.month && (keyParsed.itemId !== entry.itemId || keyParsed.month !== entry.month)) {
                        const parts = typeof entry.cellKey === 'string' ? entry.cellKey.split('_') : [];
                        const lastPart = parts[parts.length - 1];
                        const hasTimestamp = parts.length > 2 && /^[0-9]+$/.test(lastPart);
                        entry.cellKey = hasTimestamp ? `${entry.itemId}_${entry.month}_${lastPart}` : `${entry.itemId}_${entry.month}_${Date.now()}`;
                    }
                }
            }
            await this.db.save('entries', entry);

            const idx = this.entries.findIndex(e => e.id === entry.id);
            const newEntries = [...this.entries];
            if (idx !== -1) newEntries[idx] = entry;
            else newEntries.push(entry);
            this.entries = newEntries;

            await this.syncService.push('entries', entry);
            return entry;
        } catch (e) {
            console.error('[EntryManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
    
    async deleteEntry(id) {
        try {
            await this.db.delete('entries', id);
            this.entries = this.entries.filter(e => e.id !== id);
            await this.syncService.push('entries', id, true);
        } catch (e) {
            console.error('[EntryManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }
}

// ==================== 3. CONFIGURATION MANAGER ====================
import { exchangeRateService } from '../src/services/currency/ExchangeRateService.js';
import { resolveDefaultCurrency } from '../src/utils/currency-utils.js';

export class ConfigManager {
    constructor() {
        this.exchangeRateService = exchangeRateService;
        this.primaryCurrency = (typeof localStorage !== 'undefined' && localStorage.getItem('app_primary_currency') === 'EUR') ? 'EUR' : 'HUF';

        this.defaultEurRate = this.exchangeRateService.getState().manualFallbackRate;
        this.eurRate = this.exchangeRateService.getRate();
        this.useLiveEur = this.exchangeRateService.isLiveActive();
        this.useSupabase = (typeof localStorage !== 'undefined' && localStorage.getItem('supabase_use') === 'true');
        this.weatherCity = (typeof localStorage !== 'undefined' ? localStorage.getItem('weather_city') : null) || 'Budapest';
        
        let savedUrl = (typeof localStorage !== 'undefined' ? localStorage.getItem('supabase_url') : '') || '';
        if (savedUrl) {
            savedUrl = savedUrl.trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
            if (!savedUrl.startsWith('http://') && !savedUrl.startsWith('https://')) {
                savedUrl = 'https://' + savedUrl;
            }
        }
        this.supabaseConfig = {
            url: savedUrl,
            key: (typeof localStorage !== 'undefined' ? localStorage.getItem('supabase_key') : '') || ''
        };
        this.aiConfig = {
            apiKey: (typeof localStorage !== 'undefined' ? localStorage.getItem('ai_api_key') : '') || '',
            model: (typeof localStorage !== 'undefined' ? localStorage.getItem('ai_model') : '') || 'gemini-3.5-flash'
        };

        this.exchangeRateService.subscribe(state => {
            this.eurRate = state.rate;
            this.defaultEurRate = state.manualFallbackRate;
            this.useLiveEur = state.useLiveEur;
        });
    }

    async watchDogEur(uiCallback) {
        const state = await this.exchangeRateService.fetchLiveRate();
        this.eurRate = state.rate;
        this.defaultEurRate = state.manualFallbackRate;
        this.useLiveEur = state.useLiveEur;
        if (typeof uiCallback === 'function') {
            uiCallback(state.rate.toFixed ? state.rate.toFixed(2) : String(state.rate), state.status);
        }
        return state;
    }

    saveSettings(settings) {
        if (!settings || typeof settings !== 'object') return false;
        const { url, key, useCloud, eurRate, useLiveEur, weatherCity, primaryCurrency } = settings;

        if (url !== undefined) {
            this.supabaseConfig.url = url;
            if (typeof localStorage !== 'undefined') localStorage.setItem('supabase_url', url);
        }
        if (key !== undefined) {
            this.supabaseConfig.key = key;
            if (typeof localStorage !== 'undefined') localStorage.setItem('supabase_key', key);
        }
        if (useCloud !== undefined) {
            this.useSupabase = Boolean(useCloud);
            if (typeof localStorage !== 'undefined') localStorage.setItem('supabase_use', this.useSupabase ? 'true' : 'false');
        }
        if (weatherCity !== undefined) {
            this.weatherCity = weatherCity;
            if (typeof localStorage !== 'undefined') localStorage.setItem('weather_city', weatherCity);
        }
        if (primaryCurrency !== undefined) {
            this.primaryCurrency = primaryCurrency === 'EUR' ? 'EUR' : 'HUF';
            if (typeof localStorage !== 'undefined') localStorage.setItem('app_primary_currency', this.primaryCurrency);
        }
        if (eurRate !== undefined) {
            this.exchangeRateService.setManualFallbackRate(eurRate);
            this.defaultEurRate = this.exchangeRateService.getState().manualFallbackRate;
            this.eurRate = this.exchangeRateService.getRate();
        }
        if (useLiveEur !== undefined) {
            this.exchangeRateService.setUseLiveEur(useLiveEur);
            this.useLiveEur = this.exchangeRateService.isLiveActive();
            this.eurRate = this.exchangeRateService.getRate();
        }

        return true;
    }

    setSupabaseEnabled(enabled) {
        this.useSupabase = Boolean(enabled);
        localStorage.setItem('supabase_use', this.useSupabase ? 'true' : 'false');
    }
}

// ==================== 4. CLOUD SYNC SYSTEM ====================

export class CloudSync {
    constructor(configManager) {
        this.config = configManager;
        this.client = null;
        this.clientConfigUrl = null;
        this.clientConfigKey = null;
        this.tablesMissing = false;
        this.upsertTimeoutMs = 15000; // Explicit per-attempt deadline for cloud writes
        this.init();
    }

    async assertAuthenticated() {
        if (!this.config.requireSupabaseAuth) return null;
        if (!this.client?.auth?.getSession) {
            const error = new Error('Supabase Auth kliens nem érhető el.');
            error.code = 'AUTH_REQUIRED';
            throw error;
        }
        const { data, error } = await this.client.auth.getSession();
        if (error) throw error;
        const user = data?.session?.user;
        if (!user?.id || user.id !== OWNER_USER_ID) {
            const authError = new Error('A tulajdonosi Supabase-fiók hitelesítése szükséges a felhő eléréséhez.');
            authError.code = 'AUTH_REQUIRED';
            throw authError;
        }
        return user;
    }

    init() {
        const url = this.config.supabaseConfig?.url;
        const key = this.config.supabaseConfig?.key;

        if (!this.config.useSupabase || !url || !key) {
            this.client = null;
            this.clientConfigUrl = null;
            this.clientConfigKey = null;
            return;
        }

        // RemoteConfigManager and BootManager both call init(). Reuse the same
        // client for an unchanged project so the Auth listener/session lifecycle
        // is not split across multiple Supabase client instances.
        if (this.client && this.clientConfigUrl === url && this.clientConfigKey === key) {
            return;
        }

        try {
            if (!window.supabase) {
                console.warn('[CLOUD] Supabase library not loaded');
                this.client = null;
                return;
            }

            this.client = window.supabase.createClient(url, key, {
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true
                }
            });
            this.clientConfigUrl = url;
            this.clientConfigKey = key;
            console.log('[CLOUD] Supabase client initialized successfully');
        } catch (e) {
            this.client = null;
            this.clientConfigUrl = null;
            this.clientConfigKey = null;
            console.error('[CLOUD] Supabase initialization failed', e);
        }
    }

    /**
     * Egyedi sor beszúrása vagy frissítése a felhőben (hibát dob, ha sikertelen)
     */
    async upsert(storeName, data, customKey = 'id') {
        if (!this.client || !this.config.useSupabase) {
            throw new Error('Supabase kliens nincs inicializálva vagy ki van kapcsolva');
        }
        await this.assertAuthenticated();

        if (!data || typeof data !== 'object') {
            console.error('[CLOUD] Érvénytelen adat:', data, 'storeName:', storeName);
            throw new Error('Érvénytelen adat az upsert művelethez');
        }

        let currentData = { ...data };
        let attempts = 0;
        const maxAttempts = 3;
        const timeoutMs = Number.isFinite(this.upsertTimeoutMs) && this.upsertTimeoutMs > 0
            ? this.upsertTimeoutMs
            : 15000;

        while (attempts < maxAttempts) {
            try {
                const controller = new AbortController();
                let timeoutId;
                let query = this.client
                    .from(storeName)
                    .upsert(currentData, { onConflict: customKey });

                const supportsAbortSignal = typeof query?.abortSignal === 'function';
                if (supportsAbortSignal) {
                    query = query.abortSignal(controller.signal);
                } else {
                    // Older test doubles/compatible clients may not expose abortSignal.
                    // The deadline still releases the caller; the official Supabase client
                    // takes the abortable path above.
                    console.warn('[CLOUD] Query abortSignal unavailable; applying response deadline without transport cancellation.');
                }

                const timeoutPromise = new Promise((_, reject) => {
                    timeoutId = setTimeout(() => {
                        const timeoutError = new Error(`Supabase upsert időtúllépés (${timeoutMs} ms): ${storeName}`);
                        timeoutError.code = 'CELL_SYNC_TIMEOUT';
                        if (supportsAbortSignal) controller.abort(timeoutError);
                        reject(timeoutError);
                    }, timeoutMs);
                });

                let result;
                try {
                    result = await Promise.race([query, timeoutPromise]);
                } finally {
                    clearTimeout(timeoutId);
                }

                const { error } = result || {};
                if (error) throw error;

                console.log(`[CLOUD] ${storeName} egyedi upsert sikeres`);
                return;
            } catch (err) {
                if (err?.code === 'CELL_SYNC_TIMEOUT') throw err;
                if (err?.name === 'AbortError') {
                    err.code = 'CELL_SYNC_TIMEOUT';
                    err.message = `Supabase upsert megszakadt az időkorlát miatt: ${storeName}`;
                    throw err;
                }

                // 42703 is undefined_column in Postgres, PGRST204 is PostgREST column not found
                const isColumnError = err.code === '42703' || err.code === 'PGRST204' ||
                                      (err.message && (err.message.toLowerCase().includes('column') &&
                                      (err.message.toLowerCase().includes('does not exist') ||
                                       err.message.toLowerCase().includes('not found') ||
                                       err.message.toLowerCase().includes('could not find'))));

                if (isColumnError && attempts < maxAttempts - 1) {
                    let columnName = null;
                    const match = err.message.match(/column "([^"]+)"/i) ||
                                  err.message.match(/the '([^']+)' column/i) ||
                                  err.message.match(/column '([^']+)'/i) ||
                                  err.message.match(/column ([a-zA-Z0-9_]+)/i);
                    if (match) {
                        columnName = match[1];
                    } else if (err.message.includes('isStorno')) {
                        columnName = 'isStorno';
                    }

                    if (columnName && Object.prototype.hasOwnProperty.call(currentData, columnName)) {
                        console.warn(`[CLOUD] ${storeName} táblában nem létezik a(z) "${columnName}" oszlop. Eltávolítjuk a felhőbe küldés előtt és újrapróbáljuk.`);
                        delete currentData[columnName];
                        attempts++;
                        continue;
                    }
                }

                if (err.code === '42P01' || (err.message && (err.message.includes('relation') || err.message.includes('does not exist')))) {
                    if (['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'deleted_records', 'app_settings'].includes(storeName)) {
                        this.tablesMissing = true;
                    }
                }
                throw err;
            }
        }
    }

    /**
     * Egyedi sor törlése a felhőben (hibát dob, ha sikertelen)
     */
    async delete(storeName, data, customKey = 'id') {
        if (!this.client || !this.config.useSupabase) {
            throw new Error('Supabase kliens nincs inicializálva vagy ki van kapcsolva');
        }
        await this.assertAuthenticated();

        let keyValue = typeof data === 'object' && data !== null ? data[customKey] : data;
        if (keyValue === undefined && typeof data === 'object' && data !== null) {
            keyValue = data.id;
        }

        if (keyValue === undefined || keyValue === null) {
            throw new Error('Hiányzó kulcsmező a törlés művelethez');
        }

        try {
            const { error } = await this.client
                .from(storeName)
                .delete()
                .eq(customKey, keyValue);

            if (error) {
                if (error.code === '42P01') {
                    if (['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'deleted_records', 'app_settings'].includes(storeName)) {
                        this.tablesMissing = true;
                    }
                }
                throw error;
            }
            console.log(`[CLOUD] ${storeName} egyedi törlés sikeres (${customKey}: ${keyValue})`);
        } catch (err) {
            if (err.code === '42P01' || (err.message && (err.message.includes('relation') || err.message.includes('does not exist')))) {
                if (['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'plugin_records', 'deleted_records', 'app_settings'].includes(storeName)) {
                    this.tablesMissing = true;
                }
            }
            throw err;
        }
    }

    // ========================================================
    // === JAVÍTOTT PUSH (törlés logika) ===
    // ========================================================

    async push(storeName, data, isDelete = false, customKey = 'id') {
        if (!this.client || !this.config.useSupabase) {
            console.log(`[CLOUD] Push skipped: ${!this.client ? 'no client' : 'supabase disabled'}`);
            return;
        }
        await this.assertAuthenticated();

        try {
            if (isDelete) {
                // Törlés: data lehet ID vagy objektum
                let keyValue;
                if (typeof data === 'object' && data !== null) {
                    keyValue = data[customKey];
                    // Ha nincs kulcs, próbáljuk az 'id'-t
                    if (keyValue === undefined) {
                        keyValue = data.id;
                    }
                } else {
                    keyValue = data;
                }

                if (keyValue === undefined || keyValue === null) {
                    console.warn('[CLOUD] Delete: nincs érvényes kulcs', { data, customKey });
                    throw new Error('Hiányzó kulcsmező a törlés művelethez');
                }

                const { error } = await this.client
                    .from(storeName)
                    .delete()
                    .eq(customKey, keyValue);

                if (error) throw error;
                console.log(`[CLOUD] ${storeName} delete successful (${customKey}: ${keyValue})`);

            } else {
                // Upsert: data objektum
                if (!data || typeof data !== 'object') {
                    console.warn('[CLOUD] Upsert: érvénytelen adat', data);
                    throw new Error('Érvénytelen adat az upsert művelethez');
                }

                await this.upsert(storeName, data, customKey);
            }

        } catch (err) {
            console.warn(`[CLOUD] Sync error on ${storeName}:`, err.message);
            throw err;
        }
    }

    // ========================================================
    // === ÚJ: BULK PUSH (tömeges műveletek) ===
    // ========================================================

    /**
     * Tömeges push művelet (gyorsabb, mint egyesével)
     * @param {string} storeName - Tábla neve
     * @param {Array} dataArray - Adatok tömbje
     * @param {string} customKey - Kulcs mező neve (alapértelmezett: 'id')
     * @param {boolean} isDelete - Törlés művelet-e
     * @returns {Promise<{success: number, failed: number, errors: Array}>}
     */
    async pushBulk(storeName, dataArray, customKey = 'id', isDelete = false) {
        if (!this.client || !this.config.useSupabase) {
            console.log(`[CLOUD] Bulk push skipped: no client or supabase disabled`);
            return { success: 0, failed: dataArray?.length || 0, errors: [] };
        }
        await this.assertAuthenticated();

        if (!dataArray || dataArray.length === 0) {
            return { success: 0, failed: 0, errors: [] };
        }

        const result = { success: 0, failed: 0, errors: [] };

        try {
            if (isDelete) {
                // Törlés: egyesével kell, mert a Supabase nem támogatja a bulk deletet
                for (const item of dataArray) {
                    try {
                        await this.push(storeName, item, true, customKey);
                        result.success++;
                    } catch (e) {
                        result.failed++;
                        result.errors.push({ item, error: e.message });
                    }
                }
            } else {
                // Upsert: tömegesen
                const { error } = await this.client
                    .from(storeName)
                    .upsert(dataArray, { 
                        onConflict: customKey,
                        ignoreDuplicates: false 
                    });

                if (error) {
                    // Ha a bulk hiba, próbáljuk egyesével
                    console.warn(`[CLOUD] Bulk upsert failed, trying individually:`, error.message);
                    for (const item of dataArray) {
                        try {
                            await this.push(storeName, item, false, customKey);
                            result.success++;
                        } catch (e) {
                            result.failed++;
                            result.errors.push({ item, error: e.message });
                        }
                    }
                } else {
                    result.success = dataArray.length;
                }
            }

            console.log(`[CLOUD] Bulk push ${storeName}: ${result.success} success, ${result.failed} failed`);
            return result;

        } catch (err) {
            console.warn(`[CLOUD] Bulk push error on ${storeName}:`, err.message);
            // Fallback: egyesével
            for (const item of dataArray) {
                try {
                    await this.push(storeName, item, isDelete, customKey);
                    result.success++;
                } catch (e) {
                    result.failed++;
                    result.errors.push({ item, error: e.message });
                }
            }
            return result;
        }
    }

    // ========================================================
    // === PULL (változatlan) ===
    // ========================================================

    async pull(storeName) {
        if (!this.client || !this.config.useSupabase) {
            console.log(`[CLOUD] Pull skipped: ${!this.client ? 'no client' : 'supabase disabled'}`);
            return [];
        }
        await this.assertAuthenticated();

        try {
            const { data, error } = await this.client
                .from(storeName)
                .select('*');

            if (error) {
                if (error.code === '42P01') {
                    if (['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'deleted_records', 'app_settings'].includes(storeName)) {
                        this.tablesMissing = true;
                    }
                }
                throw error;
            }
            console.log(`[CLOUD] ${storeName} pull: ${data?.length || 0} records`);
            return data || [];

        } catch (err) {
            console.warn(`[CLOUD] Pull error from ${storeName}:`, err.message);
            if (err.code === '42P01' || (err.message && (err.message.includes('relation') || err.message.includes('does not exist')))) {
                if (['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'deleted_records', 'app_settings'].includes(storeName)) {
                    this.tablesMissing = true;
                }
            }
            throw err;
        }
    }

    /**
     * Fetch only one row for delete verification instead of downloading a full table.
     * Returns an array to keep the SyncService caller contract consistent with pull().
     */
    async pullByKey(storeName, keyField, keyValue) {
        if (!this.client || !this.config.useSupabase) return [];
        if (!['id', 'month'].includes(keyField)) {
            throw new Error(`Unsupported cloud lookup key: ${keyField}`);
        }
        await this.assertAuthenticated();
        const { data, error } = await this.client
            .from(storeName)
            .select('*')
            .eq(keyField, keyValue);
        if (error) throw error;
        return data || [];
    }

    /**
     * Pull minden táblából
     */
    async pullAll() {
        const tables = ['items', 'months', 'entries', 'templates', 'reminders', 'incomings', 'incoming_senders', 'works', 'plugin_records'];
        const result = {};

        this.tablesMissing = false;

        for (const table of tables) {
            result[table] = await this.pull(table);
        }

        return result;
    }

    // ========================================================
    // === FULL SYNC (kiegészítve) ===
    // ========================================================

    async fullSync() {
        if (!this.client || !this.config.useSupabase) {
            console.log('[CLOUD] Full sync skipped: no client or supabase disabled');
            return { status: 'skipped', message: 'No Supabase connection' };
        }

        try {
            // Pull adatok
            const cloudData = await this.pullAll();

            // Itt jönne a merge logika
            console.log('[CLOUD] Full sync data received:', {
                items: cloudData.items?.length || 0,
                entries: cloudData.entries?.length || 0,
                months: cloudData.months?.length || 0,
                templates: cloudData.templates?.length || 0,
                reminders: cloudData.reminders?.length || 0,
                incomings: cloudData.incomings?.length || 0,
                incoming_senders: cloudData.incoming_senders?.length || 0
            });

            return { status: 'success', data: cloudData };

        } catch (e) {
            console.warn('[CLOUD] Full sync error:', e);
            return { status: 'error', message: e.message };
        }
    }

    /**
     * Teljes felhő adatbázis törlése (minden sor törlése a táblákból)
     */
    async wipeCloudDatabase() {
        if (!this.client || !this.config.useSupabase) {
            throw new Error('Supabase kliens nincs inicializálva vagy ki van kapcsolva!');
        }

        const tables = [
            { name: 'items', key: 'id', type: 'text' },
            { name: 'months', key: 'month', type: 'text' },
            { name: 'entries', key: 'id', type: 'text' },
            { name: 'templates', key: 'id', type: 'text' },
            { name: 'reminders', key: 'id', type: 'text' },
            { name: 'incomings', key: 'id', type: 'text' },
            { name: 'incoming_senders', key: 'id', type: 'text' },
            { name: 'works', key: 'id', type: 'text' },
            { name: 'plugin_records', key: 'id', type: 'text' },
            { name: 'deleted_records', key: 'id', type: 'text' }
        ];

        const errors = [];
        for (const table of tables) {
            try {
                let query = this.client.from(table.name).delete();
                if (table.type === 'bigint') {
                    query = query.neq(table.key, -999999);
                } else {
                    query = query.neq(table.key, '00000000-0000-0000-0000-000000000000');
                }
                
                const { error } = await query;
                if (error) {
                    throw error;
                }
                console.log(`[CLOUD] ${table.name} tábla összes adata törölve a felhőben.`);
            } catch (err) {
                console.error(`[CLOUD] Hiba a ${table.name} tábla törlése közben:`, err);
                errors.push(`${table.name}: ${err.message || err}`);
            }
        }

        if (errors.length > 0) {
            throw new Error(`Néhány táblát nem sikerült törölni: ${errors.join(', ')}`);
        }
        
        this.tablesMissing = false;
        return true;
    }
}

export class IncomingManager {
    constructor(db, syncService) {
        this.db = db;
        this.syncService = syncService;
        this.incomings = [];
        this.senders = [];
    }

    /**
     * Adatok betöltése
     */
    async load() {
        try {
            this.incomings = await this.db.getAll('incomings') || [];
            const rawSenders = await this.db.getAll('incoming_senders') || [];

            // Öngyógyító beolvasás: Kiszűrjük az esetleges duplikátumokat az adatbázisból
            const seenNames = new Set();
            this.senders = [];
            for (const sender of rawSenders) {
                const nameNorm = String(sender.name || '').trim();
                if (nameNorm && !seenNames.has(nameNorm)) {
                    seenNames.add(nameNorm);
                    this.senders.push(sender);
                } else if (sender.id) {
                    // Ha duplikált névvel van bejegyzés, töröljük az adatbázisból is a tisztaság kedvéért
                    await this.db.delete('incoming_senders', sender.id);
                }
            }

            // Senders lista frissítése a bejegyzésekből
            await this._updateSendersFromEntries();
        } catch (e) {
            console.error('[IncomingManager] Betöltési hiba:', e);
            // queue clear removed
            throw e;
        }
    }

    /**
     * Senders lista frissítése a bejegyzésekből
     */
    async _updateSendersFromEntries() {
        const senderSet = new Set();
        this.incomings.forEach(entry => {
            if (entry.sender) {
                const nameNorm = String(entry.sender).trim();
                if (nameNorm) senderSet.add(nameNorm);
            }
        });
        
        // Meglévő senders-eket megtartjuk, de újat is hozzáadunk
        const existingSenders = new Set(this.senders.map(s => String(s.name || '').trim()));
        const newSenders = [];
        
        senderSet.forEach(name => {
            if (!existingSenders.has(name)) {
                const sender = { 
                    id: generateUUID(),
                    name, 
                    createdAt: new Date().toISOString() 
                };
                this.senders.push(sender);
                newSenders.push(sender);
                existingSenders.add(name);
            }
        });

        await Promise.all(newSenders.map(sender => this.db.save('incoming_senders', sender)));
    }

    /**
     * Bejövő tétel hozzáadása
     * @param {string} sender - Utaló neve
     * @param {string} date - Dátum (YYYY-MM-DD)
     * @param {number} amount - Összeg
     * @returns {Promise<object>} - A létrehozott tétel
     */
    async add(sender, date, amount, currency = null) {
        try {
            sender = String(sender || '').trim();
            if (!sender) {
                throw new Error('Az utaló neve nem lehet üres.');
            }
            const normalizedDate = String(date || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) || Number.isNaN(new Date(normalizedDate).getTime())) {
                throw new Error('Érvénytelen dátum formátum.');
            }
            if (isNaN(amount) || amount <= 0) {
                throw new Error('Az összegnek nagyobbnak kell lennie nullánál.');
            }

            const chosenCurrency = resolveDefaultCurrency(currency);

            // Ellenőrizzük, hogy van-e már ilyen tétel
            const existing = this.incomings.find(
                entry => entry.sender === sender && entry.date === normalizedDate
            );
            if (existing) {
                // Frissítjük a meglévőt - meglévő deviza megőrzése, ha nincs felülírva
                existing.amount = amount;
                if (currency) {
                    existing.currency = resolveDefaultCurrency(currency);
                }
                existing.updated_at = new Date().toISOString();
                await this.db.save('incomings', existing);
                return existing;
            }

            const entry = {
                id: generateUUID(),
                sender,
                date: normalizedDate,
                amount,
                currency: chosenCurrency,
                updated_at: new Date().toISOString(),
                created_at: new Date().toISOString()
            };
            await this.db.save('incomings', entry);
            this.incomings.push(entry);
            await this._updateSendersFromEntries();
            await this.syncService.push('incomings', entry);
            return entry;
        } catch (e) {
            console.error('[IncomingManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }

    /**
     * Tétel frissítése
     */
    async update(id, data) {
        try {
            const idx = this.incomings.findIndex(e => String(e.id) === String(id));
            if (idx === -1) return null;
            if (data.hasOwnProperty('amount')) {
                if (isNaN(data.amount) || data.amount <= 0) {
                    throw new Error('Az összegnek nagyobbnak kell lennie nullánál.');
                }
            }
            if (data.hasOwnProperty('sender')) {
                const senderName = String(data.sender || '').trim();
                if (!senderName) {
                    throw new Error('Az utaló neve nem lehet üres.');
                }
                data.sender = senderName;
            }
            if (data.hasOwnProperty('date')) {
                const normalizedDate = String(data.date || '').trim();
                if (!/^\d{4}-\d{2}-\d{2}$/.test(normalizedDate) || Number.isNaN(new Date(normalizedDate).getTime())) {
                    throw new Error('Érvénytelen dátum formátum.');
                }
                data.date = normalizedDate;
            }

            // Ütközésvizsgálat: nem létezhet másik tétel ugyanezzel a sender + date kulccsal
            const targetSender = data.hasOwnProperty('sender') ? data.sender : this.incomings[idx].sender;
            const targetDate = data.hasOwnProperty('date') ? data.date : this.incomings[idx].date;

            const collision = this.incomings.find(
                e => String(e.id) !== String(id) && e.sender === targetSender && e.date === targetDate
            );
            if (collision) {
                throw new Error('Már létezik bejegyzés ezzel a partnerrel és dátummal.');
            }

            const updatedCurrency = data.hasOwnProperty('currency') ? resolveDefaultCurrency(data.currency) : (this.incomings[idx].currency || 'HUF');
            const entry = { ...this.incomings[idx], ...data, currency: updatedCurrency, updated_at: new Date().toISOString() };
            await this.db.save('incomings', entry);
            this.incomings[idx] = entry;
            await this.syncService.push('incomings', entry);
            return entry;
        } catch (e) {
            console.error('[IncomingManager] Mentési hiba:', e);
            // queue clear removed
            throw e;
        }
    }

    /**
     * Tétel törlése
     */
    async delete(id) {
        try {
            await this.db.delete('incomings', id);
            this.incomings = this.incomings.filter(e => String(e.id) !== String(id));
            await this.syncService.push('incomings', id, true);
        } catch (e) {
            console.error('[IncomingManager] Törlési hiba:', e);
            // queue clear removed
            throw e;
        }
    }

    /**
     * Összes tétel törlése (karbantartás)
     */
    async deleteAll() {
        for (const entry of this.incomings) {
            await this.db.delete('incomings', entry.id);
        }
        this.incomings = [];
        // Each Database.delete() above already created its own timestamped tombstone and queue item.
    }

    /**
     * Bejövő tételek lekérése szűréssel
     */
    getBySender(sender) {
        return this.incomings.filter(e => e.sender === sender);
    }

    /**
     * Bejövő tételek lekérése dátum szerint
     */
    getByDate(date) {
        return this.incomings.filter(e => e.date === date);
    }

    /**
     * Összesítés utalónként
     */
    getTotalsBySender() {
        const totals = {};
        this.incomings.forEach(e => {
            if (!totals[e.sender]) totals[e.sender] = 0;
            totals[e.sender] += e.amount;
        });
        return totals;
    }

    /**
     * Sender hozzáadása (csak név)
     */
    addSender(name) {
        if (this.senders.find(s => s.name === name)) return null;
        const sender = { id: Date.now() + '_' + name, name, createdAt: new Date().toISOString() };
        this.senders.push(sender);
        this.db.save('incoming_senders', sender);
        this.syncService.push('incoming_senders', sender);
        return sender;
    }

    /**
     * Sender törlése (csak akkor, ha nincs hozzá tétel)
     */
    deleteSender(name) {
        const hasEntries = this.incomings.some(e => e.sender === name);
        if (hasEntries) {
            throw new Error('Nem törölhető, mert vannak hozzá tartozó tételek!');
        }
        const sender = this.senders.find(s => s.name === name);
        this.senders = this.senders.filter(s => s.name !== name);
        if (sender) {
            this.db.delete('incoming_senders', sender.id);
            this.syncService.push('incoming_senders', sender.id, true);
        }
    }

    /**
     * Sender lista lekérése
     */
    getSenders() {
        return [...new Set(this.senders.map(s => String(s.name || '').trim()))].sort();
    }
}
