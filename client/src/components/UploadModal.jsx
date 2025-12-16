import { useState } from 'react';

export default function UploadModal({ currentPath, onClose, onUploadComplete, token }) {
    const [file, setFile] = useState(null);
    const [uploading, setUploading] = useState(false);

    const handleFileChange = (e) => {
        if (e.target.files) setFile(e.target.files[0]);
    };

    const handleUpload = async () => {
        if (!file) return;

        setUploading(true);
        const formData = new FormData();
        formData.append('file', file);

        try {
            // Append path to query if needed, or send as part of body logic if supported
            // Backend api/files/upload logic: dest handled by multer, we might need to pass path in query?
            // Checking backend: `req.query.path` is used in destination logic!
            const res = await fetch(`/api/files/upload?path=${encodeURIComponent(currentPath)}`, {
                method: 'POST',
                headers: {
                    'Authorization': `Bearer ${token}`
                },
                body: formData
            });

            if (res.ok) {
                onUploadComplete();
                onClose();
            } else {
                alert('Upload failed');
            }
        } catch (error) {
            console.error('Upload error:', error);
            alert('Error updating');
        } finally {
            setUploading(false);
        }
    };

    return (
        <div style={{
            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center',
            zIndex: 2000
        }}>
            <div className="glass-panel" style={{ padding: '2rem', width: '400px' }}>
                <h3>Upload to /{currentPath}</h3>
                <input type="file" onChange={handleFileChange} style={{ marginBottom: '1rem' }} />
                <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                    <button className="btn btn-primary" onClick={handleUpload} disabled={uploading}>
                        {uploading ? 'Uploading...' : 'Upload'}
                    </button>
                    <button className="btn" onClick={onClose} disabled={uploading}>Cancel</button>
                </div>
            </div>
        </div>
    );
}
