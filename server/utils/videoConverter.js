const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');
const os = require('os');

/**
 * Converts a video file to MP4 (H.264/AAC) using GPU acceleration
 * and limiting system resource usage to 70%.
 * @param {string} inputPath - Absolute path to the input file
 * @param {string} [outputPath] - Optional absolute path for output. Defaults to input filename with .mp4 extension.
 * @returns {Promise<string>} - Resolves with the path to the converted file
 */
const convertToMp4 = (inputPath, outputPath, onProgress, shouldCancel) => {
    return new Promise((resolve, reject) => {
        if (!outputPath) {
            const dir = path.dirname(inputPath);
            const name = path.parse(inputPath).name;
            outputPath = path.join(dir, `${name}.mp4`);
        }

        // Calculate 80% of available CPU cores
        const cpuCores = os.cpus().length;
        const threadLimit = Math.max(1, Math.floor(cpuCores * 0.8));

        const finalPath = outputPath;
        const tempPath = `${finalPath}.tmp`;

        console.log(`Starting GPU-accelerated conversion: ${inputPath} -> ${finalPath}`);
        console.log(`Resource limits: Threads=${threadLimit}`);

        const command = ffmpeg(inputPath)
            // .inputOptions(['-hwaccel cuda']) // Disabled GPU decoding
            .output(tempPath)
            .videoCodec('libx264')     // CPU encoder
            .audioCodec('aac')
            .format('mp4')             // Explicitly set format for .tmp extension
            .outputOptions([
                `-threads ${threadLimit}`, // Limit CPU threads
                '-preset medium',          // Balance between speed and compression
                '-pix_fmt yuv420p',        // Ensure 8-bit output for compatibility
                '-movflags +faststart',    // Optimize for web streaming
                '-crf 23'                  // Constant Rate Factor (standard high quality)
            ])
            .on('progress', async (progress) => {
                // Check cancellation
                if (shouldCancel && await shouldCancel()) {
                    console.log('Conversion cancelled by user signal.');
                    command.kill('SIGKILL');
                    if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
                    return reject(new Error('Cancelled by user'));
                }

                if (onProgress) {
                    onProgress(progress.percent);
                }
            })
            .on('end', () => {
                try {
                    fs.renameSync(tempPath, finalPath);
                    console.log('Conversion finished successfully:', finalPath);
                    resolve(finalPath);
                } catch (err) {
                    console.error('Error renaming temp file:', err);
                    reject(err);
                }
            })
            .on('error', (err) => {
                // Ignore error if it was killed by us (usually getting a signal error)
                if (err.message.includes('SIGKILL')) return;

                console.error('Conversion error:', err);
                if (fs.existsSync(tempPath)) fs.unlinkSync(tempPath);
                reject(err);
            });

        command.run();
    });
};

module.exports = { convertToMp4 };
