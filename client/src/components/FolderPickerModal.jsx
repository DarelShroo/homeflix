import { useState, useEffect } from 'react';
import { toast } from 'react-hot-toast';
import { TEXTOS_UI, MENSAJES, CONFIG } from '../constants';
import { FocusableButton, FocusableInput } from './Focusable';
import { ModalFocusTrap } from './ModalFocusTrap';

export default function FolderPickerModal({ token, initialPath, onClose, onSelect, title = TEXTOS_UI.FOLDER_PICKER.TITULO }) {
    const [currentPath, setCurrentPath] = useState('');
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);

    // Initial load
    useEffect(() => {
        // If initialPath is provided, start there. Otherwise root.
        // But usually we want to start at root to navigate? 
        // Or maybe same level. Let's start at root for better navigation.
        fetchItems('');
    }, []);

    const fetchItems = async (path) => {
        setLoading(true);
        try {
            const res = await fetch(`${CONFIG.API_BASE}/files?path=${encodeURIComponent(path)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                // Filter only directories
                const folders = data.filter(item => item.isDirectory);
                setItems(folders);
                setCurrentPath(path);
            } else {
                toast.error(MENSAJES.CARGA.ERROR);
            }
        } catch (err) {
            console.error(err);
            toast.error(MENSAJES.CARGA.ERROR);
        } finally {
            setLoading(false);
        }
    };

    const navigateUp = () => {
        const parts = currentPath.split('/').filter(p => p);
        if (parts.length === 0) return; // Already at root
        parts.pop();
        const parentPath = parts.join('/');
        fetchItems(parentPath);
    };

    const handleEnterFolder = (folderName) => {
        const newPath = currentPath ? `${currentPath}/${folderName}` : folderName;
        fetchItems(newPath);
    };

    const [searchQuery, setSearchQuery] = useState('');

    const filteredItems = items.filter(item =>
        item.name.toLowerCase().includes(searchQuery.toLowerCase())
    );

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2000
        }}>
            <ModalFocusTrap className="glass-panel" style={{
                padding: '2rem',
                width: '500px',
                maxHeight: '80vh',
                display: 'flex',
                flexDirection: 'column'
            }} onClose={onClose}>
                <h3 style={{ marginBottom: '1rem' }}>{title}</h3>

                <div style={{ marginBottom: '1rem', display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(0,0,0,0.3)', padding: '0.5rem', borderRadius: '8px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(0,0,0,0.3)', padding: '0.5rem', borderRadius: '8px' }}>
                            <FocusableButton
                                className="btn"
                                disabled={!currentPath}
                                onClick={navigateUp}
                                style={{ padding: '4px 8px', fontSize: '0.9rem' }}
                            >
                                &uarr;
                            </FocusableButton>
                            <div style={{ fontFamily: 'monospace', color: '#ccc', fontSize: '0.9rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                /{currentPath}
                            </div>
                        </div>
                    </div>
                    <FocusableInput
                        type="text"
                        placeholder={TEXTOS_UI.FOLDER_PICKER.FILTER}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{
                            width: '100%',
                            padding: '0.6rem',
                            borderRadius: '8px',
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'rgba(0,0,0,0.3)',
                            color: 'white',
                            outline: 'none'
                        }}
                    />
                </div>

                <div style={{
                    flex: 1,
                    overflowY: 'auto',
                    marginBottom: '1rem',
                    minHeight: '200px',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '8px',
                    padding: '0.5rem'
                }}>
                    {loading ? (
                        <div style={{ padding: '1rem', textAlign: 'center', color: '#888' }}>{TEXTOS_UI.CARGANDO}</div>
                    ) : (
                        items.length === 0 ? (
                            <div style={{ padding: '1rem', textAlign: 'center', color: '#666' }}>{TEXTOS_UI.SIN_ARCHIVOS}</div>
                        ) : (
                            filteredItems.map((folder, idx) => (
                                <FocusableButton
                                    key={idx}
                                    style={{
                                        padding: '0.8rem',
                                        cursor: 'pointer',
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: '0.5rem',
                                        borderBottom: '1px solid rgba(255,255,255,0.05)',
                                        transition: 'background 0.2s',
                                        width: '100%',
                                        textAlign: 'left',
                                        background: 'transparent'
                                    }}
                                    className="folder-item"
                                    onClick={() => {
                                        setSearchQuery('');
                                        handleEnterFolder(folder.name);
                                    }}
                                >
                                    <span>📁</span>
                                    <span>{folder.name}</span>
                                </FocusableButton>
                            ))
                        )
                    )}
                </div>

                <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
                    <FocusableButton className="btn" onClick={onClose} style={{ background: 'rgba(255,255,255,0.1)' }}>
                        {TEXTOS_UI.CANCELAR}
                    </FocusableButton>
                    <FocusableButton
                        className="btn"
                        style={{ background: '#ffa500', color: 'black' }}
                        onClick={() => onSelect(currentPath)}
                    >
                        {TEXTOS_UI.MOVER_AQUI}
                    </FocusableButton>
                </div>
            </ModalFocusTrap>
            <style>{`
                .folder-item:hover {
                    background: rgba(255,255,255,0.1);
                }
            `}</style>
        </div>
    );
}
