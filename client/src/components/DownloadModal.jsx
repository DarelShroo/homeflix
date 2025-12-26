import { useState } from 'react';
import { toast } from 'react-hot-toast';
import { CONFIG, TEXTOS_UI, MENSAJES } from '../constants';
import { useDownload } from '../context/DownloadContext';
import { ModalFocusTrap } from './ModalFocusTrap';
import { FocusableButton, FocusableInput } from './Focusable';
import FolderPickerModal from './FolderPickerModal';

export default function DownloadModal({ onClose, token }) {
    const [mode, setMode] = useState('url'); // 'url' or 'torrent'
    const [url, setUrl] = useState('');
    const [loading, setLoading] = useState(false);
    const [destination, setDestination] = useState('');
    const [showFolderPicker, setShowFolderPicker] = useState(false);
    const { refreshDownloads } = useDownload();

    const [selectedFile, setSelectedFile] = useState(null);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);

        try {
            const formData = new FormData();

            if (mode === 'url') {
                if (!url) {
                    toast.error('Please enter a URL');
                    setLoading(false);
                    return;
                }
                formData.append('input', url);
                formData.append('type', 'url');
            } else {
                // Torrent mode
                if (selectedFile) {
                    formData.append('torrentFile', selectedFile);
                    formData.append('type', 'torrent');
                } else if (url) {
                    formData.append('input', url);
                    formData.append('type', 'torrent');
                } else {
                    toast.error(TEXTOS_UI.MODAL_DESCARGA.ERROR_TORRENT);
                    setLoading(false);
                    return;
                }
            }

            if (destination) {
                formData.append('destination', destination);
            }

            // Note: When sending FormData, do NOT set Content-Type header manually
            const res = await fetch(`${CONFIG.API_BASE}/downloads`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                },
                body: formData
            });

            if (res.ok) {
                toast.success(TEXTOS_UI.MODAL_DESCARGA.SUCCESS);
                refreshDownloads();
                onClose();
            } else {
                const err = await res.json();
                toast.error(err.message || TEXTOS_UI.MODAL_DESCARGA.ERROR_START);
            }
        } catch (e) {
            console.error(e);
            toast.error(TEXTOS_UI.MODAL_DESCARGA.ERROR_START);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
            <ModalFocusTrap className="glass-panel p-4 sm:p-6 w-full max-w-md rounded-xl relative overflow-y-auto max-h-[90vh]" onClose={onClose}>
                <div className="flex justify-between items-start mb-6">
                    <h2 className="text-xl sm:text-2xl font-bold pr-4 break-words">{TEXTOS_UI.MODAL_DESCARGA.TITULO}</h2>
                    <FocusableButton
                        onClick={onClose}
                        className="text-gray-400 hover:text-white w-8 h-8 flex-shrink-0 flex items-center justify-center rounded-full hover:bg-white/10 transition-colors -mr-2 -mt-2"
                        aria-label={TEXTOS_UI.CERRAR}
                    >
                        ✕
                    </FocusableButton>
                </div>

                <div className="flex gap-4 mb-6">
                    <FocusableButton
                        className={`flex-1 py-2 rounded-lg transition-colors ${mode === 'url' ? 'bg-accent text-black font-bold' : 'bg-white/10 hover:bg-white/20'}`}
                        onClick={() => { setMode('url'); setSelectedFile(null); setUrl(''); }}
                    >
                        {TEXTOS_UI.MODAL_DESCARGA.DIRECT_URL}
                    </FocusableButton>
                    <FocusableButton
                        className={`flex-1 py-2 rounded-lg transition-colors ${mode === 'torrent' ? 'bg-accent text-black font-bold' : 'bg-white/10 hover:bg-white/20'}`}
                        onClick={() => { setMode('torrent'); setSelectedFile(null); setUrl(''); }}
                    >
                        {TEXTOS_UI.MODAL_DESCARGA.TORRENT}
                    </FocusableButton>
                </div>

                <form onSubmit={handleSubmit}>
                    <div className="mb-6">
                        <label className="block text-sm text-gray-400 mb-2">
                            {mode === 'url' ? TEXTOS_UI.MODAL_DESCARGA.LABEL_URL : TEXTOS_UI.MODAL_DESCARGA.LABEL_TORRENT}
                        </label>

                        {mode === 'torrent' && (
                            <div className="mb-4">
                                <div className="relative border-2 border-dashed border-white/20 rounded-lg p-6 text-center hover:border-accent transition-colors hover:bg-white/5 cursor-pointer">
                                    <input
                                        type="file"
                                        accept=".torrent"
                                        onChange={(e) => {
                                            if (e.target.files?.[0]) {
                                                setSelectedFile(e.target.files[0]);
                                                setUrl(''); // Clear URL if file selected
                                            }
                                        }}
                                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                    />
                                    <div className="pointer-events-none">
                                        {selectedFile ? (
                                            <div className="text-accent font-medium truncate px-4">
                                                📄 {selectedFile.name}
                                            </div>
                                        ) : (
                                            <div className="text-gray-400">
                                                <span className="block text-2xl mb-2">📂</span>
                                                {TEXTOS_UI.MODAL_DESCARGA.DROP_TORRENT}
                                            </div>
                                        )}
                                    </div>
                                </div>
                                <div className="text-center text-sm text-gray-500 my-2">- OR -</div>
                            </div>
                        )}

                        {!selectedFile && (
                            <FocusableInput
                                type="text"
                                value={url}
                                onChange={(e) => setUrl(e.target.value)}
                                placeholder={mode === 'url' ? "https://example.com/video.mp4" : TEXTOS_UI.MODAL_DESCARGA.PASTE_MAGNET}
                                className="w-full px-4 py-3 rounded-lg bg-black/30 border border-white/10 focus:border-accent outline-none text-white text-base"
                            />
                        )}
                    </div>

                    <div className="mb-6">
                        <label className="block text-sm text-gray-400 mb-2">
                            {TEXTOS_UI.MODAL_DESCARGA.LOCATION}
                        </label>
                        <div className="flex flex-col sm:flex-row gap-2">
                            <FocusableInput
                                type="text"
                                value={destination || TEXTOS_UI.MODAL_DESCARGA.DEFAULT_LOCATION}
                                readOnly
                                className="w-full sm:flex-1 px-4 py-3 rounded-lg bg-black/30 border border-white/10 text-white/70 text-base truncate"
                            />
                            <FocusableButton
                                type="button"
                                onClick={() => setShowFolderPicker(true)}
                                className="w-full sm:w-auto px-4 py-3 bg-white/10 hover:bg-white/20 rounded-lg text-white font-medium transition-colors"
                            >
                                {TEXTOS_UI.MODAL_DESCARGA.CHANGE}
                            </FocusableButton>
                        </div>
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row justify-end gap-3">
                        <FocusableButton type="button" onClick={onClose} className="w-full sm:w-auto btn bg-gray-700 hover:bg-gray-600 text-white py-3 sm:py-2 rounded-lg">
                            {TEXTOS_UI.CANCELAR}
                        </FocusableButton>
                        <FocusableButton type="submit" disabled={loading} className="w-full sm:w-auto btn bg-accent hover:bg-accent-dark text-black font-bold py-3 sm:py-2 rounded-lg">
                            {loading ? TEXTOS_UI.MODAL_DESCARGA.STARTING : TEXTOS_UI.MODAL_DESCARGA.DOWNLOAD}
                        </FocusableButton>
                    </div>
                </form>

                {showFolderPicker && (
                    <FolderPickerModal
                        token={token}
                        onClose={() => setShowFolderPicker(false)}
                        onSelect={(path) => {
                            setDestination(path);
                            setShowFolderPicker(false);
                        }}
                    />
                )}
            </ModalFocusTrap>
        </div>
    );
}
