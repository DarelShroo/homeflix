const fs = require('fs-extra');
const path = require('path');
const { MENSAJES_ERROR } = require('../constants');

class ChunkManager {
    constructor(tempDir) {
        this.tempDir = tempDir || path.join(__dirname, '../../temp_uploads');
        fs.ensureDirSync(this.tempDir);
    }

    getChunkDir(uploadId) {
        return path.join(this.tempDir, uploadId);
    }

    async init(uploadId) {
        const chunkDir = this.getChunkDir(uploadId);
        await fs.ensureDir(chunkDir);
    }

    async writeChunk(uploadId, chunkIndex, buffer) {
        const chunkDir = this.getChunkDir(uploadId);

        if (!await fs.pathExists(chunkDir)) {
            throw new Error(MENSAJES_ERROR.SUBIDAS.SESION_EXPIRADA || 'Upload session expired');
        }
        const chunkPath = path.join(chunkDir, `part-${chunkIndex}`);
        await fs.writeFile(chunkPath, buffer);
        return chunkPath;
    }

    async getWrittenChunks(uploadId) {
        const chunkDir = this.getChunkDir(uploadId);
        if (!await fs.pathExists(chunkDir)) return [];
        const files = await fs.readdir(chunkDir);
        // helper to extract index from "part-X"
        return files
            .filter(f => f.startsWith('part-'))
            .map(f => parseInt(f.split('-')[1]))
            .sort((a, b) => a - b);
    }

    async assemble(uploadId, totalChunks, destinationPath) {
        const chunkDir = this.getChunkDir(uploadId);
        const writtenChunks = await this.getWrittenChunks(uploadId);

        if (writtenChunks.length !== totalChunks) {
            throw new Error(`Incomplete upload. Expected ${totalChunks}, got ${writtenChunks.length}`);
        }

        // Ensure destination dir exists
        await fs.ensureDir(path.dirname(destinationPath));

        // Create write stream
        const writeStream = fs.createWriteStream(destinationPath);

        for (let i = 0; i < totalChunks; i++) {
            const chunkPath = path.join(chunkDir, `part-${i}`);
            const data = await fs.readFile(chunkPath);
            writeStream.write(data);
        }

        writeStream.end();

        return new Promise((resolve, reject) => {
            writeStream.on('finish', async () => {
                await this.clean(uploadId);
                resolve(destinationPath);
            });
            writeStream.on('error', reject);
        });
    }

    async clean(uploadId) {
        const chunkDir = this.getChunkDir(uploadId);
        await fs.remove(chunkDir);
    }
}

module.exports = new ChunkManager();
