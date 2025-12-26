import { useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import toast from 'react-hot-toast';
import { useUpload } from '../context/UploadContext';
import { TEXTOS_UI, MENSAJES } from '../constants';
import { ModalFocusTrap } from './ModalFocusTrap';
import { FocusableButton } from './Focusable';

export default function UploadModal({ currentPath, onClose, onUploadComplete }) {
    const { startUpload } = useUpload();

    const onDrop = useCallback((acceptedFiles) => {
        if (acceptedFiles.length === 0) return;

        // Validation 50GB
        const MAX_SIZE = 50 * 1024 * 1024 * 1024; // 50GB
        const invalidFiles = acceptedFiles.filter(f => f.size > MAX_SIZE);

        if (invalidFiles.length > 0) {
            toast.error(`Error: ${invalidFiles.length} archivo(s) superan el límite de 50GB.`);
            return;
        }

        // Iniciar subidas en segundo plano
        acceptedFiles.forEach(file => {
            startUpload(file, currentPath);
        });

        // No toast here, let the widget handle it or context
        // Pero un feedback inmediato está bien
        toast(MENSAJES.SUBIDAS.INICIO || 'Iniciando...', { icon: '🚀' });

        // Cerramos el modal inmediatamente
        onClose();
    }, [currentPath, startUpload, onClose]);

    const { getRootProps, getInputProps, isDragActive } = useDropzone({
        onDrop,
        multiple: true
    });

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.9)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2000, backdropFilter: 'blur(10px)'
        }} onClick={onClose}>
            <ModalFocusTrap className="glass-panel" style={{
                padding: '2rem',
                width: '90%',
                maxWidth: '600px'
            }} onClick={(e) => e.stopPropagation()} onClose={onClose}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                    <h2 style={{ margin: 0 }}>{TEXTOS_UI.SUBIR} Archivos</h2>
                    <FocusableButton className="btn" onClick={onClose} style={{ padding: '0.5rem 1rem' }}>
                        {TEXTOS_UI.CERRAR}
                    </FocusableButton>
                </div>

                <div style={{ fontSize: '0.9rem', color: '#888', marginBottom: '1rem' }}>
                    {TEXTOS_UI.SUBIENDO_A} <span style={{ color: '#00d4ff' }}>/{currentPath}</span>
                </div>

                <div
                    {...getRootProps()}
                    style={{
                        border: '2px dashed ' + (isDragActive ? '#00d4ff' : 'rgba(255,255,255,0.3)'),
                        borderRadius: '12px',
                        padding: '3rem 2rem',
                        textAlign: 'center',
                        cursor: 'pointer',
                        background: isDragActive ? 'rgba(0,212,255,0.1)' : 'rgba(0,0,0,0.3)',
                        transition: 'all 0.3s ease'
                    }}
                >
                    <input {...getInputProps()} />
                    <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>📤</div>
                    {isDragActive ? (
                        <p style={{ margin: 0, color: '#00d4ff', fontSize: '1.1rem' }}>
                            {TEXTOS_UI.SUELTA_AQUI}
                        </p>
                    ) : (
                        <div>
                            <p style={{ margin: '0 0 0.5rem 0', fontSize: '1.1rem', fontWeight: '500' }}>
                                {TEXTOS_UI.ARRASTRAR_ARCHIVOS}
                            </p>
                            <p style={{ margin: 0, color: '#888', fontSize: '0.9rem' }}>
                                {TEXTOS_UI.CLIC_SELECCIONAR}
                            </p>
                            <p style={{ margin: '1rem 0 0 0', color: '#666', fontSize: '0.85rem' }}>
                                {TEXTOS_UI.INFO_SUBIDA}
                            </p>
                        </div>
                    )}
                </div>
            </ModalFocusTrap>
        </div>
    );
}
