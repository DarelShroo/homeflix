import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { CONFIG } from '../constants';

const DownloadContext = createContext();

export function useDownload() {
    return useContext(DownloadContext);
}

export function DownloadProvider({ children, token }) {
    const [downloads, setDownloads] = useState([]);
    const [activeCount, setActiveCount] = useState(0);

    const fetchDownloads = useCallback(async () => {
        if (!token) return;
        try {
            const res = await fetch(`${CONFIG.API_BASE}/downloads`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setDownloads(data);
                // Count active downloads (downloading, checking, metadata, etc.)
                const active = data.filter(d =>
                    d.status === 'downloading' ||
                    d.status === 'pending' ||
                    d.status === 'checking' ||
                    d.status === 'metadata'
                ).length;
                setActiveCount(active);
            }
        } catch (error) {
            console.error('Error fetching downloads:', error);
        }
    }, [token]);

    // Initial fetch and polling
    useEffect(() => {
        fetchDownloads();
        const interval = setInterval(fetchDownloads, 2000);
        return () => clearInterval(interval);
    }, [fetchDownloads]);

    const value = {
        downloads,
        activeCount,
        refreshDownloads: fetchDownloads
    };

    return (
        <DownloadContext.Provider value={value}>
            {children}
        </DownloadContext.Provider>
    );
}
