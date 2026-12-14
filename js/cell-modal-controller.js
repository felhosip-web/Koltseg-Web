// js/cell-modal-controller.js
// Cell Modal Controller - Rész-tételek kezelése egy cellában (2026-os javított verzió)

import { parseCellKey, isValidMonth, isValidItemId } from './utils/cell-key-utils.js';
import { resolveDefaultCurrency } from '../src/utils/currency-utils.js';

export class CellModalController {
    /**
     * Konstruktor - Cell Modal vezérlő inicializálása
     * @param {Object} app - Az alkalmazás fő példánya
     */
    constructor(app) {
        this.app = app;

        // Aktuális állapot
        this.currentCellBaseKey = null;   // Pl.: "5_2026-07"
        this.selectedColor = 'transparent';
        this.editingEntryId = null;       // Szerkesztés esetén az aktuális entry ID
        this.modalSessionId = 0;
        this.saveInFlight = false;

        // Event listener-ek tisztításához (memory leak megelőzés)
        this.boundEvents = new Set();
    }

    /**
     * Modal megnyitása egy cellára kattintva
     */
    open(cellElement) {
        this.modalSessionId += 1;
        this.currentCellBaseKey = cellElement.getAttribute('data-cellbasekey');
        this.currentExplicitItemId = cellElement.getAttribute('data-itemid') || null;
        this.currentExplicitMonth = cellElement.getAttribute('data-month') || null;

        const modalRoot = document.getElementById('costAppCellEditorRoot');
        if (!modalRoot) {
            console.error('[CellModal] A React modal gyökére nem található.');
            return;
        }

        modalRoot.dispatchEvent(new CustomEvent('cell-editor-open'));
    }

    /**
     * Űrlap alaphelyzetbe állítása (új tételhez)
     */
    resetForm() {
        this.editingEntryId = null;
        
        const defaultCurrency = resolveDefaultCurrency(null, this.app.config?.primaryCurrency);

        document.getElementById('cellAmountInput').value = '';
        document.getElementById('cellNoteInput').value = '';
        document.getElementById('cellMethodInput').value = 'Kártya';
        document.getElementById('cellCurrencyInput').value = defaultCurrency;
        
        this.selectedColor = 'transparent';

        const stornoCheckbox = document.getElementById('cellIsStorno');
        if (stornoCheckbox) {
            stornoCheckbox.checked = false;
        }
        
        // Gomb szöveg visszaállítása
        const saveBtn = document.getElementById('btnSaveCellModal');
        if (saveBtn) saveBtn.innerHTML = '<i class="fas fa-plus-circle"></i> Tétel Hozzáadása';
        
        // Színválasztó alaphelyzet
        document.querySelectorAll('.color-selector-btn').forEach(btn => {
            btn.classList.remove('ring-4', 'ring-black');
            if (btn.getAttribute('data-color') === 'transparent') {
                btn.classList.add('ring-4', 'ring-black');
            }
        });
    }

    /**
     * Rész-tételek lista frissítése a jelenlegi cellához
     * Fontos: IndexedDB-ből gyors lekérdezés
     */
    async refreshList(cellBaseKey = this.currentCellBaseKey, sessionId = this.modalSessionId) {
        const container = document.getElementById('subEntriesContainer');
        if (!container) return;

        // Gyors és indexelt lekérdezés
        const cellEntries = await this.app.entries.getByCellKey(cellBaseKey);
        if (sessionId !== this.modalSessionId || cellBaseKey !== this.currentCellBaseKey) return;

        if (cellEntries.length === 0) {
            container.innerHTML = `
                <p class="text-[11px] text-center text-gray-400 py-6 italic">
                    Nincsenek rész-tételek ebben a cellában.
                </p>`;
            return;
        }

        let html = '';
        
        cellEntries.forEach(entry => {
            const bgColor = entry.color && entry.color !== 'transparent' 
                ? entry.color 
                : '#f8fafc';
            
            const isStorno = !!entry.isStorno;
            const stornoClass = isStorno ? 'line-through text-red-900 opacity-60' : '';
            const stornoBg = isStorno ? 'background-color: #fef2f2;' : `background-color: ${bgColor}`;
            const stornoBorder = isStorno ? 'border-red-200' : 'border-gray-100';

            html += `
                <div class="p-3 rounded-2xl flex justify-between items-start border ${stornoBorder} hover:border-gray-200 transition-all group" 
                     style="${stornoBg}">
                    <div class="flex-1 min-w-0">
                        <div class="flex items-baseline gap-2 flex-wrap">
                            <span class="font-bold text-gray-900 text-base ${stornoClass}">
                                ${entry.amount.toLocaleString('hu-HU')} ${entry.currency || 'HUF'}
                            </span>
                            <span class="px-2 py-0.5 text-[10px] font-mono bg-black/5 rounded">
                                ${entry.paymentMethod}
                            </span>
                            ${isStorno ? `
                                <span class="px-2 py-0.5 text-[10px] font-black bg-red-100 text-red-600 rounded flex items-center gap-1">
                                    <i class="fas fa-ban"></i> SZTORNÓ
                                </span>
                            ` : ''}
                        </div>
                        ${entry.note ? `
                            <p class="text-xs text-gray-600 mt-1 line-clamp-2 ${stornoClass}">${entry.note}</p>
                        ` : ''}
                    </div>
                    
                    <div class="flex gap-1 opacity-70 group-hover:opacity-100 transition-all">
                        <button class="btn-edit-sub-entry w-8 h-8 flex items-center justify-center hover:bg-blue-100 hover:text-blue-600 rounded-xl transition" 
                                data-id="${entry.id}">
                            <i class="fas fa-pen text-sm"></i>
                        </button>
                        <button class="btn-delete-sub-entry w-8 h-8 flex items-center justify-center hover:bg-red-100 hover:text-red-600 rounded-xl transition" 
                                data-id="${entry.id}">
                            <i class="fas fa-trash-can text-sm"></i>
                        </button>
                    </div>
                </div>`;
        });

        container.innerHTML = html;
        
        this._attachListEventListeners();
    }

    /**
     * Event listener-ek felvétele a lista gombjaira
     * (cleanup előbb történik)
     */
    _attachListEventListeners() {
        this._cleanupEvents(); // régi listener-ek eltávolítása

        // Színválasztó gombok
        document.querySelectorAll('.color-selector-btn').forEach(btn => {
            const handler = (e) => {
                this.selectedColor = e.currentTarget.getAttribute('data-color');
                document.querySelectorAll('.color-selector-btn').forEach(b => b.classList.remove('ring-4', 'ring-black'));
                e.currentTarget.classList.add('ring-4', 'ring-black');
            };
            btn.addEventListener('click', handler);
            this.boundEvents.add({ element: btn, type: 'click', handler });
        });

        // Szerkesztés gombok
        document.querySelectorAll('.btn-edit-sub-entry').forEach(btn => {
            const handler = (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                this.editEntry(id);
            };
            btn.addEventListener('click', handler);
            this.boundEvents.add({ element: btn, type: 'click', handler });
        });

        // Törlés gombok
        document.querySelectorAll('.btn-delete-sub-entry').forEach(btn => {
            const handler = async (e) => {
                const id = e.currentTarget.getAttribute('data-id');
                await this.deleteEntry(id);
            };
            btn.addEventListener('click', handler);
            this.boundEvents.add({ element: btn, type: 'click', handler });
        });
    }

    /**
     * Régi event listener-ek eltávolítása (memory leak védelem)
     */
    _cleanupEvents() {
        this.boundEvents.forEach(({ element, type, handler }) => {
            element.removeEventListener(type, handler);
        });
        this.boundEvents.clear();
    }

    /**
     * Egy meglévő tétel szerkesztése
     */
    editEntry(id) {
        const entry = this.app.entries.entries.find(ent => String(ent.id) === String(id));
        if (!entry) return;

        this.editingEntryId = entry.id;

        document.getElementById('cellAmountInput').value = entry.amount;
        // Preserves original transaction currency regardless of current primaryCurrency
        document.getElementById('cellCurrencyInput').value = entry.currency || 'HUF';
        document.getElementById('cellMethodInput').value = entry.paymentMethod || 'Kártya';
        document.getElementById('cellNoteInput').value = entry.note || '';
        
        const stornoCheckbox = document.getElementById('cellIsStorno');
        if (stornoCheckbox) {
            stornoCheckbox.checked = !!entry.isStorno;
        }

        this.selectedColor = entry.color || 'transparent';

        // Szín gombok frissítése
        document.querySelectorAll('.color-selector-btn').forEach(b => {
            b.classList.remove('ring-4', 'ring-black');
            if (b.getAttribute('data-color') === this.selectedColor) {
                b.classList.add('ring-4', 'ring-black');
            }
        });

        const saveBtn = document.getElementById('btnSaveCellModal');
        if (saveBtn) saveBtn.innerHTML = '<i class="fas fa-save"></i> Tétel Módosítása';
    }

    /**
     * Rész-tétel törlése
     */
    async deleteEntry(id) {
        const targetEntry = this.app.entries.entries.find(ent => String(ent.id) === String(id));
        if (!targetEntry) return;

        const confirmed = await this.app.hmiNotif.showConfirm({
            title: 'Rész-tétel törlése',
            message: `Biztosan törli ezt a rész-tételt?\n\n${targetEntry.amount.toLocaleString()} ${targetEntry.currency || 'HUF'}`,
            type: 'danger',
            confirmText: 'Törlés'
        });

        if (!confirmed) return;

        try {
            await this.app.entries.deleteEntry(targetEntry.id);
            await this.app.entries.load();

            this.app.hmiNotif.showToast('Rész-tétel törölve', 'success');
        } catch (error) {
            console.error('[CellModal] Hiba a törlés során:', error);

            this.app.hmiNotif.showToast('Hiba törlés közben.', 'error');
        } finally {
            this.app.updateReactStore?.();
            this.refreshList();                   // Lista frissítése
        }
    }

    /**
     * Új tétel mentése vagy meglévő módosítása
     */
    async save() {
        if (this.saveInFlight) return false;
        this.saveInFlight = true;

        const sessionId = this.modalSessionId;
        const cellBaseKey = this.currentCellBaseKey;
        let entryData = null;

        try {
            const amountStr = document.getElementById('cellAmountInput')?.value?.trim() ?? '';
            const amount = Number.parseFloat(amountStr);
            if (!Number.isFinite(amount) || amount <= 0) {
                this.app.hmiNotif?.showToast?.('Érvénytelen összeg!', 'error');
                return false;
            }

            const currency = resolveDefaultCurrency(
                document.getElementById('cellCurrencyInput')?.value,
                this.app.config?.primaryCurrency
            );
            const paymentMethod = document.getElementById('cellMethodInput')?.value || 'Kártya';
            const note = document.getElementById('cellNoteInput')?.value?.trim() || '';
            const isStorno = Boolean(document.getElementById('cellIsStorno')?.checked);

            let itemId = this.currentExplicitItemId;
            let month = this.currentExplicitMonth;
            if (!isValidItemId(itemId) || !isValidMonth(month)) {
                const parsedCell = parseCellKey(cellBaseKey);
                if (!isValidItemId(parsedCell.itemId) || !isValidMonth(parsedCell.month)) {
                    this.app.hmiNotif?.showToast?.('Érvénytelen cella azonosító!', 'error');
                    return false;
                }
                itemId = parsedCell.itemId;
                month = parsedCell.month;
            }

            const isEditing = this.editingEntryId !== null;
            const oldEntry = isEditing
                ? this.app.entries.entries.find(e => String(e.id) === String(this.editingEntryId))
                : null;
            entryData = {
                ...(isEditing ? { id: this.editingEntryId } : {}),
                cellKey: oldEntry?.cellKey || `${cellBaseKey}_${Date.now()}`,
                itemId,
                month,
                amount,
                currency,
                paymentMethod,
                note,
                color: this._normalizeColor(this.selectedColor),
                isStorno,
                timestamp: oldEntry?.timestamp || new Date().toISOString(),
                updated_at: new Date().toISOString()
            };

            await this.app.entries.saveEntry(entryData);
            await this.app.entries.load();
            this.app.updateReactStore?.();

            if (sessionId === this.modalSessionId) {
                await this.refreshList(cellBaseKey, sessionId);
                if (sessionId === this.modalSessionId) this.resetForm();
            }

            this.app.hmiNotif?.showToast?.(
                isEditing ? 'Rész-tétel frissítve!' : 'Új rész-tétel rögzítve!',
                'success'
            );
            this.app.setSystemStatus?.('Adatok sikeresen mentve', false);
            return true;
        } catch (error) {
            console.error('[CellModal] Hiba a rész-tétel mentésekor:', error);
            const persistedEntry = entryData?.id
                ? this.app.entries.entries.find(e => String(e.id) === String(entryData.id))
                : null;
            if (persistedEntry && sessionId === this.modalSessionId) {
                this.editingEntryId = persistedEntry.id;
            }
            if (persistedEntry) this.app.updateReactStore?.();

            this.app.hmiNotif?.showToast?.(
                'A rész-tétel mentése vagy szinkronizálása sikertelen. Az adat helyi mentése ellenőrizve; próbálja újra.',
                'error'
            );
            this.app.setSystemStatus?.('Mentési hiba történt', true);
            return false;
        } finally {
            this.saveInFlight = false;
        }
    }

    _normalizeColor(color) {
        if (!color || typeof color !== 'string') return 'transparent';
        const normalized = color.trim();
        if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(normalized)) return normalized;
        if (/^rgba?\(/i.test(normalized) || /^hsla?\(/i.test(normalized)) return normalized;
        return 'transparent';
    }

    /**
     * Modal bezárása
     */
    close() {
        this.modalSessionId += 1;
        this._cleanupEvents();
        document.getElementById('costAppCellEditorRoot')
            ?.dispatchEvent(new CustomEvent('cell-editor-close'));
    }

    // Destructor-szerű metódus (ha kell takarítani)
    destroy() {
        this._cleanupEvents();
    }
}
