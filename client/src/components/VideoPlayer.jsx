import { useState, useRef, useEffect, useCallback } from 'react';
import { CONFIG, TEXTOS_UI } from '../constants';
import ResumeModal from './ResumeModal';

export default function VideoPlayer({ video, token, onClose }) {
    const videoRef = useRef(null);
    const containerRef = useRef(null);
    const isSeekingRef = useRef(false);

    // Playback state
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [serverDuration, setServerDuration] = useState(0); // Authoritative duration from server
    const [streamOffset, setStreamOffset] = useState(0);     // Offset for server-side seeking

    const [volume, setVolume] = useState(1);
    const [isMuted, setIsMuted] = useState(false);
    const [playbackSpeed, setPlaybackSpeed] = useState(1);
    const [quality, setQuality] = useState('auto');
    const [isFullscreen, setIsFullscreen] = useState(false);

    // UI state
    const [showControls, setShowControls] = useState(true);
    const [hideCursor, setHideCursor] = useState(false);
    const [showVolumeSlider, setShowVolumeSlider] = useState(false);
    const [showQualityMenu, setShowQualityMenu] = useState(false);
    const [showSpeedMenu, setShowSpeedMenu] = useState(false);
    const [showCastMenu, setShowCastMenu] = useState(false);
    const [isSearchingDevices, setIsSearchingDevices] = useState(false);
    const [foundDevices, setFoundDevices] = useState([]);
    const [isCasting, setIsCasting] = useState(false);
    const [connectedDevice, setConnectedDevice] = useState(null);

    // Resume state
    const [showResumePrompt, setShowResumePrompt] = useState(false);
    const [resumeTimestamp, setResumeTimestamp] = useState(0);
    const [hasStarted, setHasStarted] = useState(false);

    const controlsTimeoutRef = useRef(null);
    const streamUrl = `${CONFIG.API_BASE}/videos/stream/${encodeURIComponent(video.name)}?token=${token}&startTime=${streamOffset}&quality=${quality}`;

    // Load Cast SDK
    useEffect(() => {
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
                    } catch (e) {
                        console.error("Cast init error", e);
                    }
                }
            };
        }
    }, []);

    // Check for saved progress AND fetch Metadata
    useEffect(() => {
        const initVideo = async () => {
            // 1. Fetch Progress
            try {
                const res = await fetch(`${CONFIG.API_BASE}/videos/progress?itemPath=${encodeURIComponent(video.name)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.timestamp > 10) {
                        setResumeTimestamp(data.timestamp);
                        setShowResumePrompt(true);
                    } else {
                        setHasStarted(true); // Start immediately if no significant progress
                    }
                } else {
                    setHasStarted(true);
                }
            } catch (e) {
                console.error("Progress fetch error", e);
                setHasStarted(true);
            }

            // 2. Fetch Duration Metadata (Critical for MKV/Transcoding)
            try {
                const metaRes = await fetch(`${CONFIG.API_BASE}/videos/metadata/${encodeURIComponent(video.name)}`, {
                    headers: { 'Authorization': `Bearer ${token}` }
                });
                if (metaRes.ok) {
                    const meta = await metaRes.json();
                    console.log("Server Metadata:", meta);
                    if (meta.duration) {
                        setServerDuration(meta.duration);
                        setDuration(meta.duration); // Initialize duration with server truth
                    }
                }
            } catch (e) {
                console.error("Metadata fetch error", e);
            }
        };

        initVideo();
    }, [video.name, token]);

    // Initialize video & Event Listeners
    useEffect(() => {
        if (!hasStarted || !videoRef.current) return;

        const vid = videoRef.current;

        const handleLoadedMetadata = () => {
            // If server duration is known, prioritize it essentially.
            // Some streams report Infinity or 0 initially.
            const vidDuration = vid.duration;
            if (!serverDuration || (!isNaN(vidDuration) && isFinite(vidDuration) && vidDuration > serverDuration)) {
                setDuration(vidDuration);
            }

            // Check if we need to jump to resume point locally OR if we already sought via server
            // If streamOffset > 0, the VIDEO starts at 0 but represents time=streamOffset.
            // If streamOffset == 0 and resumeTimestamp > 0 being applied for the first time:
            if (streamOffset === 0 && resumeTimestamp > 0 && Math.abs(vid.currentTime - resumeTimestamp) > 5) {
                // Try client-side seek first? OR if MKV, maybe we should've set streamOffset initially?
                // For now, let's try standard seek. If it fails or is MKV, user will seek manually and trigger server seek.
                vid.currentTime = resumeTimestamp;
            }

            vid.play().catch(e => console.error("Auto-play failed", e));
        };

        const handleTimeUpdate = () => {
            if (!isSeekingRef.current) {
                // Effective Time = Video Current Time + Stream Start Offset
                const effectiveTime = vid.currentTime + streamOffset;
                setCurrentTime(effectiveTime);

                // Use the best known duration
                const bestDuration = serverDuration || duration || vid.duration;
                if (bestDuration > 0) {
                    // Ensure duration state is possibly updated if video finally reports something valid and larger
                    if (vid.duration > bestDuration && isFinite(vid.duration)) {
                        setDuration(vid.duration);
                    }
                    setProgress((effectiveTime / bestDuration) * 100);
                }
            }
        };

        const handlePlay = () => setIsPlaying(true);
        const handlePause = () => setIsPlaying(false);
        const handleVolumeChange = () => {
            setVolume(vid.volume);
            setIsMuted(vid.muted);
        };
        const handleEnded = () => {
            setIsPlaying(false);
            saveProgress();
        };

        vid.addEventListener('loadedmetadata', handleLoadedMetadata);
        vid.addEventListener('timeupdate', handleTimeUpdate);
        vid.addEventListener('play', handlePlay);
        vid.addEventListener('pause', handlePause);
        vid.addEventListener('volumechange', handleVolumeChange);
        vid.addEventListener('ended', handleEnded);

        return () => {
            vid.removeEventListener('loadedmetadata', handleLoadedMetadata);
            vid.removeEventListener('timeupdate', handleTimeUpdate);
            vid.removeEventListener('play', handlePlay);
            vid.removeEventListener('pause', handlePause);
            vid.removeEventListener('volumechange', handleVolumeChange);
            vid.removeEventListener('ended', handleEnded);
        };
    }, [hasStarted, resumeTimestamp, serverDuration, duration, streamOffset]);

    // Save progress - ACCOUNT FOR OFFSET
    const saveProgress = useCallback(() => {
        if (!videoRef.current) return;
        const current = videoRef.current.currentTime + streamOffset; // Add offset!
        const total = serverDuration || duration || videoRef.current.duration;

        if (current > 5) {
            fetch(`${CONFIG.API_BASE}/videos/progress`, {
                method: 'POST',
                keepalive: true,
                headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${token}` },
                body: JSON.stringify({
                    itemPath: video.name,
                    timestamp: current,
                    totalDuration: total
                })
            }).catch(e => console.error("Save progress failed", e));
        }
    }, [video.name, token, streamOffset, serverDuration, duration]);

    // Periodic save
    useEffect(() => {
        if (!hasStarted || !isPlaying) return;
        const interval = setInterval(() => {
            saveProgress();
        }, 10000);
        return () => clearInterval(interval);
    }, [hasStarted, isPlaying, saveProgress]);

    // Cleanup
    useEffect(() => {
        return () => {
            saveProgress();
            if (controlsTimeoutRef.current) clearTimeout(controlsTimeoutRef.current);
        };
    }, [saveProgress]);

    // Controls timer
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

    // Playback controls
    const togglePlay = useCallback(() => {
        if (!videoRef.current) return;
        if (isPlaying) {
            videoRef.current.pause();
        } else {
            videoRef.current.play();
        }
    }, [isPlaying]);

    const toggleMute = useCallback(() => {
        if (!videoRef.current) return;
        videoRef.current.muted = !videoRef.current.muted;
    }, []);

    const changeVolume = useCallback((delta) => {
        if (!videoRef.current) return;
        const newVolume = Math.max(0, Math.min(1, videoRef.current.volume + delta));
        videoRef.current.volume = newVolume;
        if (newVolume > 0) videoRef.current.muted = false;
    }, []);

    const seek = useCallback((seconds) => {
        // Relative seek (+10s, -10s)
        const bestDuration = serverDuration || duration;
        const currentAbsolute = (videoRef.current?.currentTime || 0) + streamOffset;
        let newTime = Math.max(0, Math.min(bestDuration, currentAbsolute + seconds));

        // Commit seek immediately by changing offset (reloads stream)
        setStreamOffset(newTime);
        // Reset local video time will happen automatically on reload
        setCurrentTime(newTime);
        if (bestDuration > 0) setProgress((newTime / bestDuration) * 100);

        startControlsTimer();
    }, [duration, serverDuration, streamOffset, startControlsTimer]);

    const cycleSpeed = useCallback(() => {
        if (!videoRef.current) return;
        const speeds = [1, 4, 16, 32];
        const currentIndex = speeds.indexOf(playbackSpeed);
        const nextIndex = (currentIndex + 1) % speeds.length;
        const newSpeed = speeds[nextIndex];
        videoRef.current.playbackRate = newSpeed;
        setPlaybackSpeed(newSpeed);
        setShowSpeedMenu(false);
    }, [playbackSpeed]);

    const setSpeed = useCallback((speed) => {
        if (!videoRef.current) return;
        videoRef.current.playbackRate = speed;
        setPlaybackSpeed(speed);
        setShowSpeedMenu(false);
    }, []);

    const toggleFullscreen = useCallback(() => {
        if (!containerRef.current) return;

        const isFullscreen = document.fullscreenElement || document.webkitFullscreenElement;

        if (!isFullscreen) {
            if (containerRef.current.requestFullscreen) {
                containerRef.current.requestFullscreen().then(() => setIsFullscreen(true)).catch(e => console.error(e));
            } else if (videoRef.current && videoRef.current.webkitEnterFullscreen) {
                // iOS Safari
                videoRef.current.webkitEnterFullscreen();
                setIsFullscreen(true);
            }
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen().then(() => setIsFullscreen(false));
            } else if (document.webkitExitFullscreen) {
                document.webkitExitFullscreen();
                setIsFullscreen(false);
            }
        }
    }, []);

    const toggleCastMenu = useCallback(() => {
        setShowCastMenu(prev => !prev);
        setShowSpeedMenu(false);
        setShowQualityMenu(false);

        if (!showCastMenu) {
            setIsSearchingDevices(true);
            setFoundDevices([]);

            // Check for AirPlay
            if (window.WebKitPlaybackTargetAvailabilityEvent && videoRef.current) {
                // Force check
                if (videoRef.current.webkitShowPlaybackTargetPicker) {
                    setFoundDevices(prev => [...prev, { id: 'airplay', name: 'AirPlay / Apple TV' }]);
                }
            }

            // Check for Google Cast
            if (window.chrome && window.chrome.cast && window.chrome.cast.isAvailable) {
                setFoundDevices(prev => [...prev, { id: 'chromecast', name: 'Google Cast Device' }]);
            }

            setTimeout(() => setIsSearchingDevices(false), 1000);
        }
    }, [showCastMenu]);

    const handleDeviceSelect = (device) => {
        setShowCastMenu(false);

        if (device.id === 'airplay' && videoRef.current) {
            if (videoRef.current.webkitShowPlaybackTargetPicker) {
                videoRef.current.webkitShowPlaybackTargetPicker();
            }
        } else if (device.id === 'chromecast') {
            if (window.cast && window.cast.framework) {
                try {
                    cast.framework.CastContext.getInstance().requestSession();
                } catch (e) {
                    console.error("Cast Error", e);
                    alert(TEXTOS_UI.PLAYER.CAST_ERROR);
                }
            } else {
                alert(TEXTOS_UI.PLAYER.CAST_NOT_INIT);
            }
        }
    };



    const disconnectCast = () => {
        setIsCasting(false);
        setConnectedDevice(null);
        setShowCastMenu(false);
    };

    const handleSeekChange = (e) => {
        const val = parseFloat(e.target.value);
        setProgress(val); // Update slider visually only
        startControlsTimer();

        // We can update the text time too for feedback
        const bestDuration = serverDuration || duration;
        if (bestDuration) {
            const previewTime = (val / 100) * bestDuration;
            setCurrentTime(previewTime);
        }
        isSeekingRef.current = true;
    };

    const handleSeekEnd = (e) => {
        isSeekingRef.current = false;
        const val = parseFloat(e.target.value);
        const bestDuration = serverDuration || duration;

        if (bestDuration > 0) {
            const newTime = (val / 100) * bestDuration;
            // TRIGGER SERVER SEEK
            setStreamOffset(newTime);
            // video will reload with startTime=newTime
        }
    };

    const formatTime = (seconds) => {
        if (!seconds || isNaN(seconds)) return "00:00";
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);
        if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    // Keyboard controls
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (!hasStarted) return;

            // Allow native volume keys
            if (['AudioVolumeUp', 'AudioVolumeDown', 'AudioVolumeMute'].includes(e.code)) return;

            const isNavKey = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Escape', 'Backspace', 'Tab'].includes(e.key);

            if (isNavKey) {
                e.preventDefault();
                // startControlsTimer(); // Only show controls if not in modal?
                if (!showCastMenu) startControlsTimer();
            } else {
                return;
            }

            // Exit (if not in modal)
            if ((e.key === 'Escape' || e.key === 'Backspace') && !showCastMenu) {
                saveProgress();
                onClose();
                return;
            }

            // -- MODAL NAVIGATION --
            if (showCastMenu) {
                const modal = document.querySelector('.cast-modal');
                if (!modal) return;
                const buttons = Array.from(modal.querySelectorAll('button'));
                const currentIndex = buttons.indexOf(document.activeElement);

                if (e.key === 'Escape' || e.key === 'Backspace') {
                    setShowCastMenu(false);
                    return;
                }

                if (['ArrowDown', 'ArrowRight'].includes(e.key)) {
                    const next = (currentIndex + 1) % buttons.length;
                    buttons[next].focus();
                } else if (['ArrowUp', 'ArrowLeft'].includes(e.key)) {
                    const prev = (currentIndex - 1 + buttons.length) % buttons.length;
                    buttons[prev].focus();
                } else if (e.key === 'Enter' || e.key === ' ') {
                    if (document.activeElement && typeof document.activeElement.click === 'function') {
                        document.activeElement.click();
                    }
                }
                return;
            }

            // Navigation Logic
            // 1. Identify current element and focusables
            if (!containerRef.current) return;

            const closeBtn = containerRef.current.querySelector(`button[aria-label="${TEXTOS_UI.PLAYER.CLOSE}"]`);
            const slider = containerRef.current.querySelector('input[type="range"]');
            // Bottom buttons (Play, Volume, etc.) - Filter out hidden
            const bottomButtons = Array.from(containerRef.current.querySelectorAll('.player-controls button'))
                .filter(el => el.offsetParent !== null); // Check visibility

            const currentElement = document.activeElement;

            // -- ENTER / SPACE --
            if (e.key === 'Enter' || e.key === ' ') {
                if (currentElement && typeof currentElement.click === 'function') {
                    currentElement.click();
                } else {
                    togglePlay();
                }
                return;
            }

            // -- SPATIAL NAV --

            // Case: Nothing focused -> Focus Play
            if (!containerRef.current.contains(currentElement)) {
                if (bottomButtons.length > 0) bottomButtons[0].focus();
                return;
            }

            // Helper: Find index
            const btnIndex = bottomButtons.indexOf(currentElement);

            if (e.key === 'ArrowUp') {
                if (bottomButtons.includes(currentElement)) {
                    // From Bottom Buttons -> Slider
                    if (slider) slider.focus();
                } else if (currentElement === slider) {
                    // From Slider -> Close
                    if (closeBtn) closeBtn.focus();
                } else if (currentElement === closeBtn) {
                    // From Close -> Loop to bottom? Or stay? Let's loop to bottom buttons
                    if (bottomButtons.length > 0) bottomButtons[bottomButtons.length - 1].focus();
                }
            } else if (e.key === 'ArrowDown') {
                if (currentElement === closeBtn) {
                    // From Close -> Slider
                    if (slider) slider.focus();
                } else if (currentElement === slider) {
                    // From Slider -> Play (or first button)
                    // Try to match horizontal position? Nah, just first button (Play)
                    if (bottomButtons.length > 0) bottomButtons[0].focus();
                } else if (bottomButtons.includes(currentElement)) {
                    // From Bottom -> Close (Loop)
                    if (closeBtn) closeBtn.focus();
                }
            } else if (e.key === 'ArrowRight') {
                if (currentElement === slider) {
                    seek(10);
                } else if (bottomButtons.includes(currentElement)) {
                    const nextIndex = (btnIndex + 1) % bottomButtons.length;
                    bottomButtons[nextIndex].focus();
                } else if (currentElement === closeBtn) {
                    // Maybe go to slider? No, stick to row.
                }
            } else if (e.key === 'ArrowLeft') {
                if (currentElement === slider) {
                    seek(-10);
                } else if (bottomButtons.includes(currentElement)) {
                    const prevIndex = (btnIndex - 1 + bottomButtons.length) % bottomButtons.length;
                    bottomButtons[prevIndex].focus();
                }
            }
        };

        window.addEventListener('keydown', handleKeyDown);

        // Helper to get all focusables
        const getFocusables = () => {
            if (!containerRef.current) return [];
            // Select all buttons and range inputs within the main container
            return Array.from(containerRef.current.querySelectorAll('button, input[type="range"]'));
        };

        const checkAndRestoreFocus = () => {
            if (showCastMenu) {
                const modal = document.querySelector('.cast-modal');
                if (modal && !modal.contains(document.activeElement)) {
                    const firstBtn = modal.querySelector('button');
                    if (firstBtn) firstBtn.focus();
                }
                return;
            }

            if (!containerRef.current) return;

            // If controls exist but focus is not inside the main player container
            if (!containerRef.current.contains(document.activeElement)) {
                // Controls might be hidden, show them
                if (!showControls) {
                    startControlsTimer();
                }

                // Focus Play button preferably, or first element otherwise
                const focusables = getFocusables();
                // Find play button (aria-label contains Reproducir or Pausar)
                const playBtn = focusables.find(el =>
                    el.getAttribute('aria-label')?.includes(TEXTOS_UI.PLAYER.PLAY) ||
                    el.getAttribute('aria-label')?.includes(TEXTOS_UI.PLAYER.PAUSE)
                );

                if (playBtn) playBtn.focus();
                else if (focusables.length > 0) focusables[0].focus();
            }
        };

        // Trap Focus: Force focus back immediately on blur
        const handleFocusOut = (e) => {
            setTimeout(checkAndRestoreFocus, 10);
        };

        const intervalId = setInterval(checkAndRestoreFocus, 500);
        document.addEventListener('focusout', handleFocusOut);

        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            document.removeEventListener('focusout', handleFocusOut);
            clearInterval(intervalId);
        };
    }, [hasStarted, showControls, startControlsTimer, seek, onClose, saveProgress, showCastMenu]);

    return (
        <>
            {/* Resume Modal */}
            {showResumePrompt && (
                <ResumeModal
                    timestamp={resumeTimestamp}
                    onResume={() => {
                        setShowResumePrompt(false);
                        setHasStarted(true);
                    }}
                    onRestart={() => {
                        setShowResumePrompt(false);
                        setResumeTimestamp(0);
                        setHasStarted(true);
                    }}
                    onClose={onClose}
                />
            )}

            {/* Video Player */}
            {!showResumePrompt && (
                <div
                    ref={containerRef}
                    className={`fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center ${hideCursor ? 'cursor-none' : ''}`}
                    onMouseMove={handleMouseMove}
                    onClick={(e) => {
                        handleMouseMove();
                        // Also force focus back if clicked on background
                        const controlsContainer = document.querySelector('.player-controls');
                        if (controlsContainer) {
                            const focusable = controlsContainer.querySelectorAll('button, input[type="range"]');
                            if (focusable.length > 0) focusable[0].focus();
                        }
                    }}
                >
                    {/* Video Element */}
                    <video
                        ref={videoRef}
                        src={streamUrl}
                        className="w-full h-full object-contain"
                        onClick={togglePlay}
                    >
                        {TEXTOS_UI.PLAYER.NO_SUPPORT}
                    </video>

                    {/* Title Overlay */}
                    <div className={`absolute top-8 left-8 p-4 bg-gradient-to-r from-black/90 to-transparent rounded-r-xl transition-opacity duration-300 z-[100] ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                        <h2 className="text-2xl font-bold text-white mb-1">{video.name}</h2>
                        <div className="flex items-center gap-2">
                            <span className="text-accent text-xs font-mono uppercase bg-accent/20 px-2 py-1 rounded border border-accent/30">{quality === 'auto' ? 'AUTO' : quality.toUpperCase()}</span>
                            {playbackSpeed !== 1 && (
                                <span className="text-blue-400 text-xs font-mono uppercase bg-blue-400/20 px-2 py-1 rounded border border-blue-400/30">{playbackSpeed}x</span>
                            )}
                        </div>
                    </div>

                    {/* Close Button */}
                    <button
                        className={`absolute top-6 right-6 z-[10000] bg-black/80 hover:bg-black/90 text-white rounded-full p-3 transition-all duration-200 hover:scale-110 shadow-xl ${showControls ? 'opacity-100' : 'opacity-0'}`}
                        onClick={() => { saveProgress(); onClose(); }}
                        aria-label={TEXTOS_UI.PLAYER.CLOSE}
                    >
                        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M6 18L18 6M6 6l12 12" />
                        </svg>
                    </button>

                    {/* Cast Modal */}
                    {showCastMenu && (
                        <div className="absolute inset-0 z-[10001] bg-black/80 flex items-center justify-center p-4 cast-modal" onClick={() => setShowCastMenu(false)}>
                            <div className="bg-[#1a1a1a] border border-white/10 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden" onClick={e => e.stopPropagation()}>
                                <div className="p-4 border-b border-white/10 flex items-center justify-between">
                                    <h3 className="text-white font-bold text-lg">{TEXTOS_UI.PLAYER.EMITIR}</h3>
                                    <button onClick={() => setShowCastMenu(false)} className="text-white/50 hover:text-white p-2 rounded-full hover:bg-white/10">
                                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                                    </button>
                                </div>
                                <div className="p-2">
                                    {isSearchingDevices ? (
                                        <div className="py-8 flex flex-col items-center justify-center gap-4">
                                            <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
                                            <span className="text-white/70 text-sm animate-pulse">{TEXTOS_UI.PLAYER.BUSCANDO}</span>
                                        </div>
                                    ) : (
                                        <div className="flex flex-col gap-1">
                                            {connectedDevice && (
                                                <div className="mb-2 p-3 bg-accent/10 border border-accent/20 rounded-lg flex items-center justify-between">
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-2 bg-accent/20 rounded-full">
                                                            <svg className="w-5 h-5 text-accent" fill="currentColor" viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v-2H3V5h18v14h-5v2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" /></svg>
                                                        </div>
                                                        <span className="text-accent font-bold text-sm">{connectedDevice.name}</span>
                                                    </div>
                                                    <button onClick={disconnectCast} className="px-3 py-1 text-xs bg-red-500/10 text-red-400 hover:bg-red-500/20 rounded border border-red-500/20 transition-colors">{TEXTOS_UI.PLAYER.DISCONNECT}</button>
                                                </div>
                                            )}
                                            {foundDevices.map(device => (
                                                <button
                                                    key={device.id}
                                                    onClick={() => handleDeviceSelect(device)}
                                                    className="w-full px-4 py-4 text-left hover:bg-white/10 focus:bg-white/20 outline-none rounded-lg transition-all flex items-center gap-4 text-white group"
                                                >
                                                    <svg className="w-6 h-6 text-white/50 group-hover:text-white transition-colors" fill="currentColor" viewBox="0 0 24 24"><path d="M21 3H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h5v-2H3V5h18v14h-5v2h5c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" /></svg>
                                                    <span className="text-base font-medium">{device.name}</span>
                                                </button>
                                            ))}
                                            {foundDevices.length === 0 && !connectedDevice && (
                                                <div className="py-8 text-center text-white/50 text-sm">{TEXTOS_UI.PLAYER.NO_DEVICES}</div>
                                            )}
                                        </div>
                                    )}
                                </div>
                            </div>
                        </div>
                    )}
                    <div className={`absolute bottom-0 left-0 right-0 transition-opacity duration-300 z-[100] ${showControls ? 'opacity-100' : 'opacity-0'}`}>
                        {/* Progress Bar */}
                        <div className="px-6 pb-2">
                            <input
                                type="range"
                                min="0"
                                max="100"
                                step="0.1"
                                value={progress}
                                onChange={handleSeekChange}
                                onMouseUp={handleSeekEnd}
                                onTouchEnd={handleSeekEnd}
                                className="w-full h-2 bg-white/20 rounded-full appearance-none cursor-pointer focus:outline-none focus:ring-4 focus:ring-accent/30 focus:shadow-[0_0_20px_rgba(0,212,255,0.3)] transition-all
                                [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-accent [&::-webkit-slider-thumb]:cursor-pointer 
                                hover:[&::-webkit-slider-thumb]:scale-125 [&::-webkit-slider-thumb]:transition-all 
                                focus:[&::-webkit-slider-thumb]:scale-150 focus:[&::-webkit-slider-thumb]:shadow-[0_0_0_4px_rgba(255,255,255,0.5)]
                                [&::-moz-range-thumb]:w-4 [&::-moz-range-thumb]:h-4 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-accent [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:cursor-pointer 
                                hover:[&::-moz-range-thumb]:scale-125 focus:[&::-moz-range-thumb]:scale-150 focus:[&::-moz-range-thumb]:shadow-[0_0_0_4px_rgba(255,255,255,0.5)]"
                                style={{
                                    background: `linear-gradient(to right, #00d4ff ${progress}%, rgba(255,255,255,0.2) ${progress}%)`
                                }}
                            />
                        </div>

                        {/* Control Bar */}
                        <div className="player-controls bg-gradient-to-t from-black via-black/95 to-transparent px-4 sm:px-6 pb-4 sm:pb-6 pt-2 sm:pt-4">
                            <div className="flex flex-wrap items-center justify-between gap-y-2 gap-x-2 sm:gap-4">
                                {/* Left Controls */}
                                <div className="flex items-center gap-2 sm:gap-4">
                                    {/* Play/Pause */}
                                    <button
                                        onClick={togglePlay}
                                        className="text-white hover:text-accent transition-colors p-1 sm:p-2 hover:scale-110 transform transition-transform"
                                        aria-label={isPlaying ? TEXTOS_UI.PLAYER.PAUSE : TEXTOS_UI.PLAYER.PLAY}
                                    >
                                        {isPlaying ? (
                                            <svg className="w-6 h-6 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M6 4h4v16H6V4zm8 0h4v16h-4V4z" />
                                            </svg>
                                        ) : (
                                            <svg className="w-6 h-6 sm:w-8 sm:h-8" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M8 5v14l11-7z" />
                                            </svg>
                                        )}
                                    </button>

                                    {/* Volume */}
                                    <div
                                        className="flex items-center gap-2 group"
                                        onMouseEnter={() => setShowVolumeSlider(true)}
                                        onMouseLeave={() => setShowVolumeSlider(false)}
                                    >
                                        <button
                                            onClick={toggleMute}
                                            className="text-white hover:text-accent transition-colors p-1 sm:p-2"
                                            aria-label={isMuted ? TEXTOS_UI.PLAYER.UNMUTE : TEXTOS_UI.PLAYER.MUTE}
                                        >
                                            {isMuted || volume === 0 ? (
                                                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="currentColor" viewBox="0 0 24 24">
                                                    <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z" />
                                                    <path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77 0-4.28-2.99-7.86-7-8.77z" />
                                                </svg>
                                            ) : volume < 0.5 ? (
                                                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="currentColor" viewBox="0 0 24 24">
                                                    <path d="M7 9v6h4l5 5V4l-5 5H7z" />
                                                </svg>
                                            ) : (
                                                <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="currentColor" viewBox="0 0 24 24">
                                                    <path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02z" />
                                                </svg>
                                            )}
                                        </button>

                                        {/* Volume Slider - Hidden on very small screens to save space */}
                                        <div className={`hidden sm:block transition-all duration-200 ${showVolumeSlider ? 'w-24 opacity-100' : 'w-0 opacity-0'} overflow-hidden`}>
                                            <input
                                                type="range"
                                                min="0"
                                                max="1"
                                                step="0.01"
                                                value={isMuted ? 0 : volume}
                                                onChange={(e) => {
                                                    if (!videoRef.current) return;
                                                    const val = parseFloat(e.target.value);
                                                    videoRef.current.volume = val;
                                                    if (val > 0) videoRef.current.muted = false;
                                                }}
                                                className="w-full h-1 bg-white/30 rounded-full appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0"
                                            />
                                        </div>
                                    </div>

                                    {/* Time */}
                                    <span className="text-white text-xs sm:text-sm font-mono whitespace-nowrap">
                                        {formatTime(currentTime)} / {formatTime(duration)}
                                    </span>
                                </div>

                                {/* Right Controls */}
                                <div className="flex items-center gap-1 sm:gap-2 ml-auto">
                                    {/* Cast Button */}
                                    <button
                                        onClick={toggleCastMenu}
                                        className={`transition-colors p-1 sm:p-2 ${isCasting ? 'text-accent' : 'text-white/70 hover:text-white'}`}
                                        aria-label={TEXTOS_UI.PLAYER.EMITIR}
                                    >
                                        <svg className="w-5 h-5" fill="currentColor" viewBox="0 0 24 24">
                                            <path d="M1 18v3h3c0-1.66-1.34-3-3-3zm0-4v2c2.76 0 5 2.24 5 5h2c0-3.87-3.13-7-7-7zm18-7H5v1.63c3.96 1.28 7.09 4.41 8.37 8.37H19V7zM1 10v2c4.97 0 9 4.03 9 9h2c0-6.08-4.93-11-11-11zm20-7H3c-1.1 0-2 .9-2 2v3h2V5h18v14h-7v2h7c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2z" />
                                        </svg>
                                    </button>

                                    {/* Speed Control */}
                                    <div className="relative">
                                        <button
                                            onClick={() => setShowSpeedMenu(!showSpeedMenu)}
                                            className="text-white hover:text-accent transition-colors px-2 py-1 text-xs sm:text-sm font-bold rounded bg-white/10 hover:bg-white/20"
                                        >
                                            {playbackSpeed}x
                                        </button>

                                        {showSpeedMenu && (
                                            <div className="absolute bottom-full right-0 mb-2 bg-black/95 rounded-lg shadow-xl border border-white/20 overflow-hidden min-w-[60px] z-[200]">
                                                {[0.5, 0.75, 1, 1.25, 1.5, 2, 4, 16, 32].map(speed => (
                                                    <button
                                                        key={speed}
                                                        onClick={() => setSpeed(speed)}
                                                        className={`block w-full px-3 py-2 text-xs text-left hover:bg-accent hover:text-black transition-colors ${speed === playbackSpeed ? 'bg-accent/20 text-accent' : 'text-white'}`}
                                                    >
                                                        {speed}x
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Quality Selector */}
                                    <div className="relative">
                                        <button
                                            onClick={() => setShowQualityMenu(!showQualityMenu)}
                                            className="text-white hover:text-accent transition-colors px-2 py-1 text-xs sm:text-sm font-bold rounded bg-white/10 hover:bg-white/20"
                                        >
                                            {quality.toUpperCase()}
                                        </button>

                                        {showQualityMenu && (
                                            <div className="absolute bottom-full right-0 mb-2 bg-black/95 rounded-lg shadow-xl border border-white/20 overflow-hidden min-w-[80px] z-[200]">
                                                {['auto', '1080p', '720p', '480p'].map(q => (
                                                    <button
                                                        key={q}
                                                        onClick={() => { setQuality(q); setShowQualityMenu(false); }}
                                                        className={`block w-full px-3 py-2 text-xs text-left hover:bg-accent hover:text-black transition-colors ${q === quality ? 'bg-accent/20 text-accent' : 'text-white'}`}
                                                    >
                                                        {q.toUpperCase()}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Fullscreen */}
                                    <button
                                        onClick={toggleFullscreen}
                                        className="text-white hover:text-accent transition-colors p-1 sm:p-2"
                                        aria-label={isFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa'}
                                    >
                                        {isFullscreen ? (
                                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z" />
                                            </svg>
                                        ) : (
                                            <svg className="w-5 h-5 sm:w-6 sm:h-6" fill="currentColor" viewBox="0 0 24 24">
                                                <path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z" />
                                            </svg>
                                        )}
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
