import { useState, useEffect, useCallback } from 'react';
import VideoPlayer from '../components/VideoPlayer';
import UploadModal from '../components/UploadModal';

export default function Dashboard({ token, logout }) {
    const [items, setItems] = useState([]);
    const [currentPath, setCurrentPath] = useState(new URLSearchParams(window.location.search).get('path') || '');
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [showUpload, setShowUpload] = useState(false);
    const [loading, setLoading] = useState(true);
    const [serverMediaRoot, setServerMediaRoot] = useState('');
    const [dragActive, setDragActive] = useState(false);
    const [uploadQueue, setUploadQueue] = useState([]);
    const [uploadingQueue, setUploadingQueue] = useState(false);

    // Search State
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearching, setIsSearching] = useState(false);
    const [searchResults, setSearchResults] = useState([]);

    // Deletion State
    const [selectedItems, setSelectedItems] = useState(new Set());
    const [isSelectionMode, setIsSelectionMode] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);

    useEffect(() => {
        // Update URL
        const params = new URLSearchParams(window.location.search);
        if (currentPath) params.set('path', currentPath);
        else params.delete('path');
        window.history.replaceState(null, '', '?' + params.toString());

        fetchItems(currentPath);
        fetchSystemInfo();
        setSelectedItems(new Set()); // Reset selection on path change
    }, [currentPath]);

    useEffect(() => {
        if (uploadQueue.length > 0 && !uploadingQueue) {
            processUploadQueue();
        }
    }, [uploadQueue, uploadingQueue]);

    useEffect(() => {
        const timer = setTimeout(() => {
            if (searchQuery) {
                handleSearch(searchQuery);
            } else {
                setIsSearching(false);
            }
        }, 500); // 500ms debounce

        return () => clearTimeout(timer);
    }, [searchQuery]);

    const fetchSystemInfo = async () => {
        try {
            const res = await fetch('/api/system/config', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setServerMediaRoot(data.mediaPath);
            }
        } catch (e) { console.error(e); }
    };

    const fetchItems = async (path) => {
        setLoading(true);
        try {
            const res = await fetch(`/api/files?path=${encodeURIComponent(path)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setItems(data);
            } else if (res.status === 401 || res.status === 403) {
                logout();
            }
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    const handleSearch = async (query) => {
        if (!query.trim()) {
            setIsSearching(false);
            setSearchResults([]);
            return;
        }

        setLoading(true);
        setIsSearching(true);
        try {
            const res = await fetch(`/api/videos?search=${encodeURIComponent(query)}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                // Normalize data to match item structure
                const normalized = data.map(v => ({
                    name: v.name,
                    isDirectory: false,
                    path: v.name,
                    id: v.id
                }));
                setSearchResults(normalized);
            }
        } catch (err) {
            console.error("Search failed", err);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateFolder = async (folderName, parentPath = currentPath) => {
        try {
            await fetch('/api/files/folder', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({ name: folderName, parentPath })
            });
        } catch (e) {
            console.error("Folder creation failed", e);
        }
    };

    const processUploadQueue = async () => {
        setUploadingQueue(true);
        const queueCopy = [...uploadQueue];
        setUploadQueue([]);

        for (const task of queueCopy) {
            const formData = new FormData();
            formData.append('file', task.file);

            const targetDir = task.relativePath ? task.relativePath : currentPath;

            try {
                await fetch(`/api/files/upload?path=${encodeURIComponent(targetDir)}`, {
                    method: 'POST',
                    headers: { 'Authorization': `Bearer ${token}` },
                    body: formData
                });
            } catch (e) { console.error(e); }
        }

        fetchItems(currentPath);
        setUploadingQueue(false);
    };

    const scanFiles = async (item, path = '') => {
        if (item.isFile) {
            item.file(file => {
                setUploadQueue(prev => [...prev, { file, relativePath: path ? (currentPath ? currentPath + '/' + path : path) : currentPath }]);
            });
        } else if (item.isDirectory) {
            const dirReader = item.createReader();
            const newPath = path ? path + '/' + item.name : item.name;
            const parent = path ? (currentPath ? currentPath + '/' + path : path) : currentPath;
            await handleCreateFolder(item.name, parent);

            dirReader.readEntries(entries => {
                entries.forEach(entry => scanFiles(entry, newPath));
            });
        }
    };

    const handleDrop = useCallback((e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);

        const items = e.dataTransfer.items;
        for (let i = 0; i < items.length; i++) {
            const item = items[i].webkitGetAsEntry();
            if (item) {
                scanFiles(item, '');
            }
        }
    }, [currentPath]);

    const handleDragOver = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(true);
    };

    const handleDragLeave = (e) => {
        e.preventDefault();
        e.stopPropagation();
        setDragActive(false);
    };

    // Deletion Logic
    const toggleSelection = (e, name) => {
        e.stopPropagation();
        const newSet = new Set(selectedItems);
        if (newSet.has(name)) newSet.delete(name);
        else newSet.add(name);
        setSelectedItems(newSet);
    };

    const handleDelete = async () => {
        if (selectedItems.size === 0) return;

        try {
            const res = await fetch('/api/files/delete', {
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
            } else {
                alert("Failed to delete items");
            }
        } catch (e) {
            console.error("Deletion failed", e);
            alert("Error deleting items");
        }
    };

    const handleConvert = async (item, e) => {
        e.stopPropagation();
        if (!confirm(`Convert ${item.name} to MP4? This may take a while.`)) return;

        try {
            const res = await fetch('/api/files/convert', {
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
                alert("Conversion started in background.");
            } else {
                alert("Failed to start conversion.");
            }
        } catch (err) {
            console.error("Conversion request failed", err);
            alert("Error requesting conversion.");
        }
    };

    const promptCreateFolder = () => {
        const name = prompt("Folder name:");
        if (name) {
            handleCreateFolder(name).then(() => fetchItems(currentPath));
        }
    };

    const navigateUp = () => {
        const parts = currentPath.split('/');
        parts.pop();
        setCurrentPath(parts.join('/'));
    };

    return (
        <div
            style={{
                padding: '2rem', maxWidth: '1400px', margin: '0 auto', minHeight: '100vh',
                border: dragActive ? '2px dashed #00d4ff' : '2px solid transparent',
                borderRadius: '16px'
            }}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
        >
            <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                    <h1 className="text-gradient">Homeflix</h1>
                    {serverMediaRoot && (
                        <div style={{ fontSize: '0.8rem', color: '#666', marginTop: '0.2rem' }}>
                            Server Location: <span style={{ fontFamily: 'monospace', background: 'rgba(255,255,255,0.1)', padding: '2px 4px', borderRadius: '4px' }}>{serverMediaRoot}</span>
                        </div>
                    )}
                </div>

                <div style={{ flex: 1, maxWidth: '400px', margin: '0 2rem' }}>
                    <input
                        type="text"
                        placeholder="Search movies..."
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        style={{
                            width: '100%',
                            padding: '0.8rem 1rem',
                            borderRadius: '24px',
                            border: '1px solid rgba(255,255,255,0.1)',
                            background: 'rgba(0,0,0,0.3)',
                            color: 'white',
                            outline: 'none',
                            fontSize: '1rem',
                            backdropFilter: 'blur(10px)'
                        }}
                    />
                </div>

                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                    {selectedItems.size > 0 && (
                        <>
                            <button className="btn" style={{ background: '#ff4d4d' }} onClick={() => setShowDeleteModal(true)}>
                                Delete ({selectedItems.size})
                            </button>
                            {items.some(i => selectedItems.has(i.name) && !i.isDirectory && i.name.toLowerCase().endsWith('.mkv')) && (
                                <button className="btn" style={{ background: '#00d4ff', color: 'black' }} onClick={() => {
                                    const mkvs = items.filter(i => selectedItems.has(i.name) && !i.isDirectory && i.name.toLowerCase().endsWith('.mkv'));
                                    if (confirm(`Convert ${mkvs.length} videos to MP4?`)) {
                                        mkvs.forEach(item => handleConvert(item, { stopPropagation: () => { } }));
                                        setSelectedItems(new Set()); // Clear selection
                                    }
                                }}>
                                    Convert Selected
                                </button>
                            )}
                        </>
                    )}
                    <button className="btn" onClick={() => setShowUpload(true)}>Upload</button>
                    <button className="btn" onClick={promptCreateFolder}>New Folder</button>
                    <button className="btn" onClick={logout}>Sign Out</button>
                </div>
            </header>

            <div style={{ marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <button className="btn" disabled={!currentPath || isSearching} onClick={navigateUp}>&uarr; Up</button>
                <div style={{ fontFamily: 'monospace', color: '#888', flex: 1 }}>
                    {isSearching ? <span style={{ color: '#00d4ff' }}>Searching...</span> : `Path: /${currentPath}`}
                    {uploadingQueue && <span style={{ color: '#00d4ff', marginLeft: '1rem' }}>Uploading...</span>}
                </div>
            </div>

            {loading ? (
                <div>Loading...</div>
            ) : (
                <div style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                    gap: '1.5rem'
                }}>
                    {(isSearching ? searchResults : items).map((item, idx) => (
                        <div
                            key={idx}
                            className="glass-panel"
                            style={{
                                cursor: 'pointer',
                                textAlign: 'center',
                                padding: '1rem',
                                transition: 'transform 0.2s',
                                border: selectedItems.has(item.name)
                                    ? '2px solid #ff4d4d'
                                    : (item.isDirectory ? '1px solid #00d4ff' : '1px solid rgba(255,255,255,0.1)'),
                                position: 'relative'
                            }}
                            onClick={() => {
                                if (isSelectionMode || selectedItems.size > 0) {
                                    toggleSelection({ stopPropagation: () => { } }, item.name);
                                    return;
                                }

                                if (item.isDirectory) {
                                    setCurrentPath(item.path);
                                } else {
                                    if (item.name.match(/\.(mp4|mkv|mov|webm)$/i)) {
                                        setSelectedVideo({ name: item.path });
                                    }
                                }
                            }}
                        >
                            <input
                                type="checkbox"
                                checked={selectedItems.has(item.name)}
                                onChange={(e) => toggleSelection(e, item.name)}
                                onClick={(e) => e.stopPropagation()}
                                style={{ position: 'absolute', top: '10px', left: '10px', transform: 'scale(1.5)', cursor: 'pointer' }}
                            />
                            <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>
                                {item.isDirectory ? '📁' : '🎬'}
                            </div>
                            <div style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.name}</div>
                            {!item.isDirectory && item.name.toLowerCase().endsWith('.mkv') && (
                                <button
                                    onClick={(e) => handleConvert(item, e)}
                                    className="btn"
                                    style={{
                                        position: 'absolute',
                                        top: '10px',
                                        right: '10px',
                                        padding: '4px 8px',
                                        fontSize: '0.75rem',
                                        background: 'rgba(0, 212, 255, 0.2)',
                                        border: '1px solid #00d4ff',
                                        color: '#00d4ff',
                                        borderRadius: '4px',
                                        zIndex: 10,
                                        backdropFilter: 'blur(4px)'
                                    }}
                                >
                                    Convert
                                </button>
                            )}
                        </div>
                    ))}
                    {!isSearching && items.length === 0 && (
                        <div style={{ gridColumn: '1/-1', textAlign: 'center', color: '#666', padding: '4rem' }}>
                            Drag and drop files or folders here to upload
                        </div>
                    )}
                </div>
            )}

            {selectedVideo && (
                <VideoPlayer
                    video={{ name: selectedVideo.name }}
                    token={token}
                    onClose={() => setSelectedVideo(null)}
                />
            )}

            {showUpload && (
                <UploadModal
                    currentPath={currentPath}
                    token={token}
                    onClose={() => setShowUpload(false)}
                    onUploadComplete={() => fetchItems(currentPath)}
                />
            )}

            {showDeleteModal && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    zIndex: 2000
                }}>
                    <div className="glass-panel" style={{ padding: '2rem', width: '400px' }}>
                        <h3>Delete {selectedItems.size} items?</h3>
                        <div style={{ maxHeight: '200px', overflowY: 'auto', margin: '1rem 0', background: 'rgba(0,0,0,0.3)', padding: '0.5rem' }}>
                            {Array.from(selectedItems).map(name => (
                                <div key={name}>{name}</div>
                            ))}
                        </div>
                        <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                            <button className="btn" style={{ background: '#ff4d4d' }} onClick={handleDelete}>Confirm Delete</button>
                            <button className="btn" onClick={() => setShowDeleteModal(false)}>Cancel</button>
                        </div>
                    </div>
                </div>
            )}

            {dragActive && (
                <div style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999,
                    background: 'rgba(0,0,0,0.8)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '2rem', pointerEvents: 'none'
                }}>
                    Drop files to upload to /{currentPath}
                </div>
            )}
        </div>
    );
}
