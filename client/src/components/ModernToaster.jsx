import { Toaster, toast, resolveValue } from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

export const ModernToaster = () => {
    return (
        <Toaster position="bottom-right">
            {(t) => (
                <AnimatePresence>
                    {t.visible && (
                        <motion.div
                            initial={{ opacity: 0, y: 50, scale: 0.9 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.2 } }}
                            className={`
                                flex items-center gap-3 px-6 py-4 rounded-xl shadow-2xl backdrop-blur-md border border-white/10
                                ${t.type === 'error' ? 'bg-red-500/90 text-white' :
                                    t.type === 'success' ? 'bg-emerald-500/90 text-white' :
                                        'bg-slate-800/90 text-white'}
                            `}
                            style={{ minWidth: '300px' }}
                        >
                            {/* Icons based on type */}
                            <div className="text-xl">
                                {t.type === 'success' && '✅'}
                                {t.type === 'error' && '❌'}
                                {t.type === 'blank' && 'ℹ️'}
                            </div>
                            <div className="flex-1 font-medium text-sm">
                                {resolveValue(t.message, t)}
                            </div>
                        </motion.div>
                    )}
                </AnimatePresence>
            )}
        </Toaster>
    );
};
