const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

/**
 * Converts a video file to MP4 (H.264/AAC)
 * @param {string} inputPath - Absolute path to the input file
 * @param {string} [outputPath] - Optional absolute path for output. Defaults to input filename with .mp4 extension.
 * @returns {Promise<string>} - Resolves with the path to the converted file
 */
const convertToMp4 = (inputPath, outputPath) => {
    return new Promise((resolve, reject) => {
        if (!outputPath) {
            const dir = path.dirname(inputPath);
            const name = path.parse(inputPath).name;
            outputPath = path.join(dir, `${name}.mp4`);
        }

        console.log(`Starting conversion: ${inputPath} -> ${outputPath}`);

        ffmpeg(inputPath)
            .output(outputPath)
            .videoCodec('libx264')
            .audioCodec('aac')
            .outputOptions([
                '-preset fast',      // Balance between speed and quality
                '-crf 23',           // Standard quality
                '-movflags +faststart' // Optimize for web streaming
            ])
            .on('end', () => {
                console.log('Conversion finished successfully');
                resolve(outputPath);
            })
            .on('error', (err) => {
                console.error('Conversion error:', err);
                reject(err);
            })
            .run();
    });
};

module.exports = { convertToMp4 };
