import { createContext, useContext, useState, useCallback, useRef } from 'react';
import toast from 'react-hot-toast';
import { MENSAJES, ESTADOS_SUBIDA, CONFIG } from '../constants';
import { ChunkedUploader } from '../utils/Uploader';

const UploadContext = createContext();

export function useUpload() {
    return useContext(UploadContext);
}

export function UploadProvider({ children, token }) {
    const [uploads, setUploads] = useState({});
    const uploaders = useRef({});

    // Restore uploads from localStorage on mount
    useState(() => {
        const activeKeys = Object.keys(localStorage).filter(k => k.startsWith('upload_state_'));
        const restored = {};
        activeKeys.forEach(key => {
            try {
                const state = JSON.parse(localStorage.getItem(key));
                // We create a dummy entry for UI, user must manually resume for now 
                // or we could auto-resume if we had the File object, but we don't persist File objects across reloads.
                // So we show them as "paused" or "pending resume" if we can't get the file handle.
                // Actually, without the File object, we cannot resume automatically.
                // WE NEED IndexedDB or similar to store file handles, but that's complex.
                // simplified approach: The user has to re-select the file to resume if the tab was closed.
                // BUT, if we just want "resumable in session", we keep state.
                // For "across restart" resume: The standard pattern is the user re-adds the file, and we check if we have a partial upload for it.
                // SO: We won't list "ghost" uploads that we can't auto-resume.
                // INSTEAD: We will check when a user adds a file if it matches a saved state.
            } catch (e) {
                console.error(e);
            }
        });
        // setUploads(restored);
    }, []);

    const updateUploadState = useCallback((state) => {
        setUploads(prev => {
            const next = { ...prev };
            // If this state has a real uploadId, remove any temp/duplicate entry for the same file
            if (state.id.startsWith('upload_')) {
                Object.keys(next).forEach(key => {
                    if (next[key].filename === state.filename && key !== state.id) {
                        delete next[key];
                    }
                });

                // CRITICAL FIX: Also update the ref if the ID changed (e.g. after auto-restart)
                if (!uploaders.current[state.id]) {
                    // Find the instance that owns this new ID
                    const existingKey = Object.keys(uploaders.current).find(k =>
                        uploaders.current[k].uploadId === state.id ||
                        uploaders.current[k].file.name === state.filename // Fallback match by filename
                    );

                    if (existingKey) {
                        console.log(`[UploadContext] Re-keying uploader: ${existingKey} -> ${state.id}`);
                        uploaders.current[state.id] = uploaders.current[existingKey];
                        // Optional: delete old key to keep map clean, or keep both to be safe
                        if (existingKey !== state.id) delete uploaders.current[existingKey];
                    }
                }
            }
            next[state.id] = state;
            return next;
        });
    }, []);

    const startUpload = useCallback(async (file, currentPath) => {
        // Check for existing unfinished upload for this file
        // unique key logic from Uploader.js
        const key = `upload_state_${file.name}_${file.size}`;
        const savedState = localStorage.getItem(key);
        let resumeId = null;
        if (savedState) {
            try {
                const parsed = JSON.parse(savedState);
                resumeId = parsed.uploadId;
                toast(MENSAJES.SUBIDAS.RESUMIENDO || `Resuming ${file.name}...`);
            } catch (e) { }
        }

        console.log('[UploadContext] startUpload - Token:', token ? `${token.substring(0, 20)}...` : 'MISSING');

        // Check for existing active uploader for this file
        const existingId = Object.keys(uploaders.current).find(id =>
            uploaders.current[id].file && uploaders.current[id].file.name === file.name
        );

        if (existingId) {
            console.log('[UploadContext] Stopping existing uploader for', file.name);
            const existingUploader = uploaders.current[existingId];
            existingUploader.pause(); // Stop it from reporting more progress
            delete uploaders.current[existingId];
        }

        // Clear any existing state for this file to prevent duplicates
        setUploads(prev => {
            const next = { ...prev };
            // Remove by ID if we found one
            if (existingId && next[existingId]) {
                delete next[existingId];
            }
            // Also scan by filename for any orphaned states
            Object.keys(next).forEach(key => {
                if (next[key].filename === file.name) {
                    delete next[key];
                }
            });
            return next;
        });

        const uploader = new ChunkedUploader(file, currentPath, updateUploadState, token);
        await uploader.start();

        // Store ref using the ID that will be reported (tempId if uploadId is null yet)
        const activeId = uploader.uploadId || uploader.tempId;
        console.log('[UploadContext] Registering uploader:', activeId);
        uploaders.current[activeId] = uploader;

        // If it changes later (it shouldn't if we started successfully), we might lose track.
        // But since we await start(), uploadId should be set if success.
        // If failed, it might still remain tempId.
    }, [updateUploadState]);

    const pauseUpload = useCallback((id) => {
        const uploader = Object.values(uploaders.current).find(u => u.uploadId === id || u.tempId === id);
        if (uploader) {
            uploader.pause();
        }
    }, []);

    const resumeUpload = useCallback((id) => {
        console.log('[UploadContext] Resuming upload:', id);
        console.log('[UploadContext] Active uploaders:', Object.keys(uploaders.current));

        // Find by ID match (either current uploadId or original tempId)
        const uploader = Object.values(uploaders.current).find(u => {
            const match = u.uploadId === id || u.tempId === id;
            if (match) console.log(`[UploadContext] Found matching instance. Current ID: ${u.uploadId}, Temp ID: ${u.tempId}`);
            return match;
        });

        if (uploader) {
            // Update token in case it changed (e.g. re-login)
            if (token) uploader.updateToken(token);
            uploader.resume();
        } else {
            console.warn('Uploader instance not found for ID:', id);
            // Diagnostic dump
            Object.values(uploaders.current).forEach(u => {
                console.log(`- Instance: ${u.file.name}, ID: ${u.uploadId}, Temp: ${u.tempId}`);
            });
            toast.error('No se puede reanudar: Instancia perdida. Por favor recarga la página.');
        }
    }, []);

    const cancelUpload = useCallback((id) => {
        console.group('[UploadContext] cancelUpload called for:', id);
        console.trace('Who called me?');
        console.groupEnd();
        const uploader = Object.values(uploaders.current).find(u => u.uploadId === id || u.tempId === id);

        // Use the ID we found the uploader with, or the passed ID
        const targetId = uploader ? (uploader.uploadId || uploader.tempId) : id;

        if (uploader) {
            // Stop the actual upload process SILENTLY so it doesn't emit "Paused" state
            // which would race with our delete below
            if (typeof uploader.cancel === 'function') {
                uploader.cancel();
            } else if (typeof uploader.pause === 'function') {
                uploader.pause();
            }

            // Clean up local storage state
            if (typeof uploader.clearState === 'function') uploader.clearState();

            // Remove ref
            const key = Object.keys(uploaders.current).find(k => uploaders.current[k] === uploader);
            if (key) delete uploaders.current[key];
        } else {
            // If we don't have an active uploader, try to clean up storage anyway if possible
            // We can't clear specific storage without filename/size, but we can rely on ID mismatch cleanup later
        }

        // Send DELETE to server if it looks like a server ID
        // This prevents the "ghost" upload from reappearing in the server list
        if (typeof targetId === 'string' && targetId.startsWith('upload_')) {
            // we use fetch directly or axios. using token from context if available
            // Note: token is available in scope? Yes, from props.
            if (token) {
                fetch(`${CONFIG.API_BASE}/files/upload/${targetId}`, {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${token}` }
                }).catch(err => console.error('[UploadContext] Failed to delete on server:', err));
            }
        }

        setUploads(prev => {
            const newUploads = { ...prev };
            delete newUploads[id];
            // Also delete by targetId if different, just in case
            if (targetId && targetId !== id) delete newUploads[targetId];
            return newUploads;
        });
    }, [token]);

    const value = {
        uploads,
        startUpload,
        pauseUpload,
        resumeUpload,
        cancelUpload
    };

    return (
        <UploadContext.Provider value={value}>
            {children}
        </UploadContext.Provider>
    );
}
