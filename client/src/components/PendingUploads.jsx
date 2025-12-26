import { useState, useEffect } from 'react';
import { useUpload } from '../context/UploadContext';
import toast from 'react-hot-toast';
import { MENSAJES, ESTADOS_SUBIDA, TEXTOS_UI, CONFIG } from '../constants';
import { ModalFocusTrap } from './ModalFocusTrap';
import { FocusableButton } from './Focusable';

export default function PendingUploads({ token, onClose }) {
    const { uploads, cancelUpload, resumeUpload } = useUpload();
    const localUploads = Object.values(uploads || {});
    const [serverUploads, setServerUploads] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        fetchUploads();
        const interval = setInterval(fetchUploads, CONFIG.INTERVALO_POLLING);
        return () => clearInterval(interval);
    }, []);

    const fetchUploads = async () => {
        try {
            const res = await fetch('/api/files/upload-status', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setServerUploads(data);
            }
        } catch (error) {
            console.error('Error fetching uploads:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleCancel = async (id, isLocal) => {
        if (isLocal) {
            cancelUpload(id);
        } else {
            try {
                const res = await fetch(`${CONFIG.API_BASE}/files/upload/${id}`, {
                    method: 'DELETE',
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    setServerUploads(prev => prev.filter(u => u.id !== id));
                    toast.success(MENSAJES.SUBIDAS.CANCELADA);
                }
            } catch (e) { console.error(e); }
        }
    };

    const handleRetry = async (upload) => {
        if (upload.type === 'convert') {
            try {
                // Try to retry conversion
                const res = await fetch('/api/files/convert', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        path: upload.relativePath || '',
                        name: upload.filename
                    })
                });
                if (res.ok) {
                    toast.success('Reintentando conversión...');
                    fetchUploads();
                } else {
                    toast.error('No se pudo reiniciar la conversión');
                }
            } catch (e) {
                toast.error('Error al reintentar');
            }
        } else if (upload.type === 'move') {
            toast("Por favor, inicia el movimiento nuevamente desde el explorador.", { icon: 'ℹ️' });
        } else {
            // Default upload retry
            resumeUpload(upload.id);
        }
    };

    const mergedUploads = [
        ...localUploads,
        ...serverUploads.filter(s => {
            // Filter out if present in local uploads (by ID or Filename)
            const isLocal = localUploads.some(l =>
                l.id === s.id ||
                l.filename.trim().toLowerCase() === s.filename.trim().toLowerCase()
            );
            return !isLocal;
        })
    ];

    const getStatusColor = (status) => {
        switch (status) {
            case ESTADOS_SUBIDA.COMPLETADO:
                return '#4ade80';
            case ESTADOS_SUBIDA.FALLIDO:
                return '#f87171';
            case ESTADOS_SUBIDA.PROCESANDO:
                return '#60a5fa';
            case ESTADOS_SUBIDA.SUBIENDO:
                return '#a78bfa'; // Purple for uploading
            default:
                return '#fbbf24';
        }
    };

    const getStatusText = (status) => {
        switch (status) {
            case ESTADOS_SUBIDA.EN_COLA:
                return 'En cola';
            case ESTADOS_SUBIDA.PROCESANDO:
                return 'Procesando';
            case ESTADOS_SUBIDA.COMPLETADO:
                return 'Completado';
            case ESTADOS_SUBIDA.FALLIDO:
                return 'Fallido';
            case ESTADOS_SUBIDA.SUBIENDO:
                return 'Subiendo...';
            default:
                return status;
        }
    };

    const activeUploads = mergedUploads.filter(u =>
        u.status === ESTADOS_SUBIDA.EN_COLA ||
        u.status === ESTADOS_SUBIDA.PROCESANDO ||
        u.status === ESTADOS_SUBIDA.SUBIENDO
    );

    const completedUploads = mergedUploads.filter(u =>
        u.status === ESTADOS_SUBIDA.COMPLETADO ||
        u.status === ESTADOS_SUBIDA.FALLIDO
    );

    // Calculate total progress
    const totalProgress = activeUploads.length > 0
        ? Math.round(activeUploads.reduce((sum, u) => sum + (u.progress || 0), 0) / activeUploads.length)
        : 0;

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2000
        }} onClick={onClose}>
            <ModalFocusTrap
                className="pending-uploads-panel"
                style={{ maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}
                onClick={(e) => e.stopPropagation()}
                onClose={onClose}
            >
                {/* Header */}
                <div className="pending-uploads-header" >
                    <div>
                        <h2 style={{ margin: 0, fontSize: '1.3rem', color: '#00d4ff' }}>
                            {TEXTOS_UI.SUBIDAS_PENDIENTES}
                        </h2>
                        {activeUploads.length > 0 && (
                            <div style={{ fontSize: '0.85rem', color: '#888', marginTop: '0.25rem' }}>
                                Total: {totalProgress}% ({activeUploads.length} {activeUploads.length === 1 ? 'archivo' : 'archivos'})
                            </div>
                        )}
                    </div>
                    <FocusableButton
                        className="btn"
                        onClick={onClose}
                        style={{ padding: '0.5rem 1rem', fontSize: '1rem' }}
                    >
                        ✕
                    </FocusableButton>
                </div>

                {/* Content */}
                <div className="pending-uploads-content">
                    {loading && mergedUploads.length === 0 ? (
                        <div style={{ textAlign: 'center', color: '#888', padding: '2rem' }}>
                            {TEXTOS_UI.CARGANDO}
                        </div>
                    ) : (
                        <>
                            {/* Active Uploads */}
                            {activeUploads.length > 0 && (
                                <div style={{ marginBottom: '2rem' }}>
                                    <h3 style={{
                                        fontSize: '0.9rem',
                                        color: '#888',
                                        textTransform: 'uppercase',
                                        letterSpacing: '1px',
                                        marginBottom: '1rem'
                                    }}>
                                        {TEXTOS_UI.SUBIDAS_ACTIVAS} ({activeUploads.length})
                                    </h3>
                                    {activeUploads.map(upload => (
                                        <div
                                            key={upload.id}
                                            style={{
                                                background: 'rgba(0,0,0,0.3)',
                                                borderRadius: '8px',
                                                padding: '1rem',
                                                marginBottom: '0.75rem',
                                                border: '1px solid rgba(255,255,255,0.05)'
                                            }}
                                        >
                                            <div style={{
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                marginBottom: '0.5rem'
                                            }}>
                                                <span style={{
                                                    fontWeight: 'bold',
                                                    overflow: 'hidden',
                                                    textOverflow: 'ellipsis',
                                                    whiteSpace: 'nowrap',
                                                    flex: 1,
                                                    marginRight: '1rem'
                                                }}>
                                                    {upload.type === 'move' ? '📦 ' : (upload.type === 'convert' ? '🎬 ' : '📤 ')}
                                                    {upload.filename || (upload.currentFile ? `Moviendo: ${upload.currentFile}` : 'Tarea')}
                                                </span>
                                                {/* Cancel Button - Only for active */}
                                                {(upload.status === ESTADOS_SUBIDA.EN_COLA || upload.status === ESTADOS_SUBIDA.SUBIENDO || upload.status === ESTADOS_SUBIDA.PROCESANDO) && (
                                                    <FocusableButton
                                                        onClick={() => handleCancel(upload.id, upload.local)}
                                                        style={{
                                                            background: 'transparent',
                                                            border: 'none',
                                                            color: '#ff4d4d',
                                                            cursor: 'pointer',
                                                            fontSize: '0.8rem',
                                                            marginRight: '1rem',
                                                            textDecoration: 'underline'
                                                        }}
                                                        title="Detener proceso"
                                                    >
                                                        {TEXTOS_UI.CANCELAR}
                                                    </FocusableButton>
                                                )}

                                                {/* Resume Button if failed/paused */}
                                                {(upload.status === ESTADOS_SUBIDA.FALLIDO || upload.status === ESTADOS_SUBIDA.EN_COLA) && (
                                                    <FocusableButton
                                                        onClick={() => handleRetry(upload)}
                                                        style={{
                                                            background: 'transparent',
                                                            border: 'none',
                                                            color: '#4ade80',
                                                            cursor: 'pointer',
                                                            fontSize: '0.8rem',
                                                            marginRight: '1rem',
                                                            textDecoration: 'underline'
                                                        }}
                                                    >
                                                        {TEXTOS_UI.REINTENTAR || 'Reintentar'}
                                                    </FocusableButton>
                                                )}

                                                {/* Delete Button - ALWAYS VISIBLE as requested */}
                                                <FocusableButton
                                                    onClick={() => handleCancel(upload.id, upload.local)}
                                                    style={{
                                                        background: 'transparent',
                                                        border: 'none',
                                                        color: '#f87171',
                                                        cursor: 'pointer',
                                                        fontSize: '0.8rem',
                                                        marginRight: '1rem',
                                                        textDecoration: 'underline'
                                                    }}
                                                    title="Eliminar de la lista"
                                                >
                                                    {TEXTOS_UI.ELIMINAR || 'Eliminar'}
                                                </FocusableButton>

                                                <span style={{
                                                    color: '#ffffff',
                                                    fontSize: '0.9rem',
                                                    fontWeight: 'bold',
                                                    minWidth: '45px',
                                                    textAlign: 'right',
                                                    fontFamily: 'monospace'
                                                }}>
                                                    {upload.progress || 0}%
                                                </span>
                                            </div>
                                            <div style={{
                                                width: '100%',
                                                height: '4px',
                                                background: 'rgba(255,255,255,0.1)',
                                                borderRadius: '2px',
                                                overflow: 'hidden'
                                            }}>
                                                <div style={{
                                                    width: `${upload.progress}%`,
                                                    height: '100%',
                                                    background: `linear-gradient(90deg, ${getStatusColor(upload.status)}, #a020f0)`,
                                                    transition: 'width 0.3s ease'
                                                }} />
                                            </div>
                                            <div style={{
                                                fontSize: '0.75rem',
                                                color: '#888',
                                                marginTop: '0.5rem'
                                            }}>
                                                {getStatusText(upload.status)}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Completed Uploads */}
                            {completedUploads.length > 0 && (
                                <div>
                                    <h3 style={{
                                        fontSize: '0.9rem',
                                        color: '#888',
                                        textTransform: 'uppercase',
                                        letterSpacing: '1px',
                                        marginBottom: '1rem'
                                    }}>
                                        Recientes ({completedUploads.length})
                                    </h3>
                                    {completedUploads.slice(0, 10).map(upload => (
                                        <div
                                            key={upload.id}
                                            style={{
                                                background: 'rgba(0,0,0,0.2)',
                                                borderRadius: '6px',
                                                padding: '0.75rem',
                                                marginBottom: '0.5rem',
                                                display: 'flex',
                                                justifyContent: 'space-between',
                                                alignItems: 'center',
                                                opacity: upload.status === ESTADOS_SUBIDA.COMPLETADO ? 0.7 : 1
                                            }}
                                        >
                                            <span style={{
                                                fontSize: '0.9rem',
                                                overflow: 'hidden',
                                                textOverflow: 'ellipsis',
                                                whiteSpace: 'nowrap',
                                                flex: 1
                                            }}>
                                                {upload.filename}
                                            </span>
                                            <span style={{
                                                fontSize: '0.8rem',
                                                color: '#fff',
                                                marginRight: '0.5rem',
                                                fontWeight: 'bold'
                                            }}>
                                                {Math.round(upload.progress || 0)}%
                                            </span>
                                            <span style={{
                                                fontSize: '0.9rem',
                                                color: getStatusColor(upload.status),
                                            }}>
                                                {upload.status === ESTADOS_SUBIDA.COMPLETADO ? '✓' : '✗'}
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {/* Empty state */}
                            {mergedUploads.length === 0 && (
                                <div style={{
                                    textAlign: 'center',
                                    color: '#666',
                                    padding: '3rem 1rem',
                                    fontSize: '0.95rem'
                                }}>
                                    <div style={{ fontSize: '3rem', marginBottom: '1rem', opacity: 0.3 }}>📤</div>
                                    <p>No hay subidas recientes</p>
                                </div>
                            )}
                        </>
                    )}
                </div>
            </ModalFocusTrap>
        </div >
    );
}
