// import { useState, useEffect } from 'react';
import { CONFIG, TEXTOS_UI } from '../constants';
import { ModalFocusTrap } from './ModalFocusTrap';
import { FocusableButton } from './Focusable';

import { useDownload } from '../context/DownloadContext';

export default function PendingDownloads({ token, onClose }) {
    const { downloads } = useDownload();

    return (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <ModalFocusTrap className="glass-panel p-6 w-full max-w-2xl rounded-xl relative max-h-[80vh] flex flex-col" onClose={onClose}>
                <FocusableButton
                    onClick={onClose}
                    className="absolute top-4 right-4 w-8 h-8 flex items-center justify-center rounded-full bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
                >
                    ✕
                </FocusableButton>
                <h2 className="text-2xl font-bold mb-6 flex items-center gap-2">
                    <span>⬇️</span> {TEXTOS_UI.PENDING_DOWNLOADS.TITULO}
                </h2>

                <div className="space-y-4 overflow-y-auto flex-1 pr-2 custom-scrollbar">
                    {downloads.length === 0 && (
                        <div className="text-center text-gray-400 py-10">
                            {TEXTOS_UI.PENDING_DOWNLOADS.NO_ACTIVE}
                        </div>
                    )}
                    {downloads.map((download) => (
                        <div key={download.id} className="bg-white/5 rounded-lg p-4 border border-white/10">
                            <div className="flex justify-between items-start mb-2 gap-4">
                                <div className="font-medium text-white truncate flex-1">
                                    {download.name || TEXTOS_UI.PENDING_DOWNLOADS.INITIALIZING}
                                </div>
                                <div className={`text-xs px-2 py-1 rounded capitalize ${download.status === 'completed' ? 'bg-green-500/20 text-green-400' :
                                    download.status === 'failed' ? 'bg-red-500/20 text-red-400' :
                                        download.status === 'paused' ? 'bg-yellow-500/20 text-yellow-400' :
                                            'bg-blue-500/20 text-blue-400'
                                    }`}>
                                    {download.status}
                                </div>
                            </div>

                            <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden mb-2">
                                <div
                                    className={`h-full transition-all duration-300 ${download.status === 'failed' ? 'bg-red-500' :
                                        download.status === 'completed' ? 'bg-green-500' :
                                            download.status === 'paused' ? 'bg-yellow-500' : 'bg-accent'
                                        }`}
                                    style={{ width: `${download.progress || 0}%` }}
                                />
                            </div>

                            <div className="flex justify-between text-xs text-gray-400 mb-2">
                                <div>
                                    {download.size ? `${(download.size / 1024 / 1024).toFixed(1)} MB` : ''}
                                    {download.type === 'torrent' && download.peers ? ` • ${download.peers} ${TEXTOS_UI.PENDING_DOWNLOADS.PEERS}` : ''}
                                </div>
                                <div>
                                    {download.speed ? `${(download.speed / 1024 / 1024).toFixed(1)} MB/s` : ''}
                                    {download.progress}%
                                </div>
                            </div>

                            {/* Controls */}
                            <div className="flex justify-end gap-2">
                                {(download.status === 'downloading' || download.status === 'pending' || download.status === 'checking') && (
                                    <FocusableButton
                                        className="px-2 py-1 bg-yellow-500/20 text-yellow-400 rounded text-xs hover:bg-yellow-500/30 border border-yellow-500/30"
                                        onClick={async () => {
                                            await fetch(`${CONFIG.API_BASE}/downloads/${download.id}/pause`, {
                                                method: 'POST', headers: { 'Authorization': `Bearer ${token}` }
                                            });
                                        }}
                                    >
                                        ⏸️ {TEXTOS_UI.PENDING_DOWNLOADS.PAUSE}
                                    </FocusableButton>
                                )}

                                {(download.status === 'paused' || download.status === 'failed') && (
                                    <FocusableButton
                                        className="px-2 py-1 bg-blue-500/20 text-blue-400 rounded text-xs hover:bg-blue-500/30 border border-blue-500/30"
                                        onClick={async () => {
                                            await fetch(`${CONFIG.API_BASE}/downloads/${download.id}/resume`, {
                                                method: 'POST', headers: { 'Authorization': `Bearer ${token}` }
                                            });
                                        }}
                                    >
                                        ▶️ {TEXTOS_UI.PENDING_DOWNLOADS.RESUME}
                                    </FocusableButton>
                                )}

                                <FocusableButton
                                    className="px-2 py-1 bg-red-500/20 text-red-400 rounded text-xs hover:bg-red-500/30 border border-red-500/30"
                                    onClick={async () => {
                                        if (!confirm(TEXTOS_UI.PENDING_DOWNLOADS.CONFIRM_CANCEL)) return;
                                        await fetch(`${CONFIG.API_BASE}/downloads/${download.id}`, {
                                            method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` }
                                        });
                                    }}
                                >
                                    🗑️ {TEXTOS_UI.PENDING_DOWNLOADS.CANCEL}
                                </FocusableButton>
                            </div>

                            {download.error && (
                                <div className="mt-2 text-xs text-red-400 bg-red-900/20 p-2 rounded">
                                    Error: {download.error}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </ModalFocusTrap>
        </div>
    );
}
