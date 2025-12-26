import { ModalFocusTrap } from './ModalFocusTrap';
import { FocusableButton } from './Focusable';

export default function ResumeModal({ timestamp, onResume, onRestart, onClose }) {
    const formatTime = (seconds) => {
        if (!seconds) return "00:00";
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    return (
        <div className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/90 backdrop-blur-lg">
            <ModalFocusTrap
                className="glass-panel p-8 w-full max-w-lg rounded-2xl flex flex-col items-center gap-6 animate-fade-in-up border border-white/20 shadow-2xl"
                onClose={onClose} // Back key acts as close/cancel? Or maybe restart? Let's just allow close.
            >
                <div className="text-4xl">⏱️</div>
                <div className="text-center">
                    <h2 className="text-2xl font-bold mb-2 text-white">¿Reanudar Reproducción?</h2>
                    <p className="text-gray-300">Dejaste este video en <span className="text-accent font-mono font-bold">{formatTime(timestamp)}</span></p>
                </div>

                <div className="flex flex-col gap-3 w-full">
                    <FocusableButton
                        className="btn bg-accent text-black font-bold py-4 text-lg w-full flex items-center justify-center gap-2 hover:bg-accent-dark focus:scale-105 transition-all"
                        onClick={onResume}
                        autoFocus
                    >
                        <span>▶️</span> Reanudar
                    </FocusableButton>

                    <FocusableButton
                        className="btn bg-white/10 text-white font-medium py-4 text-lg w-full flex items-center justify-center gap-2 hover:bg-white/20 border border-white/10"
                        onClick={onRestart}
                    >
                        <span>⏮</span> Empezar de nuevo
                    </FocusableButton>
                </div>
            </ModalFocusTrap>
        </div>
    );
}
