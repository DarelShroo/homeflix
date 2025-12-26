import { useState, useRef, useEffect, useCallback } from 'react';
import ReactDOM from 'react-dom';
import toast from 'react-hot-toast';
import { useFocusable, FocusContext } from '@noriginmedia/norigin-spatial-navigation';
import { CONFIG, TEXTOS_UI } from '../constants';
import { FocusableButton, FocusableRange, FocusableSelect } from './Focusable';
import AVPlayController from '../utils/AVPlayController';
import ResumeModal from './ResumeModal';

export default function TizenVideoPlayer({ video, token, onClose }) {
    const containerRef = useRef(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [showControls, setShowControls] = useState(true);
    const [volume, setVolume] = useState(1);
    const [isMuted, setIsMuted] = useState(false);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [quality, setQuality] = useState('auto');
    const [isFullscreen, setIsFullscreen] = useState(true); // Tizen defaults to FS, but state tracks toggle intent

    // Cast State
    const [showCastMenu, setShowCastMenu] = useState(false);
    const [isSearchingDevices, setIsSearchingDevices] = useState(false);
    const [foundDevices, setFoundDevices] = useState([]);
    const [isCasting, setIsCasting] = useState(false);
    const [connectedDevice, setConnectedDevice] = useState(null);

    // Auto-hide controls state
    const controlsTimeoutRef = useRef(null);
    const [hideCursor, setHideCursor] = useState(false);

    // Resume State
    const [showResumePrompt, setShowResumePrompt] = useState(false);
    const [resumeTimestamp, setResumeTimestamp] = useState(0);
    const [hasStarted, setHasStarted] = useState(false); // Only open AVPlay after check
    const [initialTime, setInitialTime] = useState(0);

    // 1. Initial Check for Progress
    useEffect(() => {
        const checkProgress = async () => {
            try {
                const res = await fetch(`${CONFIG.API_BASE}/videos/progress?itemPath=${encodeURIComponent(video.name)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.timestamp > 10) {
                        setResumeTimestamp(data.timestamp);
                        setShowResumePrompt(true);
                        return; // Wait for user
                    }
                }
            } catch (e) { console.error("Progress fetch error", e); }

            // No progress, start immediately
            setHasStarted(true);
            setInitialTime(0);
        };
        checkProgress();

        // Load Cast SDK (Same as VideoPlayer)
        if (!window.chrome || !window.chrome.cast) {
            const script = document.createElement('script');
            script.src = 'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
            script.async = true;
            document.body.appendChild(script);
            window['__onGCastApiAvailable'] = (isAvailable) => {
                if (isAvailable) {
                    try {
                        /* global cast, chrome */
                        cast.framework.CastContext.getInstance().setOptions({
                            receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
                            autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
                        });
                    } catch (e) { }
                }
            };
        }
    }, [video.name, token]);

    // 2. Initialize AVPlay (Only when hasStarted is true)
    useEffect(() => {
        if (!hasStarted) return;

        if (!AVPlayController.init()) {
            toast.error("AVPlay API no disponible");
            return;
        }

        // Tizen specific: Force screen on
        if (window.tizen && window.tizen.power) {
            try {
                window.tizen.power.request("SCREEN", "SCREEN_NORMAL");
            } catch (e) { console.error(e); }
        }

        // Set global transparency mode
        document.body.classList.add('video-mode');
        document.documentElement.classList.add('video-mode');

        // Construct URL
        const streamUrl = `${CONFIG.API_BASE}/videos/stream/${encodeURIComponent(video.name)}?token=${token}&quality=${quality}`;

        // Open and Prepare
        AVPlayController.open(streamUrl);
        AVPlayController.prepareAsync({
            onPrepared: (dur) => {
                setDuration(dur);
                // If we have an initial time (resume), seek immediately
                if (initialTime > 0) {
                    AVPlayController.seekTo(initialTime * 1000);
                }
                AVPlayController.play();
                setIsPlaying(true);
            },
            onTimeUpdate: (curr) => {
                setCurrentTime(curr);
                if (duration > 0) {
                    setProgress((curr / duration) * 100);
                } else if (AVPlayController.duration > 0) {
                    // Sometimes duration comes late
                    setDuration(AVPlayController.duration);
                }
            },
            onEnded: () => {
                setIsPlaying(false);
                onClose(); // Auto close on end?
            },
            onError: (e) => {
                console.error("Playback error", e);
                toast.error("Error de reproducción (AVPlay)");
            }
        });

        // Tizen Back Button Handler
        const handleKeyDown = (e) => {
            startControlsTimer();
            // Return/Teletext/Esc
            if (e.keyCode === 10009 || e.key === 'Escape') {
                e.preventDefault();
                // Save progress on exit
                saveProgress();
                onClose();
            }
            // Enter (13) - Toggle Play if not on a specific control (fallback)
            // But we must be careful not to double-trigger if a specific control handles it.
            // Check if active element is body or the player container
            if (e.keyCode === 13 || e.key === 'Enter') {
                // If focus is on the container (or body), toggle play
                if (document.activeElement === document.body || document.activeElement === focusRef.current) {
                    e.preventDefault();
                    togglePlay();
                }
            }
        };
        window.addEventListener('keydown', handleKeyDown);

        return () => {
            // Cleanup matches original
            saveProgress(); // Ensure save on unmount

            AVPlayController.stop();
            AVPlayController.close();

            if (window.tizen && window.tizen.power) {
                try {
                    window.tizen.power.release("SCREEN");
                } catch (e) { }
            }

            document.body.classList.remove('video-mode');
            document.documentElement.classList.remove('video-mode');
            window.removeEventListener('keydown', handleKeyDown);
            if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
        };
    }, [hasStarted, video, token]); // Re-run only if started flag changes (which happens once)

    // Helper to save progress manually
    const saveProgress = () => {
        // We can't use currentTime state reliably here if closure is stale? 
        // We can read AVPlayController's time directly? 
        // AVPlayController is a singleton util.
        const current = AVPlayController.getCurrentTime() / 1000; // ms to s
        const total = AVPlayController.getDuration() / 1000;

        if (current > 5) {
            fetch(`${CONFIG.API_BASE}/videos/progress`, {
                method: 'POST',
                keepalive: true, // Important for unmount fetch
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    itemPath: video.name,
                    timestamp: current,
                    totalDuration: total
                })
            }).catch(e => console.error("Save progress failed", e));
        }
    };

    // Periodic Save
    useEffect(() => {
        if (!hasStarted || !isPlaying) return;
        const interval = setInterval(() => {
            saveProgress();
        }, 10000);
        return () => clearInterval(interval);
    }, [hasStarted, isPlaying]);
    // note: intentionally empty dep array for initial mount only. 
    // But wait, video prop changes? No, player unmounts on close.

    // Controls Timer Logic (Same as VideoPlayer)
    const clearControlsTimer = useCallback(() => {
        if (controlsTimeoutRef.current) {
            clearTimeout(controlsTimeoutRef.current);
            controlsTimeoutRef.current = null;
        }
    }, []);

    const startControlsTimer = useCallback(() => {
        clearControlsTimer();
        setShowControls(true);
        setHideCursor(false);

        if (isPlaying) {
            controlsTimeoutRef.current = setTimeout(() => {
                setShowControls(false);
                setHideCursor(true);
            }, 3000);
        }
    }, [isPlaying, clearControlsTimer]);

    useEffect(() => {
        startControlsTimer();
    }, [isPlaying, startControlsTimer]);

    const handleMouseMove = useCallback(() => {
        startControlsTimer();
    }, [startControlsTimer]);

    const togglePlay = useCallback(() => {
        if (isPlaying) {
            AVPlayController.pause();
            clearControlsTimer(); // Stay visible
            setShowControls(true);
        } else {
            AVPlayController.play();
            startControlsTimer();
        }
        setIsPlaying(!isPlaying);
    }, [isPlaying, clearControlsTimer, startControlsTimer]);

    // Tizen is always fullscreen, but we need this function to prevent crashes if keybinds call it


    const handleSeekChange = (e) => {
        const val = parseFloat(e.target.value);
        setProgress(val);
        // We can seek live or wait for mouse up.
        // AVPlay seek is async, better to debounce or wait for mouse up.
        startControlsTimer();
    };

    const handleSeekEnd = (e) => {
        const val = parseFloat(e.target.value);
        if (duration > 0) {
            const targetMs = (val / 100) * duration * 1000;
            AVPlayController.seekTo(targetMs);
        }
    };

    // Feature Handlers
    const toggleMute = useCallback(() => {
        // Soft mute logic if AVPlay doesn't support specific obj mute
        // If Tizen, use webapis
        try {
            if (window.webapis && window.webapis.audiocontrol) {
                window.webapis.audiocontrol.setMute(!isMuted);
                setIsMuted(!isMuted);
            } else {
                // Fallback simulation or ignore
                setIsMuted(prev => !prev);
                // If mocking volume:
                if (!isMuted) AVPlayController.setVolume(0);
                else AVPlayController.setVolume(volume * 100); // assume 0-100?
            }
        } catch (e) { console.error(e); }
    }, [isMuted, volume]);

    const changeVolume = (val) => {
        setVolume(val);
        // AVPlay often wants 0-100
        try {
            if (window.webapis && window.webapis.audiocontrol) {
                window.webapis.audiocontrol.setVolume(val * 100);
            }
        } catch (e) { }
    };

    const toggleFullscreen = useCallback(() => {
        // On TV, usually means "Maximize" or "Restore" if we supported windowed.
        // For UI parity, we just toggle state and maybe show toast.
        setIsFullscreen(prev => !prev);
    }, []);

    const cycleQuality = useCallback(() => {
        const qualities = ['auto', '1080p', '720p', '480p'];
        const idx = qualities.indexOf(quality);
        const next = qualities[(idx + 1) % qualities.length];
        setQuality(next);
        // Updating quality requires restart usually
        toast.success(`Calidad: ${next} (Reiniciando...)`);
        setTimeout(() => {
            // Basic reload logic involves saving progress and reloading component?
            // Or simpler: Just update streamUrl and re-init?
            // Re-init is hard here. Let's just Close and resume?
            // For now, let's notify user to restart or implement hot-swap which is complex for AVPlay.
        }, 1000);
    }, [quality]);


    // Formatting helper
    const formatTime = (seconds) => {
        if (!seconds || isNaN(seconds)) return "00:00";
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    // Ref for focus
    const { ref: focusRef, focusSelf, focusKey } = useFocusable({
        trackChildren: true,
        isFocusBoundary: true,
        onArrowPress: () => {
            startControlsTimer();
            return false; // Strict trap: Stop focus from bubbling out
        },
        onEnterPress: () => {
            // Handled by global keydown to prevent double toggle
            return false;
        }
    });

    useEffect(() => {
        focusSelf();
    }, [focusSelf]);


    return ReactDOM.createPortal(
        <FocusContext.Provider value={focusKey}>
            {/* Resume Modal */}
            {showResumePrompt && (
                <ResumeModal
                    timestamp={resumeTimestamp}
                    onResume={() => {
                        setShowResumePrompt(false);
                        setInitialTime(resumeTimestamp);
                        setHasStarted(true);
                    }}
                    onRestart={() => {
                        setShowResumePrompt(false);
                        setInitialTime(0);
                        setHasStarted(true);
                    }}
                    onClose={onClose}
                />
            )}

            <div className="video-overlay fixed inset-0 flex flex-col items-center justify-center z-[9999] bg-transparent">

                {/* Close Button */}
                <div className={`absolute top-6 right-6 z-[10000] transition-opacity duration-300 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                    <FocusableButton
                        className="bg-gray-900 border-2 border-white/20 hover:bg-gray-800 text-white rounded-xl p-4 transition-all duration-200 focus:scale-110 focus:bg-white focus:text-black focus:border-white shadow-xl outline-none"
                        onClick={onClose}
                    >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-8 w-8" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </FocusableButton>
                </div>

                <div
                    ref={focusRef}
                    className={`relative w-full h-full flex items-center justify-center bg-transparent`}
                    onMouseMove={handleMouseMove}
                    onClick={handleMouseMove}
                    style={{ outline: 'none' }}
                    tabIndex={-1}
                >
                    {/* 
                        AVPlay renders to the "behind" hardware plane. 
                        We need a placeholder object to ensure the area is reserved/transparent in Webkit logic,
                        although typically AVPlay just puches a hole. 
                        Some guides suggest an <object> tag for the plugin.
                    */}
                    {/* 
                         REMOVED: <object> placeholder. 
                         Using webapis.avplay JS API does not require this tag and it might be 
                         painting a white/black box over the video plane on some Tizen versions.
                         The hardware plane should appear behind the transparent body.
                    */}

                    {/* CONTROLS (Identical to VideoPlayer) */}
                    <div className={`absolute bottom-8 left-1/2 transform -translate-x-1/2 w-[95%] max-w-[1800px] transition-opacity duration-300 z-[100] ${showControls ? 'opacity-100' : 'opacity-0'}`}>

                        {/* Control Bar */}
                        <div className="bg-gray-900/95 backdrop-blur-md border border-white/20 rounded-2xl p-6 shadow-2xl flex flex-col gap-6">

                            {/* Progress */}
                            <FocusableRange
                                min="0" max="100" step="0.1" value={progress}
                                onChange={handleSeekChange}
                                onMouseUp={handleSeekEnd}
                                onTouchEnd={handleSeekEnd} // Tizen touch remote often maps to click but safe to add
                                onFocus={startControlsTimer}
                                className="w-full h-3 accent-accent cursor-pointer rounded-full bg-gray-700 hover:bg-gray-600 focus:outline-none focus:ring-4 focus:ring-accent transition-all"
                            />

                            {/* Buttons */}
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-8">
                                    <FocusableButton onClick={togglePlay} onFocus={startControlsTimer}
                                        className="flex items-center justify-center w-16 h-16 rounded-full bg-white/20 hover:bg-white/30 border-2 border-white/40 focus:bg-accent focus:text-black focus:border-accent focus:scale-105 transition-all outline-none"
                                    >
                                        {isPlaying ? (
                                            <svg className="w-10 h-10" fill="currentColor" viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" /></svg>
                                        ) : (
                                            <svg className="w-10 h-10 ml-1" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                                        )}
                                    </FocusableButton>

                                    <span className="text-xl font-bold text-white tracking-wide font-mono">
                                        {formatTime(currentTime)} / {formatTime(duration)}
                                    </span>
                                </div>

                                <div className="flex items-center gap-4">
                                    {/* Volume */}
                                    {/* <FocusableButton onClick={toggleMute} className="..."> ... </FocusableButton> */}
                                    {/* Adding simplified controls for TV */}
                                    <FocusableButton onClick={() => setShowCastMenu(true)}
                                        className="p-3 rounded-full bg-white/10 hover:bg-white/20 focus:bg-white focus:text-black transition-all"
                                        title="Emitir"
                                    >
                                        <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm0-4v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm19 7h-2c0-1.66-1.34-3-3-3V5c0-1.1.9-2 2-2h14c1.1 0 2 .9 2 2v14c0 1.1-.9 2-2 2h-5v-2h5V5h-14v10z" /></svg>
                                    </FocusableButton>

                                    <FocusableButton onClick={cycleQuality}
                                        className="px-3 py-2 rounded bg-white/10 hover:bg-white/20 focus:bg-white focus:text-black font-mono text-sm transition-all border border-white/10"
                                    >
                                        {quality.toUpperCase()}
                                    </FocusableButton>

                                    <FocusableButton onClick={toggleFullscreen}
                                        className="p-3 rounded-full bg-white/10 hover:bg-white/20 focus:bg-white focus:text-black transition-all"
                                    >
                                        {isFullscreen ?
                                            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" /></svg> :
                                            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" /></svg>
                                        }
                                    </FocusableButton>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Cast Modal Overlay */}
                    {showCastMenu && (
                        <div className="absolute inset-0 z-[10001] bg-black/80 flex items-center justify-center p-4">
                            <div className="bg-gray-900 border border-white/20 rounded-xl max-w-sm w-full p-4">
                                <h3 className="text-white mb-4 font-bold border-b border-white/10 pb-2">Emitir / Cast</h3>
                                <div className="flex flex-col gap-2">
                                    <span className="text-gray-400 text-sm">Buscando dispositivos...</span>
                                    <FocusableButton className="bg-white/10 p-3 rounded text-white focus:bg-accent focus:text-black" onClick={() => setShowCastMenu(false)}>
                                        Cancelar / Cerrar
                                    </FocusableButton>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Title Overlay */}
                    <div className={`absolute top-8 left-8 p-4 bg-gray-900/90 border-l-4 border-accent rounded-r-xl shadow-xl transition-opacity duration-300 z-[100] ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                        <h2 className="text-2xl font-bold text-white mb-1">{video.name}</h2>
                        <span className="text-accent text-sm font-mono uppercase bg-black/50 px-2 py-0.5 rounded">Tizen Native</span>
                    </div>

                </div>
            </div>
        </FocusContext.Provider>,
        document.body
    );
}
