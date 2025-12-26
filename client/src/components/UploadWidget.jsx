import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useUpload } from '../context/UploadContext';
import { ESTADOS_SUBIDA } from '../constants';

const UploadWidget = () => {
    const { uploads, pauseUpload, resumeUpload, cancelUpload } = useUpload();
    const [isExpanded, setIsExpanded] = useState(false);

    const activeUploads = Object.values(uploads || {}).filter(u => u.status !== ESTADOS_SUBIDA.COMPLETADO);

    if (activeUploads.length === 0) return null;

    const totalProgress = activeUploads.reduce((acc, curr) => acc + (curr.progress || 0), 0) / activeUploads.length;

    return (
        <motion.div
            initial={{ y: 100 }}
            animate={{ y: 0 }}
            className="fixed bottom-24 right-6 z-50 flex flex-col items-end pointer-events-none"
        >
            <div className="pointer-events-auto">
                <AnimatePresence>
                    {isExpanded && (
                        <motion.div
                            initial={{ opacity: 0, y: 20, scale: 0.95 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 20, scale: 0.95 }}
                            className="bg-slate-900/95 backdrop-blur-xl border border-white/10 rounded-2xl shadow-2xl p-4 mb-4 w-80 overflow-hidden"
                        >
                            <div className="flex justify-between items-center mb-3">
                                <h3 className="font-semibold text-white text-sm">Cargas Activas ({activeUploads.length})</h3>
                                <button
                                    onClick={() => setIsExpanded(false)}
                                    className="text-white/50 hover:text-white"
                                >
                                    ✕
                                </button>
                            </div>
                            <div className="space-y-3 max-h-60 overflow-y-auto custom-scrollbar">
                                {activeUploads.map((upload) => (
                                    <div key={upload.id} className="bg-white/5 rounded-lg p-3">
                                        <div className="flex justify-between items-start mb-2">
                                            <span className="text-xs text-white/90 truncate max-w-[150px]" title={upload.filename}>
                                                {upload.filename}
                                            </span>
                                            <span className="text-xs text-white/50">{upload.progress}%</span>
                                        </div>

                                        <div className="h-1.5 bg-white/10 rounded-full overflow-hidden mb-2">
                                            <motion.div
                                                className={`h-full ${upload.status === 'failed' ? 'bg-red-500' : 'bg-blue-500'}`}
                                                initial={{ width: 0 }}
                                                animate={{ width: `${upload.progress}%` }}
                                            />
                                        </div>

                                        <div className="flex justify-end gap-2">
                                            {upload.status === 'uploading' && (
                                                <button onClick={() => pauseUpload(upload.id)} className="text-[10px] px-2 py-1 bg-white/10 hover:bg-white/20 rounded text-white transition-colors">
                                                    Pausar
                                                </button>
                                            )}
                                            {upload.status === 'paused' && (
                                                <button onClick={() => resumeUpload(upload.id)} className="text-[10px] px-2 py-1 bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-400 rounded transition-colors">
                                                    Reanudar
                                                </button>
                                            )}
                                            {upload.status === 'failed' && (
                                                <button onClick={() => resumeUpload(upload.id)} className="text-[10px] px-2 py-1 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded transition-colors">
                                                    Reintentar
                                                </button>
                                            )}
                                            <button onClick={() => cancelUpload(upload.id)} className="text-[10px] px-2 py-1 hover:bg-red-500/20 hover:text-red-400 text-white/40 rounded transition-colors">
                                                Cancelar
                                            </button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>

                {/* Minimized View */}
                <motion.div
                    whileHover={{ scale: 1.05 }}
                    whileTap={{ scale: 0.95 }}
                    onClick={() => setIsExpanded(!isExpanded)}
                    className="bg-blue-600 hover:bg-blue-500 text-white p-4 rounded-full shadow-lg cursor-pointer flex items-center justify-center relative group"
                >
                    {/* Progress Circle (could be SVG) */}
                    <svg className="w-6 h-6 transform -rotate-90 absolute" viewBox="0 0 36 36">
                        <path
                            className="text-blue-800"
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="4"
                        />
                        <path
                            className="text-white drop-shadow-md"
                            strokeDasharray={`${totalProgress || 0}, 100`}
                            d="M18 2.0845 a 15.9155 15.9155 0 0 1 0 31.831 a 15.9155 15.9155 0 0 1 0 -31.831"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="4"
                        />
                    </svg>

                    <span className="text-[10px] font-bold absolute text-white">{Math.round(totalProgress || 0)}</span>
                </motion.div>
            </div>
        </motion.div>
    );
};

export default UploadWidget;
