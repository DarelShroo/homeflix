import { useState, useEffect, useRef } from 'react';
import toast from 'react-hot-toast';
import VideoPlayer from '../components/VideoPlayer';
import TizenVideoPlayer from '../components/TizenVideoPlayer';
import UploadModal from '../components/UploadModal';
import PendingUploads from '../components/PendingUploads';
import { useUpload } from '../context/UploadContext';
import { TEXTOS_UI, MENSAJES, ESTADOS_SUBIDA, CONFIG } from '../constants';
import FolderPickerModal from '../components/FolderPickerModal';
import { useFocusable, FocusContext } from '@noriginmedia/norigin-spatial-navigation';
import { FocusableButton, FocusableInput, FocusableCheckbox } from '../components/Focusable';
import DownloadModal from '../components/DownloadModal';
import PendingDownloads from '../components/PendingDownloads';
import { ModalFocusTrap } from '../components/ModalFocusTrap';
import { useDownload } from '../context/DownloadContext';

// Internal component for focusable items
// Internal component for focusable items
const FocusableItem = ({ item, isSelected, isSelectionMode, isSearching, onSelect, onToggle, onNavigate, onConvert, uploads, className }) => {
    const { ref, focused, focusSelf } = useFocusable({
        focusKey: `item-${item.path || item.name}`,
        onEnterPress: () => {
            // Unified action: Let parent decide based on mode
            if (item.isDirectory) onNavigate();
            else if (onSelect) onSelect();
            return false;
        }
    });

    useEffect(() => {
        if (focused && ref.current) {
            ref.current.focus();
        }
    }, [focused]);

    return (
        <div
            ref={ref}
            tabIndex={0}
            onFocus={focusSelf}
            className={`${className} relative flex flex-col items-center justify-center p-4 transition-transform duration-200 cursor-pointer min-h-[180px] border rounded-2xl ${isSelected
                ? 'border-red-500'
                : (item.isDirectory ? 'border-accent' : 'border-white/10')
                } ${focused ? 'scale-105 z-10 ring-2 ring-accent shadow-lg shadow-accent/20' : 'scale-100 z-0'}`}
            style={{
                paddingBottom: isSearching ? '3.5rem' : '1.5rem',
            }}
            onClick={() => {
                if (item.isDirectory) onNavigate();
                else if (onSelect) onSelect();
            }}
        >
            {/* Visual Checkbox - Visible if Selected OR in Selection Mode */}
            <div
                className={`absolute top-3 left-3 w-8 h-8 rounded-full border-2 flex items-center justify-center transition-colors ${isSelected
                    ? 'bg-accent border-accent z-20'
                    : (isSelectionMode ? 'border-white/30 bg-black/30 z-20' : 'opacity-0')}`}
            >
                {isSelected && <span className="text-black font-bold">✓</span>}
            </div>

            <div className="text-5xl mb-4">
                {item.isDirectory ? '📁' : item.name.endsWith('.torrent') ? '⚡' : '🎬'}
            </div>
            <div className="text-sm font-medium text-center line-clamp-2 overflow-hidden text-ellipsis break-all leading-tight">
                {item.name}
            </div>

            {!item.isDirectory && item.name.match(/\.(mkv|avi|mov|wmv|flv)$/i) && (
                <button
                    onClick={(e) => { e.stopPropagation(); onConvert(item, e); }}
                    className="absolute top-3 right-3 px-2 py-1 text-xs border border-accent text-accent bg-accent/20 rounded backdrop-blur-sm z-10 hover:bg-accent/30"
                >
                    {TEXTOS_UI.CONVERTIR}
                </button>
            )}

            {Object.values(uploads || {}).find(u =>
                u.type === 'convert' &&
                u.filename === item.name &&
                (u.status === ESTADOS_SUBIDA.PROCESANDO || u.status === ESTADOS_SUBIDA.EN_COLA)
            ) && (
                    <div className="absolute inset-0 bg-black/70 flex flex-col items-center justify-center z-20 rounded-2xl backdrop-blur-sm pointer-events-none">
                        <div className="text-3xl mb-2">🎬</div>
                        <div className="text-accent font-bold mb-2">
                            {TEXTOS_UI.CONVIRTIENDO || 'Convirtiendo...'}
                        </div>
                        <div className="w-[80%] h-1.5 bg-white/20 rounded-full overflow-hidden">
                            <div
                                className="h-full bg-accent transition-all duration-300"
                                style={{
                                    width: `${Object.values(uploads || {}).find(u => u.type === 'convert' && u.filename === item.name)?.progress || 0}%`,
                                }}
                            />
                        </div>
                        <div className="text-xs text-gray-300 mt-1">
                            {Object.values(uploads || {}).find(u => u.type === 'convert' && u.filename === item.name)?.progress || 0}%
                        </div>
                    </div>
                )}

            {isSearching && (
                <button
                    onClick={(e) => { e.stopPropagation(); onNavigate(item.path); }}
                    className="absolute bottom-3 right-3 px-2 py-1 text-xs border border-white/30 text-white bg-white/10 rounded backdrop-blur-sm z-30 hover:bg-white/20"
                    title={TEXTOS_UI.IR_A_CARPETA}
                >
                    📁 {TEXTOS_UI.IR_A_CARPETA}
                </button>
            )}
        </div>
    );
};

export default function Dashboard({ token, logout }) {
    const [items, setItems] = useState([]);
    const [currentPath, setCurrentPath] = useState(new URLSearchParams(window.location.search).get('path') || '');
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [showUpload, setShowUpload] = useState(false);
    const [showPendingUploads, setShowPendingUploads] = useState(false);
    const [loading, setLoading] = useState(true);
    const [serverMediaRoot, setServerMediaRoot] = useState('');

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState([]);

    // Selection State
    const [selectedItems, setSelectedItems] = useState(new Set());
    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showConvertModal, setShowConvertModal] = useState(false);
    const [showMoveModal, setShowMoveModal] = useState(false);
    const [showDownloadModal, setShowDownloadModal] = useState(false);
    const [showDownloadsList, setShowDownloadsList] = useState(false);
    const [showTorrentModal, setShowTorrentModal] = useState(false);
    const [selectedTorrent, setSelectedTorrent] = useState(null);

    // File Version for Auto-Refresh
    const [fileVersion, setFileVersion] = useState(0);

    // Mobile Menu State
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

    // Initial focus hook for the page
    const { ref: focusRef, focusKey, focusSelf, setFocus } = useFocusable();

    const prevPathRef = useRef(currentPath);

    useEffect(() => {
        focusSelf();
    }, [focusSelf]);

    // Smart Focus Reset on Folder Change
    useEffect(() => {
        if (!loading && items.length > 0) {
            // Check if path has changed
            if (currentPath !== prevPathRef.current) {
                // Path changed: Force focus to first item
                const firstItemKey = `item-${items[0].path || items[0].name}`;
                // Small timeout to ensure DOM is ready
                setTimeout(() => {
                    setFocus(firstItemKey);
                }, 50);
                prevPathRef.current = currentPath;
            }
        } else if (!loading && currentPath !== prevPathRef.current) {
            // Path changed but no items (empty folder or search)
            prevPathRef.current = currentPath;
        }
    }, [items, currentPath, loading, setFocus]);


    // History State management
    useEffect(() => {
        const onPopState = () => {
            const params = new URLSearchParams(window.location.search);
            const path = params.get('path') || '';
            setCurrentPath(path); // Just update state, don't push again
        };

        window.addEventListener('popstate', onPopState);
        return () => window.removeEventListener('popstate', onPopState);
    }, []);

    // Handle Back Key (Tizen / Keyboard)
    useEffect(() => {
        const handleKeyDown = (e) => {
            // 10009 = Tizen Back, 8 = Backspace
            if (e.keyCode === 10009 || e.keyCode === 8) {
                // If we are in a modal, let the modal handle it (usually Escape/Back closes modal).
                // But here we are at Dashboard level. We should check if we are searching or in root.

                // If searching, clear search first
                if (isSearching) {
                    setSearchQuery('');
                    setIsSearching(false);
                    e.preventDefault();
                    return;
                }

                // If not searching, and we have a path, go up
                if (currentPath) {
                    navigateUp();
                    e.preventDefault(); // Prevent browser back if needed
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [currentPath, isSearching]); // Re-bind when path/search changes to have latest state

    useEffect(() => {
        // Sync items when path changes
        fetchItems(currentPath);
        setSelectedItems(new Set());
    }, [currentPath]);

    const navigateTo = (path) => {
        setCurrentPath(path);
        const url = new URL(window.location);
        if (path) url.searchParams.set('path', path);
        else url.searchParams.delete('path');
        window.history.pushState({}, '', url);
    };

    // Auto-refresh when uploads complete
    const { uploads } = useUpload();
    const { activeCount, refreshDownloads } = useDownload();
    const [prevCompletedCount, setPrevCompletedCount] = useState(0);

    useEffect(() => {
        if (!uploads) return;
        const completedCount = Object.values(uploads).filter(u => u.status === ESTADOS_SUBIDA.COMPLETADO).length;

        if (completedCount > prevCompletedCount) {
            // New upload completed
            fetchItems(currentPath);
            setPrevCompletedCount(completedCount);
        } else if (completedCount < prevCompletedCount) {
            // Reset (e.g. list cleared)
            setPrevCompletedCount(completedCount);
        }
    }, [uploads, currentPath, prevCompletedCount]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchQuery) {
                handleSearch(searchQuery);
            } else {
                setIsSearching(false);
            }
        }, 500);

        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchSystemInfo = async () => {
        try {
            const res = await fetch(`${CONFIG.API_BASE}/system/config`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                // data.mediaPaths is an array of { name, path }
                const pathsString = data.mediaPaths?.map(p => p.path).join(', ') || '';
                setServerMediaRoot(pathsString);
            }
        } catch (e) { console.error(e); }
    };

    const fetchItems = async (path) => {
        setLoading(true);
        try {
            const res = await fetch(`${CONFIG.API_BASE}/files?path=${encodeURIComponent(path)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setItems(data.files || data); // Handle both new {files, version} and old format
                if (data.version !== undefined) setFileVersion(data.version);
            } else if (res.status === 401 || res.status === 403) {
                logout();
            }
        } catch (err) {
            toast.error(MENSAJES.CARGA.ERROR);
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    // Poll for file version changes every 5 seconds
    useEffect(() => {
        const interval = setInterval(async () => {
            try {
                const res = await fetch(`${CONFIG.API_BASE}/files/version`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.version !== fileVersion && fileVersion !== 0) {
                        // Version changed, refresh the file list
                        console.log('[AutoRefresh] Files changed, refreshing...');
                        fetchItems(currentPath);
                    }
                }
            } catch (err) {
                // Silently fail, don't spam the user
            }
        }, 5000);

        return () => clearInterval(interval);
    }, [token, fileVersion, currentPath]);

    const handleSearch = async (query) => {
        if (!query.trim()) {
            setIsSearching(false);
            setSearchResults([]);
            return;
        }

        setLoading(true);
        setIsSearching(true);
        try {
            const res = await fetch(`${CONFIG.API_BASE}/files/search?query=${encodeURIComponent(query)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                // Data format from /api/files/search is already correct: { name, isDirectory, path }
                setSearchResults(data);
            }
        } catch (err) {
            toast.error(MENSAJES.BUSQUEDA.ERROR);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateFolder = async () => {
        const name = prompt(TEXTOS_UI.PROMPT_NUEVA_CARPETA);
        if (!name) return;

        try {
            const res = await fetch(`${CONFIG.API_BASE}/files/folder`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ name, parentPath: currentPath })
            });
            if (res.ok) {
                toast.success(MENSAJES.CARPETAS.CREADA);
                fetchItems(currentPath);
            } else {
                toast.error(MENSAJES.CARPETAS.ERROR_CREAR);
            }
        } catch (e) {
            toast.error(MENSAJES.CARPETAS.ERROR_CREAR);
        }
    };

    const toggleSelection = (e, name) => {
        if (e && e.stopPropagation) e.stopPropagation();
        const newSet = new Set(selectedItems);
        if (newSet.has(name)) newSet.delete(name);
        else newSet.add(name);
        setSelectedItems(newSet);
    };

    const handleDelete = async () => {
        if (selectedItems.size === 0) return;

        try {
            const res = await fetch(`${CONFIG.API_BASE}/files/delete`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    files: Array.from(selectedItems).map(name => ({
                        path: currentPath,
                        name: name
                    }))
                })
            });

            if (res.ok) {
                setShowDeleteModal(false);
                setSelectedItems(new Set());
                fetchItems(currentPath);
                toast.success(MENSAJES.ARCHIVOS.ELIMINADOS(selectedItems.size));
            } else {
                toast.error(MENSAJES.ARCHIVOS.ERROR_ELIMINAR);
            }
        } catch (e) {
            toast.error(MENSAJES.ARCHIVOS.ERROR_ELIMINAR);
        }
    };

    const handleRename = async () => {
        if (selectedItems.size !== 1) return;
        const oldName = Array.from(selectedItems)[0];
        const newName = prompt(TEXTOS_UI.PROMPT_RENOMBRAR(oldName), oldName);
        if (newName && newName !== oldName) {
            try {
                const res = await fetch(`${CONFIG.API_BASE}/files/rename`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                    body: JSON.stringify({ path: currentPath, oldName, newName })
                });
                if (res.ok) {
                    toast.success(MENSAJES.ARCHIVOS.RENOMBRADO);
                    setSelectedItems(new Set());
                    fetchItems(currentPath);
                } else {
                    toast.error(MENSAJES.ARCHIVOS.ERROR_RENOMBRAR);
                }
            } catch (e) { toast.error(MENSAJES.ARCHIVOS.ERROR_RENOMBRAR); }
        }
    };

    const handleMove = async () => {
        if (selectedItems.size === 0) return;
        setShowMoveModal(true);
    };

    const confirmMove = async (destination) => {
        setShowMoveModal(false);
        try {
            const res = await fetch(`${CONFIG.API_BASE}/files/move`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    items: Array.from(selectedItems).map(name => ({ path: currentPath, name })),
                    destination
                })
            });
            if (res.ok) {
                const data = await res.json();
                toast.success(data.message);
                setSelectedItems(new Set());
                // Don't refetch immediately, task is in background. 
                // Context polling will update status.
            } else {
                toast.error(MENSAJES.ARCHIVOS.ERROR_MOVER);
            }
        } catch (e) { toast.error(MENSAJES.ARCHIVOS.ERROR_MOVER); }
    };

    const handleConvert = async (item, e) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (!confirm(TEXTOS_UI.CONFIRMACION_CONVERSION_INDIVIDUAL(item.name))) return;

        try {
            const res = await fetch(`${CONFIG.API_BASE}/files/convert`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    path: currentPath,
                    name: item.name
                })
            });

            if (res.ok) {
                toast.success(MENSAJES.CONVERSION.INICIADA);
            } else {
                toast.error(MENSAJES.CONVERSION.ERROR);
            }
        } catch (err) {
            toast.error(MENSAJES.CONVERSION.ERROR);
        }
    };

    const navigateUp = () => {
        const parts = currentPath.split('/').filter(p => p);
        if (parts.length === 0) return;
        parts.pop();
        navigateTo(parts.join('/'));
    };

    const goToFolder = (e, virtualPath) => {
        if (e && e.stopPropagation) e.stopPropagation();
        if (!virtualPath) return; // safety

        // If passed item.path, that IS the folder path? Wait.
        // In search results, item.path is the FULL path to the file/folder.
        // If we want to GO TO the folder containing the file, we pop.
        // If it is a directory, item.path IS the directory.

        const parts = virtualPath.split('/');
        parts.pop(); // Remove the filename/folder name
        const parentPath = parts.join('/');
        navigateTo(parentPath);
        setSearchQuery('');
        setIsSearching(false);
    };

    const handleSelectAll = () => {
        if (selectedItems.size === items.length && items.length > 0) {
            setSelectedItems(new Set());
        } else {
            const allNames = items.map(i => i.name);
            setSelectedItems(new Set(allNames));
        }
    };

    // Generic Item Click Handler (unified for mouse/remote)
    const confirmTorrentDownload = async () => {
        if (!selectedTorrent) return;

        try {
            const res = await fetch(`${CONFIG.API_BASE}/downloads`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    type: 'torrent',
                    input: selectedTorrent.path // Send the server-side file path
                })
            });

            if (res.ok) {
                toast.success(TEXTOS_UI.MODAL_DESCARGA.SUCCESS);
                refreshDownloads();
            } else {
                toast.error(TEXTOS_UI.MODAL_DESCARGA.ERROR_START);
            }
        } catch (error) {
            console.error(error);
            toast.error(TEXTOS_UI.MODAL_DESCARGA.ERROR_START);
        } finally {
            setShowTorrentModal(false);
            setSelectedTorrent(null);
        }
    };

    // Generic Item Click Handler (unified for mouse/remote)
    const handleItemClick = (item) => {
        if (isSelectionMode || selectedItems.size > 0) {
            toggleSelection(null, item.name);
            return;
        }

        if (item.isDirectory) {
            navigateTo(item.path);
            if (isSearching) {
                setSearchQuery('');
                setIsSearching(false);
            }
        } else if (item.name.endsWith('.torrent')) {
            setSelectedTorrent(item);
            setShowTorrentModal(true);
        } else {
            if (item.name.match(/\.(mp4|mkv|mov|webm|avi|wmv|flv)$/i)) {
                setSelectedVideo({ name: item.path });
            }
        }
    };


    return (
        <FocusContext.Provider value={focusKey}>
            <div
                ref={focusRef}
                className="dashboard-container max-w-[1400px] mx-auto min-h-screen rounded-2xl p-4 md:p-8 outline-none"
                onClick={(e) => {
                    // Only restore focus if clicking the background essentially (though bubbling means we catch everything,
                    // but children handle their own stopPropagation if needed. Actually, if we click a child that isn't focusable,
                    // we DO want to refocus the app context so keys work. So a blind focusSelf() is good here.)
                    focusSelf();
                }}
            >

                {/* Header Section */}
                <header className="flex justify-between items-center mb-6 flex-wrap gap-4 relative">
                    <div className="flex-shrink-0">
                        <h1 className="text-gradient text-2xl md:text-3xl font-bold">{TEXTOS_UI.APP_TITULO}</h1>
                        {serverMediaRoot && (
                            <div className="text-xs text-gray-400 mt-1 hidden md:block">
                                Server: <span className="font-mono bg-white/10 px-1 py-0.5 rounded">{serverMediaRoot}</span>
                            </div>
                        )}
                    </div>

                    {/* Desktop: Search Bar */}
                    <div className="flex-1 w-full md:w-auto md:max-w-md order-3 md:order-2 mt-2 md:mt-0">
                        <div className="relative">
                            <FocusableInput
                                type="text"
                                placeholder={TEXTOS_UI.BUSCAR_PLACEHOLDER}
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                                className="w-full px-4 py-3 rounded-full border border-white/10 bg-black/30 text-white outline-none focus:border-accent focus:ring-1 focus:ring-accent backdrop-blur-md transition-all"
                            />
                            <div className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                                🔍
                            </div>
                        </div>
                    </div>

                    {/* Mobile Hamburger Button */}
                    <FocusableButton
                        className="md:hidden p-2 text-white border border-white/20 rounded focus:outline-none focus:border-accent"
                        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                    >
                        <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={isMobileMenuOpen ? "M6 18L18 6M6 6l12 12" : "M4 6h16M4 12h16M4 18h16"} />
                        </svg>
                    </FocusableButton>

                    {/* Actions Toolbar - Desktop (Hidden on Mobile) */}
                    <div className="hidden md:flex gap-2 items-center flex-wrap order-2 md:order-3">
                        {/* Selection Mode Toggle */}
                        {!isSearching && items.length > 0 && (
                            <FocusableButton
                                className={`btn border border-white/20 ${isSelectionMode ? 'bg-accent text-black font-bold' : 'bg-white/10 text-white hover:bg-white/20'}`}
                                onClick={() => {
                                    setIsSelectionMode(!isSelectionMode);
                                    if (isSelectionMode) setSelectedItems(new Set()); // Optional: clear on exit? Or keep? Standard is keep usually, but let's keep it simple.
                                }}
                            >
                                {isSelectionMode ? '✅ Listo' : '☑️ Seleccionar'}
                            </FocusableButton>
                        )}
                        {!isSearching && items.length > 0 && (
                            <FocusableButton
                                className="btn bg-white/10 border border-white/20 hover:bg-white/20"
                                onClick={handleSelectAll}
                            >
                                {selectedItems.size === items.length ? 'Deseleccionar Todo' : 'Seleccionar Todo'}
                            </FocusableButton>
                        )}

                        {selectedItems.size > 0 && (
                            <>
                                <FocusableButton className="btn bg-red-500 hover:bg-red-600 border-none text-white" onClick={() => setShowDeleteModal(true)}>
                                    {TEXTOS_UI.ELIMINAR} ({selectedItems.size})
                                </FocusableButton>
                                <FocusableButton className="btn bg-orange-500 hover:bg-orange-600 border-none text-black font-bold" onClick={handleMove}>
                                    {TEXTOS_UI.MOVER}
                                </FocusableButton>
                                {selectedItems.size === 1 && (
                                    <FocusableButton className="btn bg-accent hover:bg-accent-dark border-none text-black font-bold" onClick={handleRename}>
                                        {TEXTOS_UI.RENOMBRAR}
                                    </FocusableButton>
                                )}
                                {items.some(i => selectedItems.has(i.name) && !i.isDirectory && i.name.match(/\.(mkv|avi|mov|wmv|flv)$/i)) && (
                                    <FocusableButton className="btn bg-purple-600 hover:bg-purple-700 border-none text-white" onClick={() => setShowConvertModal(true)}>
                                        {TEXTOS_UI.CONVERTIR_SELECCIONADOS}
                                    </FocusableButton>
                                )}
                            </>
                        )}
                        <FocusableButton className="btn bg-purple-600 hover:bg-purple-700 border-none text-white" onClick={() => setShowPendingUploads(true)}>
                            {TEXTOS_UI.SUBIDAS_PENDIENTES}
                        </FocusableButton>
                        <FocusableButton className="btn bg-blue-600 hover:bg-blue-700 border-none text-white relative" onClick={() => setShowDownloadsList(true)}>
                            ⬇️ Descargas
                            {activeCount > 0 && (
                                <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full animate-bounce">
                                    {activeCount}
                                </span>
                            )}
                        </FocusableButton>
                        <FocusableButton className="btn bg-blue-500 hover:bg-blue-600 border-none text-white" onClick={() => setShowDownloadModal(true)}>
                            + Descargar
                        </FocusableButton>
                        <FocusableButton className="btn" onClick={() => setShowUpload(true)}>{TEXTOS_UI.SUBIR}</FocusableButton>
                        <FocusableButton className="btn" onClick={handleCreateFolder}>{TEXTOS_UI.NUEVA_CARPETA}</FocusableButton>
                        <FocusableButton className="btn" onClick={logout}>{TEXTOS_UI.LOGOUT}</FocusableButton>
                    </div>

                    {/* Mobile Menu Dropdown */}
                    {isMobileMenuOpen && (
                        <ModalFocusTrap
                            className="md:hidden absolute top-full right-0 mt-2 w-64 bg-gray-900 border border-gray-700 rounded-lg shadow-xl z-50 p-4 flex flex-col gap-3 animate-fade-in-down"
                            onClose={() => setIsMobileMenuOpen(false)}
                        >
                            {!isSearching && items.length > 0 && (
                                <FocusableButton
                                    className="btn w-full text-left bg-white/5"
                                    onClick={() => { handleSelectAll(); setIsMobileMenuOpen(false); }}
                                >
                                    {selectedItems.size === items.length ? 'Deseleccionar Todo' : 'Seleccionar Todo'}
                                </FocusableButton>
                            )}

                            {selectedItems.size > 0 && (
                                <div className="p-2 bg-white/5 rounded border border-white/10 flex flex-col gap-2">
                                    <span className="text-xs text-gray-400 uppercase font-bold">Selección ({selectedItems.size})</span>
                                    <FocusableButton className="btn w-full bg-red-500 text-white text-sm py-2" onClick={() => { setShowDeleteModal(true); setIsMobileMenuOpen(false); }}>
                                        {TEXTOS_UI.ELIMINAR}
                                    </FocusableButton>
                                    <FocusableButton className="btn w-full bg-orange-500 text-black text-sm py-2" onClick={() => { handleMove(); setIsMobileMenuOpen(false); }}>
                                        {TEXTOS_UI.MOVER}
                                    </FocusableButton>
                                    {selectedItems.size === 1 && (
                                        <FocusableButton className="btn w-full bg-accent text-black text-sm py-2" onClick={() => { handleRename(); setIsMobileMenuOpen(false); }}>
                                            {TEXTOS_UI.RENOMBRAR}
                                        </FocusableButton>
                                    )}
                                </div>
                            )}

                            <div className="h-px bg-white/10 my-1"></div>

                            <FocusableButton className="btn w-full text-left" onClick={() => { setShowPendingUploads(true); setIsMobileMenuOpen(false); }}>
                                🚀 {TEXTOS_UI.SUBIDAS_PENDIENTES}
                            </FocusableButton>
                            <FocusableButton className="btn w-full text-left" onClick={() => { setShowDownloadsList(true); setIsMobileMenuOpen(false); }}>
                                ⬇️ Descargas
                            </FocusableButton>
                            <FocusableButton className="btn w-full text-left" onClick={() => { setShowDownloadModal(true); setIsMobileMenuOpen(false); }}>
                                + Descargar
                            </FocusableButton>
                            <FocusableButton className="btn w-full text-left" onClick={() => { setShowUpload(true); setIsMobileMenuOpen(false); }}>
                                ☁️ {TEXTOS_UI.SUBIR}
                            </FocusableButton>
                            <FocusableButton className="btn w-full text-left" onClick={() => { handleCreateFolder(); setIsMobileMenuOpen(false); }}>
                                📁 {TEXTOS_UI.NUEVA_CARPETA}
                            </FocusableButton>
                            <FocusableButton className="btn w-full text-left bg-red-900/40 text-red-200 border-red-900/50" onClick={logout}>
                                🚪 {TEXTOS_UI.LOGOUT}
                            </FocusableButton>
                        </ModalFocusTrap>
                    )}
                </header>

                <div className="mb-4 flex items-center gap-4">
                    <FocusableButton className="btn px-4 bg-white/5 hover:bg-white/10" disabled={!currentPath || isSearching} onClick={navigateUp}>&uarr; ..</FocusableButton>
                    <div className="font-mono text-gray-400 text-sm md:text-base flex-1 overflow-hidden text-ellipsis whitespace-nowrap">
                        {isSearching ? <span className="text-accent">{TEXTOS_UI.BUSCANDO}</span> : `${TEXTOS_UI.RUTA}: /${currentPath}`}
                    </div>
                </div>

                {loading ? (
                    <div className="flex justify-center items-center h-64">
                        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-accent"></div>
                    </div>
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-4 md:gap-6">
                        {(isSearching ? searchResults : items).map((item, idx) => (
                            <FocusableItem
                                key={item.path || item.name}
                                item={item}
                                isSelected={selectedItems.has(item.name)}
                                isSearching={isSearching}
                                className="glass-panel hover:bg-white/5"
                                onSelect={() => handleItemClick(item)}
                                onToggle={() => toggleSelection(null, item.name)}
                                onNavigate={() => {
                                    if (item.isDirectory) handleItemClick(item);
                                    else if (isSearching) goToFolder(null, item.path);
                                }}
                                onConvert={handleConvert}
                                uploads={uploads}
                                isSelectionMode={isSelectionMode}
                            />
                        ))}
                        {!isSearching && items.length === 0 && (
                            <div className="col-span-full text-center text-gray-500 py-20 flex flex-col items-center">
                                <span className="text-4xl mb-4">📭</span>
                                {TEXTOS_UI.SIN_ARCHIVOS}
                            </div>
                        )}
                    </div>
                )}

                {selectedVideo && (
                    (window.tizen || navigator.userAgent.includes('Tizen') || navigator.userAgent.includes('SmartTV')) ? (
                        <TizenVideoPlayer
                            video={{ name: selectedVideo.name }}
                            token={token}
                            onClose={() => setSelectedVideo(null)}
                        />
                    ) : (
                        <VideoPlayer
                            video={{ name: selectedVideo.name }}
                            token={token}
                            onClose={() => setSelectedVideo(null)}
                        />
                    )
                )}

                {showUpload && (
                    <UploadModal
                        currentPath={currentPath}
                        token={token}
                        onClose={() => setShowUpload(false)}
                        onUploadComplete={() => fetchItems(currentPath)}
                    />
                )}

                {showPendingUploads && (
                    <PendingUploads
                        token={token}
                        onClose={() => setShowPendingUploads(false)}
                    />
                )}

                {/* Other modals omitted for brevity, logic remains same but ensuring z-index/focus trapping is ideal for TV later */}

                {showDeleteModal && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <ModalFocusTrap className="glass-panel p-6 w-full max-w-md rounded-xl" onClose={() => setShowDeleteModal(false)}>
                            <h3 className="text-xl font-bold mb-4">{TEXTOS_UI.CONFIRMACION_ELIMINAR(selectedItems.size)}</h3>
                            <div className="max-h-48 overflow-y-auto mb-6 bg-black/30 p-2 rounded">
                                {Array.from(selectedItems || []).map(name => (
                                    <div key={name} className="text-sm text-gray-300 py-1 border-b border-white/5">{name}</div>
                                ))}
                            </div>
                            <div className="flex gap-4">
                                <FocusableButton className="btn flex-1 bg-red-500 hover:bg-red-600 border-none text-white" onClick={handleDelete}>{TEXTOS_UI.ELIMINAR}</FocusableButton>
                                <FocusableButton className="btn flex-1 bg-gray-700 hover:bg-gray-600" onClick={() => setShowDeleteModal(false)}>{TEXTOS_UI.CANCELAR}</FocusableButton>
                            </div>
                        </ModalFocusTrap>
                    </div>
                )}

                {showConvertModal && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <ModalFocusTrap className="glass-panel p-6 w-full max-w-md rounded-xl" onClose={() => setShowConvertModal(false)}>
                            <h3 className="text-xl font-bold mb-6 text-center">
                                {TEXTOS_UI.CONFIRMACION_CONVERTIR(Array.from(selectedItems || []).filter(name => name.match(/\.(mkv|avi|mov|wmv|flv)$/i)).length)}
                            </h3>
                            <div className="flex gap-4 justify-center">
                                <FocusableButton className="btn bg-purple-600 text-white px-8" onClick={() => {
                                    const mkvs = items.filter(i => selectedItems.has(i.name) && !i.isDirectory && i.name.match(/\.(mkv|avi|mov|wmv|flv)$/i));
                                    mkvs.forEach(item => handleConvert(item, { stopPropagation: () => { } }));
                                    setSelectedItems(new Set());
                                    setShowConvertModal(false);
                                }}>{TEXTOS_UI.ACEPTAR}</FocusableButton>
                                <FocusableButton className="btn bg-gray-700 text-white px-8" onClick={() => setShowConvertModal(false)}>{TEXTOS_UI.CANCELAR}</FocusableButton>
                            </div>
                        </ModalFocusTrap>
                    </div>
                )}

                {showMoveModal && (
                    <FolderPickerModal
                        token={token}
                        initialPath={currentPath}
                        onClose={() => setShowMoveModal(false)}
                        onSelect={confirmMove}
                        title={TEXTOS_UI.MOVER}
                    />
                )}

                {showDownloadModal && (
                    <DownloadModal
                        token={token}
                        onClose={() => setShowDownloadModal(false)}
                    />
                )}

                {showTorrentModal && (
                    <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
                        <ModalFocusTrap className="glass-panel p-6 w-full max-w-md rounded-xl" onClose={() => setShowTorrentModal(false)}>
                            <h3 className="text-xl font-bold mb-4">{TEXTOS_UI.CONFIRMACION_TORRENT.TITULO}</h3>
                            <p className="text-gray-300 mb-6">{TEXTOS_UI.CONFIRMACION_TORRENT.MENSAJE(selectedTorrent?.name)}</p>
                            <div className="flex gap-4">
                                <FocusableButton className="btn flex-1 bg-accent text-black font-bold hover:bg-accent-dark" onClick={confirmTorrentDownload}>
                                    {TEXTOS_UI.ACEPTAR}
                                </FocusableButton>
                                <FocusableButton className="btn flex-1 bg-gray-700 hover:bg-gray-600" onClick={() => setShowTorrentModal(false)}>
                                    {TEXTOS_UI.CANCELAR}
                                </FocusableButton>
                            </div>
                        </ModalFocusTrap>
                    </div>
                )}

                {showDownloadsList && (
                    <PendingDownloads
                        token={token}
                        onClose={() => setShowDownloadsList(false)}
                    />
                )}
            </div>
        </FocusContext.Provider>
    );
}
