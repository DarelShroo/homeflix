import axios from 'axios';
import { ESTADOS_SUBIDA, CONFIG } from '../constants';
import toast from 'react-hot-toast';

const CHUNK_SIZE = 1024 * 1024 * 5; // 5MB chunks

export class ChunkedUploader {
    constructor(file, path, updateCallback, token) {
        this.file = file;
        this.path = path;
        this.updateCallback = updateCallback;
        this.token = token;
        this.tempId = `temp_${file.name}_${Date.now()}`;
        this.uploadId = null;
        this.totalChunks = Math.ceil(file.size / CHUNK_SIZE);
        this.currentChunk = 0;
        this.status = ESTADOS_SUBIDA.EN_COLA;
        this.isPaused = false;
        // Report initial state
        console.log('[ChunkedUploader] Constructor - Token:', token ? `${token.substring(0, 20)}...` : 'MISSING');
        this.token = token;
        this.reportProgress();
    }

    updateToken(token) {
        this.token = token;
        console.log('[ChunkedUploader] Token updated');
    }

    async start() {
        try {
            // Check if we have a saved state
            const savedState = this.loadState();
            if (savedState) {
                this.uploadId = savedState.uploadId;
                this.currentChunk = savedState.currentChunk;
                // Verify with server if this ID is still valid? 
                // For simplicity, we assume valid or server errors out and we restart.
            } else {
                // Initialize
                console.log('[ChunkedUploader] Initializing upload with token:', this.token ? 'Present' : 'MISSING');
                const { data } = await axios.post(`${CONFIG.API_BASE}/files/upload/init`, {
                    filename: this.file.name,
                    size: this.file.size,
                    path: this.path
                }, {
                    headers: { 'Authorization': `Bearer ${this.token}` }
                });
                this.uploadId = data.uploadId;
                this.saveState();
            }

            this.status = ESTADOS_SUBIDA.SUBIENDO;
            this.uploadLoop();
        } catch (error) {
            console.error('Upload init failed', error);
            toast.error(`Error al iniciar subida: ${error.response?.data?.message || error.message}`);
            this.fail(error);
        }
    }

    async uploadLoop() {
        if (this.isPaused || this.status !== ESTADOS_SUBIDA.SUBIENDO) return;

        // Safety check: if no ID, we must initialize first
        if (!this.uploadId) {
            console.log('[ChunkedUploader] No upload ID found in loop, restarting init...');
            return this.start();
        }

        if (this.currentChunk >= this.totalChunks) {
            await this.complete();
            return;
        }

        const start = this.currentChunk * CHUNK_SIZE;
        const end = Math.min(start + CHUNK_SIZE, this.file.size);
        const chunk = this.file.slice(start, end);
        const formData = new FormData();
        formData.append('chunk', chunk);
        formData.append('index', this.currentChunk);

        try {
            await axios.post(`/api/files/upload/chunk/${this.uploadId}`, formData, {
                headers: { 'Authorization': `Bearer ${this.token}` }
            });

            this.currentChunk++;
            this.saveState();
            this.reportProgress();

            // Next chunk
            this.uploadLoop();
        } catch (error) {
            console.error('Chunk upload failed', error);

            // Auto-recover if session expired (404/410)
            const status = error.response?.status || error.status;
            if (status == 404 || status == 410) {
                console.log('Session expired, restarting upload...');
                this.clearState();
                this.uploadId = null;
                this.currentChunk = 0;
                // Re-run start to init again
                return this.start();
            }

            // Ignore aborts/timeouts if we initiated them or if they happen during cancel
            if (error.code === 'ECONNABORTED' || error.message === 'Request aborted') {
                console.log('Upload aborted/timed out');
                return;
            }

            toast.error(`Error al subir fragmento: ${error.response?.data?.message || error.message}`);
            // Simple retry logic could go here
            // For now, pause/fail
            this.status = ESTADOS_SUBIDA.FALLIDO;
            this.reportProgress();
        }
    }

    async complete() {
        try {
            await axios.post(`/api/files/upload/complete/${this.uploadId}`, {
                totalChunks: this.totalChunks
            }, {
                headers: { 'Authorization': `Bearer ${this.token}` }
            });
            this.status = ESTADOS_SUBIDA.COMPLETADO;
            this.clearState();
            this.reportProgress();
        } catch (error) {
            console.error('Completion failed', error);

            // Auto-recover if session expired (404/410) during completion
            const status = error.response?.status || error.status;
            if (status == 404 || status == 410) {
                console.log('Session expired at completion, restarting upload...');
                this.clearState();
                this.uploadId = null;
                this.currentChunk = 0;
                // Re-run start to init again and re-upload
                return this.start();
            }

            this.fail(error);
        }
    }

    fail(error) {
        this.status = ESTADOS_SUBIDA.FALLIDO;
        this.error = error;
        this.reportProgress();
    }

    pause() {
        this.isPaused = true;
        this.status = ESTADOS_SUBIDA.EN_COLA;
        this.reportProgress();
    }

    resume() {
        this.isPaused = false;
        this.status = ESTADOS_SUBIDA.SUBIENDO;
        this.error = null; // Clear error state
        this.reportProgress(); // Update UI immediately
        this.uploadLoop();
    }

    cancel() {
        this.isPaused = true;
        this.status = ESTADOS_SUBIDA.EN_COLA; // Or a specific cancelled status if available
        // Do NOT report progress. We want to vanish silently.
        console.log('[ChunkedUploader] Cancelled silently');
    }

    reportProgress() {
        const progress = Math.round((this.currentChunk / this.totalChunks) * 100);
        this.updateCallback({
            id: this.uploadId || this.tempId,
            filename: this.file.name,
            progress,
            status: this.status,
            error: this.error,
            local: true
        });
    }

    saveState() {
        const state = {
            uploadId: this.uploadId,
            filename: this.file.name,
            currentChunk: this.currentChunk,
            path: this.path,
            lastUpdated: Date.now()
        };
        // We use a unique key for this file instance
        // Assuming filename + size + date is unique enough for local context
        const key = `upload_state_${this.file.name}_${this.file.size}`;
        localStorage.setItem(key, JSON.stringify(state));
    }

    loadState() {
        const key = `upload_state_${this.file.name}_${this.file.size}`;
        const item = localStorage.getItem(key);
        return item ? JSON.parse(item) : null;
    }

    clearState() {
        const key = `upload_state_${this.file.name}_${this.file.size}`;
        localStorage.removeItem(key);
    }
}
