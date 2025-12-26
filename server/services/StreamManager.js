const path = require('path');

class StreamManager {
    constructor() {
        // Map of filePath -> Set of { id, resource, type }
        // Type can be 'ffmpeg' or 'stream'
        this.activeStreams = new Map();
    }

    /**
     * Register a new stream/process for a file
     * @param {string} filePath - Absolute path to the file
     * @param {object} resource - The FFmpeg command or ReadStream
     * @param {string} type - 'ffmpeg' or 'stream'
     * @returns {string} - The ID of the registered stream
     */
    register(filePath, resource, type = 'stream') {
        if (!this.activeStreams.has(filePath)) {
            this.activeStreams.set(filePath, new Set());
        }

        const id = Math.random().toString(36).substr(2, 9);
        const streamInfo = { id, resource, type, createdAt: Date.now() };

        this.activeStreams.get(filePath).add(streamInfo);

        console.log(`[StreamManager] Registered ${type} for ${path.basename(filePath)} (ID: ${id})`);

        // Auto-cleanup hook if possible (though caller should usually handle this)
        if (type === 'stream' && resource.on) {
            resource.on('close', () => this.unregister(filePath, id));
            resource.on('end', () => this.unregister(filePath, id));
            resource.on('error', () => this.unregister(filePath, id));
        }

        return id;
    }

    /**
     * Unregister a stream (called when stream ends naturally)
     * @param {string} filePath 
     * @param {string} id 
     */
    unregister(filePath, id) {
        if (!this.activeStreams.has(filePath)) return;

        const streams = this.activeStreams.get(filePath);
        for (const s of streams) {
            if (s.id === id) {
                streams.delete(s);
                console.log(`[StreamManager] Unregistered stream for ${path.basename(filePath)} (ID: ${id})`);
                break;
            }
        }

        if (streams.size === 0) {
            this.activeStreams.delete(filePath);
        }
    }

    /**
     * Forcefully terminate all streams for a specific file
     * @param {string} filePath 
     */
    async terminate(filePath) {
        if (!this.activeStreams.has(filePath)) return;

        console.log(`[StreamManager] Terminating all streams for ${path.basename(filePath)}...`);
        const streams = this.activeStreams.get(filePath);

        for (const s of streams) {
            try {
                if (s.type === 'ffmpeg') {
                    // Fluent-ffmpeg command
                    console.log(`[StreamManager] Killing FFmpeg process (ID: ${s.id})`);
                    s.resource.kill('SIGKILL');
                } else if (s.type === 'stream') {
                    // Standard Readable Stream
                    console.log(`[StreamManager] Destroying ReadStream (ID: ${s.id})`);
                    s.resource.destroy();
                }
            } catch (err) {
                console.error(`[StreamManager] Error terminating stream ${s.id}:`, err);
            }
        }

        this.activeStreams.delete(filePath);

        // Small delay to allow OS to release handles
        await new Promise(resolve => setTimeout(resolve, 500));
        console.log(`[StreamManager] Termination complete for ${path.basename(filePath)}`);
    }
}

module.exports = new StreamManager();
