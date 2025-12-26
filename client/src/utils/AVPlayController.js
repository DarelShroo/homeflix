/**
 * AVPlayController
 * Wrapper for Samsung Tizen webapis.avplay
 */

const AVPlayController = {
    avplay: null,
    isPlaying: false,
    duration: 0,
    currentTime: 0,

    init: function () {
        if (window.webapis && window.webapis.avplay) {
            this.avplay = window.webapis.avplay;
            return true;
        }
        console.error("AVPlay not supported");
        return false;
    },

    open: function (url) {
        if (!this.avplay) return;
        try {
            this.avplay.open(url);
            // Dynamic resolution for 4K/8K TVs
            const width = window.screen.width;
            const height = window.screen.height;
            this.avplay.setDisplayRect(0, 0, width, height);
            this.avplay.setDisplayMethod('PLAYER_DISPLAY_MODE_FULL_SCREEN'); // More reliable for hole punch
            console.log(`AVPlay opened: ${url} [${width}x${height}]`);
        } catch (e) {
            console.error("AVPlay Open Error:", e);
        }
    },

    prepareAsync: function (callbacks) {
        if (!this.avplay) return;

        const listener = {
            onbufferingstart: () => {
                console.log("Buffering start");
                if (callbacks.onBufferingStart) callbacks.onBufferingStart();
            },
            onbufferingprogress: (percent) => {
                console.log("Buffering progress:", percent);
            },
            onbufferingcomplete: () => {
                console.log("Buffering complete");
                if (callbacks.onBufferingComplete) callbacks.onBufferingComplete();
            },
            onstreamcompleted: () => {
                console.log("Stream completed");
                if (callbacks.onEnded) callbacks.onEnded();
            },
            oncurrentplaytime: (currentTime) => {
                this.currentTime = currentTime / 1000; // MS to Seconds
                if (callbacks.onTimeUpdate) callbacks.onTimeUpdate(this.currentTime);
            },
            onerror: (eventType) => {
                console.error("AVPlay Error:", eventType);
                if (callbacks.onError) callbacks.onError(eventType);
            },
            // Needed for duration
            ondrmevent: (drmEvent, drmData) => { },
            onstreaminfo: () => { }
        };

        try {
            this.avplay.setListener(listener);
            this.avplay.prepareAsync(() => {
                this.duration = this.avplay.getDuration() / 1000;
                console.log("AVPlay prepared. Duration:", this.duration);
                if (callbacks.onPrepared) callbacks.onPrepared(this.duration);
            }, (e) => {
                console.error("PrepareAsync Error:", e);
            });
        } catch (e) {
            console.error("SetListener/Prepare Error:", e);
        }
    },

    play: function () {
        if (!this.avplay) return;
        try {
            this.avplay.play();
            this.isPlaying = true;
        } catch (e) {
            console.error("Play Error:", e);
        }
    },

    pause: function () {
        if (!this.avplay) return;
        try {
            this.avplay.pause();
            this.isPlaying = false;
        } catch (e) {
            console.error("Pause Error:", e);
        }
    },

    stop: function () {
        if (!this.avplay) return;
        try {
            this.avplay.stop();
            this.isPlaying = false;
        } catch (e) {
            console.error("Stop Error:", e);
        }
    },

    seekTo: function (milliseconds) {
        if (!this.avplay) return;
        try {
            // successCallback, errorCallback required
            this.avplay.seekTo(milliseconds, () => {
                console.log("Seek success");
            }, (e) => {
                console.error("Seek error:", e);
            });
        } catch (e) {
            console.error("Seek Exception:", e);
        }
    },

    setSpeed: function (rate) {
        if (!this.avplay) return;
        try {
            this.avplay.setSpeed(rate);
        } catch (e) {
            console.error("SetSpeed Error:", e);
        }
    },

    close: function () {
        if (!this.avplay) return;
        try {
            this.avplay.close();
        } catch (e) {
            console.error("Close Error:", e);
        }
    },

    getCurrentTime: function () {
        if (!this.avplay) return 0;
        try {
            return this.avplay.getCurrentTime() / 1000;
        } catch (e) { return 0; }
    }
};

export default AVPlayController;
