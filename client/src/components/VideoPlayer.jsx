import { useState, useRef, useEffect } from 'react';

export default function VideoPlayer({ video, token, onClose }) {
    const videoRef = useRef(null);
    const containerRef = useRef(null);
    const [isPlaying, setIsPlaying] = useState(false);
    const [progress, setProgress] = useState(0);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(0);
    const [showControls, setShowControls] = useState(true);

    const [volume, setVolume] = useState(1);
    const [playbackRate, setPlaybackRate] = useState(1);
    const [isDragging, setIsDragging] = useState(false);
    const [timeOffset, setTimeOffset] = useState(0);

    // Thumbnail State
    const [hoverTime, setHoverTime] = useState(null);
    const [hoverPos, setHoverPos] = useState(0); // in pixels
    const [thumbnailUrl, setThumbnailUrl] = useState(null);
    const [showThumbnail, setShowThumbnail] = useState(false);

    // Auto-hide controls state
    const controlsTimeoutRef = useRef(null);
    const [hideCursor, setHideCursor] = useState(false);

    // Cast State
    const [canCast, setCanCast] = useState(false);
    const isSecure = window.isSecureContext;

    // Fetch accurate duration
    useEffect(() => {
        fetch(`/api/videos/metadata/${encodeURIComponent(video.name)}`, {
            headers: { 'Authorization': `Bearer ${token}` }
        })
            .then(res => {
                if (!res.ok) throw new Error(res.statusText);
                return res.json();
            })
            .then(data => {
                if (data.duration) setDuration(data.duration);
            })
            .catch(err => console.error("Metadata error:", err));
    }, [video.name, token]);

    // Initialize Cast SDK
    useEffect(() => {
        const initCast = () => {
            try {
                const cast = window.cast;
                const chrome = window.chrome;
                if (cast && chrome && cast.framework) {
                    cast.framework.CastContext.getInstance().setOptions({
                        receiverApplicationId: chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
                        autoJoinPolicy: chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED
                    });
                    setCanCast(true);
                }
            } catch (e) {
                console.error("Cast SDK Init Error:", e);
            }
        };

        // Check if already available
        if (window.cast && window.cast.framework) {
            initCast();
        } else {
            // Wait for callback
            window.__onGCastApiAvailable = (isAvailable) => {
                if (isAvailable) initCast();
            };
        }
    }, []);

    // Auto-play and Remote Playback Check
    useEffect(() => {
        if (videoRef.current) {
            videoRef.current.play().catch(e => console.log("Autoplay prevented", e));

            // Check for Remote Playback API (Native fallback)
            if (videoRef.current.remote) {
                videoRef.current.remote.watchAvailability(available => {
                    if (available) setCanCast(true);
                }).catch(() => {
                    // Fallback or ignore
                });
            }
        }
    }, []);

    useEffect(() => {
        startControlsTimer();
    }, [isPlaying]);


    const startControlsTimer = () => {
        clearControlsTimer();
        setShowControls(true);
        setHideCursor(false);

        // Only auto-hide if playing
        if (isPlaying) {
            controlsTimeoutRef.current = setTimeout(() => {
                setShowControls(false);
                setHideCursor(true);
            }, 3000); // 3 seconds
        }
    };

    const clearControlsTimer = () => {
        if (controlsTimeoutRef.current) {
            clearTimeout(controlsTimeoutRef.current);
            controlsTimeoutRef.current = null;
        }
    };

    const handleMouseMove = () => {
        startControlsTimer();
    };

    const togglePlay = () => {
        if (videoRef.current) {
            if (isPlaying) {
                videoRef.current.pause();
                clearControlsTimer(); // Keep controls visible when paused
                setShowControls(true);
                setHideCursor(false);
            } else {
                videoRef.current.play();
                startControlsTimer();
            }
            setIsPlaying(!isPlaying);
        }
    };

    const handleCast = () => {
        // Try Google Cast SDK first
        if (window.cast && window.cast.framework) {
            try {
                const context = window.cast.framework.CastContext.getInstance();
                context.requestSession().then(session => {
                    // Session started, load media
                    const mediaInfo = new window.chrome.cast.media.MediaInfo(
                        new URL(`/api/videos/stream/${encodeURIComponent(video.name)}?token=${token}`, window.location.origin).href,
                        'video/mp4'
                    );
                    const request = new window.chrome.cast.media.LoadRequest(mediaInfo);
                    session.loadMedia(request).then(
                        () => console.log('Cast load success'),
                        (e) => console.error('Cast load error', e)
                    );
                }).catch(e => {
                    if (e !== 'cancel') console.log("Cast session error", e);
                });
                return;
            } catch (e) {
                console.log("Cast SDK error, falling back", e);
            }
        }

        // Fallback to Native Remote Playback
        if (videoRef.current && videoRef.current.remote) {
            videoRef.current.remote.prompt().catch(e => console.log("Cast prompt failed", e));
        }
    };

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            containerRef.current.requestFullscreen().catch(err => {
                console.error(`Error attempting to enable fullscreen: ${err.message}`);
            });
        } else {
            document.exitFullscreen();
        }
    };

    const handleTimeUpdate = () => {
        if (videoRef.current && !isDragging) {
            // Current presentation time is offset + video's current time
            const realTime = timeOffset + videoRef.current.currentTime;
            setCurrentTime(realTime);

            const total = duration || videoRef.current.duration;
            if (total) {
                setProgress((realTime / total) * 100);
            }
        }
    };

    const handleSeekChange = (e) => {
        setIsDragging(true);
        const newProgress = parseFloat(e.target.value);
        setProgress(newProgress);
        const total = duration || videoRef.current.duration;
        if (total) {
            setCurrentTime((newProgress / 100) * total);
        }
    };

    const handleSeekEnd = (e) => {
        setIsDragging(false);
        const newProgress = parseFloat(e.target.value);
        const total = duration || videoRef.current.duration;
        if (total) {
            const newTime = (newProgress / 100) * total;

            // Server-Side Seek Strategy:
            // 1. Update source to start at newTime
            // 2. Set timeOffset to newTime
            // 3. Reset video element time to 0 (since stream starts fresh)

            setTimeOffset(newTime);
            // Force reload by updating src with startTime
            const newSrc = `/api/videos/stream/${encodeURIComponent(video.name)}?token=${token}&startTime=${newTime}`;

            if (videoRef.current) {
                videoRef.current.src = newSrc;
                videoRef.current.load();
                videoRef.current.currentTime = 0; // Stream starts at 0 relative to offset
                videoRef.current.play().then(() => setIsPlaying(true)).catch(e => console.log("Seek play err", e));
            }
        }
    };

    const handleVolumeChange = (e) => {
        const newVol = parseFloat(e.target.value);
        setVolume(newVol);
        if (videoRef.current) {
            videoRef.current.volume = newVol;
        }
    };

    const handleSpeedChange = (rate) => {
        setPlaybackRate(rate);
        if (videoRef.current) {
            videoRef.current.playbackRate = rate;
        }
    };

    const handleSeekMouseMove = (e) => {
        if (!duration) return;
        const rect = e.target.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const percent = offsetX / rect.width;
        const time = percent * duration;

        setHoverTime(time);
        setHoverPos(offsetX);
        setShowThumbnail(true);

        // Fetch thumbnail (debouncing recommended but simple fetch for now)
        const intTime = Math.floor(time);
        if (intTime >= 0) {
            setThumbnailUrl(`/api/videos/thumbnail/${encodeURIComponent(video.name)}?time=${intTime}&token=${token}`);
        }
    };

    const handleSeekMouseLeave = () => {
        setShowThumbnail(false);
    };

    const formatTime = (seconds) => {
        if (!seconds || isNaN(seconds)) return "00:00";
        const h = Math.floor(seconds / 3600);
        const m = Math.floor((seconds % 3600) / 60);
        const s = Math.floor(seconds % 60);

        if (h > 0) return `${h}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
        return `${m}:${s.toString().padStart(2, '0')}`;
    };

    const [quality, setQuality] = useState('auto'); // auto, 1080p, 720p, 480p, 360p

    // ... (rest of state)

    // ... (existing useEffects)

    const changeQuality = (newQuality) => {
        if (newQuality === quality) return;

        setQuality(newQuality);

        // Capture current time to resume
        const resumeTime = videoRef.current ? videoRef.current.currentTime + timeOffset : timeOffset;

        // Update URL will happen in render or here? 
        // Best to force reload logic similar to seek

        if (videoRef.current) {
            // We need to reload with new quality
            // The src attribute in video tag will update on re-render because we use `quality` in it?
            // Let's ensure src includes quality

            // To be safe, we can manually trigger the reload if we don't put quality in the main src prop immediately
            // But putting it in the main src prop is cleaner.

            // Let's update the src construction in the return statement first.
        }
    };

    // ... (rest of functions)

    // Modification to include quality in src
    // src={`/api/videos/stream/${encodeURIComponent(video.name)}?token=${token}&quality=${quality}`}

    // But wait, if we change quality state, the component re-renders, the video src changes.
    // React might just reload the video from 0.
    // We need to restore the time.

    // Let's handle this by listening to 'loadedmetadata' or just setting currentTime after load.

    // Better strategy:
    // When quality changes, we want to start from the EXACT same time.
    // We can use the 'startTime' param in the URL to resume efficiently!

    const handleQualitySelect = (e) => {
        const newQ = e.target.value;
        const currentTimeVal = videoRef.current ? videoRef.current.currentTime + timeOffset : 0;

        setQuality(newQ);
        setTimeOffset(currentTimeVal); // Treat it like a seek
        setIsPlaying(true); // Attempt to auto-play after switch

        // Force immediate update if needed, but React state change should trigger re-render of video tag with new src
    };

    return (
        <div className="video-overlay">
            <button
                className="btn video-close-btn"
                onClick={onClose}
            >
                Close
            </button>

            <div
                ref={containerRef}
                className={`video-container ${hideCursor ? 'hide-cursor' : ''}`}
                onMouseMove={handleMouseMove}
                onClick={handleMouseMove}
                style={{ cursor: hideCursor ? 'none' : 'default' }}
            >
                <video
                    ref={videoRef}
                    src={`/api/videos/stream/${encodeURIComponent(video.name)}?token=${token}&quality=${quality}&startTime=${timeOffset}`}
                    className="video-element"
                    controls={false}
                    autoPlay
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={handleTimeUpdate}
                    onClick={togglePlay}
                />

                {/* Custom Controls Overlay */}
                <div className={`video-controls ${showControls ? 'visible' : ''}`}>
                    <button onClick={togglePlay} className="video-btn-icon">
                        {isPlaying ? '⏸' : '▶'}
                    </button>

                    <span className="video-time">
                        {formatTime(currentTime)} / {formatTime(duration)}
                    </span>

                    {/* Progress Slider Container */}
                    <div className="video-progress-container">
                        {/* Thumbnail Popover */}
                        {showThumbnail && thumbnailUrl && (
                            <div style={{
                                position: 'absolute',
                                bottom: '30px',
                                left: `${hoverPos}px`,
                                transform: 'translateX(-50%)',
                                background: 'black',
                                border: '1px solid #333',
                                borderRadius: '4px',
                                padding: '2px',
                                pointerEvents: 'none',
                                zIndex: 3
                            }}>
                                <img src={thumbnailUrl} alt="preview" style={{ width: '160px', height: '90px', objectFit: 'cover' }} />
                                <div style={{ color: 'white', fontSize: '10px', textAlign: 'center' }}>{formatTime(hoverTime)}</div>
                            </div>
                        )}

                        <input
                            type="range"
                            min="0"
                            max="100"
                            step="0.1"
                            value={progress}
                            onChange={handleSeekChange}
                            onMouseUp={handleSeekEnd}
                            onTouchEnd={handleSeekEnd}
                            onMouseMove={handleSeekMouseMove}
                            onMouseLeave={handleSeekMouseLeave}
                            className="video-slider"
                        />
                    </div>

                    {/* Volume Slider */}
                    <div className="video-volume-container">
                        <span style={{ fontSize: '1.2rem' }}>🔊</span>
                        <input
                            type="range"
                            min="0"
                            max="1"
                            step="0.1"
                            value={volume}
                            onChange={handleVolumeChange}
                            style={{ width: '100%', cursor: 'pointer', height: '5px', accentColor: 'white' }}
                        />
                    </div>

                    {/* Quality Selector */}
                    <div className="video-quality-container">
                        <select
                            value={quality}
                            onChange={handleQualitySelect}
                            className="video-quality-select"
                        >
                            <option value="auto">Auto</option>
                            <option value="1080p">1080p</option>
                            <option value="720p">720p</option>
                            <option value="480p">480p</option>
                            <option value="360p">360p</option>
                        </select>
                    </div>

                    {/* Speed Control */}
                    <div className="video-speed-container">
                        {[1, 4, 8, 16].map(rate => (
                            <button
                                key={rate}
                                onClick={() => handleSpeedChange(rate)}
                                style={{
                                    background: playbackRate === rate ? '#00d4ff' : 'rgba(255,255,255,0.2)',
                                    border: 'none',
                                    borderRadius: '4px',
                                    color: 'white',
                                    fontSize: '0.7rem',
                                    padding: '2px 5px',
                                    cursor: 'pointer'
                                }}
                            >
                                {rate}x
                            </button>
                        ))}
                    </div>

                    <button onClick={toggleFullscreen} className="video-btn-icon">
                        ⛶
                    </button>

                    <button onClick={handleCast} className="video-btn-icon" title="Cast / AirPlay">
                        📡
                    </button>
                </div>

                {/* Secure Context Warning */}
                {!isSecure && (
                    <div style={{
                        position: 'absolute', top: '60px', left: '50%', transform: 'translateX(-50%)',
                        background: 'rgba(255, 100, 100, 0.9)', color: 'white', padding: '10px 20px',
                        borderRadius: '8px', zIndex: 3, textAlign: 'center'
                    }}>
                        ⚠️ Casting requires HTTPS or localhost
                    </div>
                )}

                {/* Status Overlay */}
                <div style={{
                    position: 'absolute', top: '10px', width: '100%', textAlign: 'center',
                    color: '#888', pointerEvents: 'none', opacity: showControls ? 1 : 0, transition: 'opacity 0.3s'
                }}>
                    <small>Quality: {quality === 'auto' ? 'Auto (High)' : quality}</small>
                </div>
            </div>
        </div>
    );
}
