const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');

dotenv.config();

// Parse MEDIA_PATH from env or use default
let defaults = [path.join(__dirname, '../media')];
if (fs.existsSync('/media/psych/flix')) {
    defaults.push('/media/psych/flix');
}
const rawPaths = process.env.MEDIA_PATH ? process.env.MEDIA_PATH.split(',') : defaults;

// Normalize and filter valid paths
const ALL_PATHS = rawPaths.map((p, index) => {
    const cleanPath = p.trim();
    const resolvedPath = path.isAbsolute(cleanPath) ? cleanPath : path.join(__dirname, '..', cleanPath);

    // Use basename for friendly name, falling back to 'Principal' for the first one if it's default
    let name = path.basename(resolvedPath);
    if (index === 0 && name === 'media') name = 'Principal';

    return {
        id: `storage-${index}`,
        name: name,
        path: resolvedPath
    };
});

// Filter out inaccessible paths (e.g., stale mounts)
const MEDIA_PATHS = ALL_PATHS.filter(mp => {
    try {
        console.log(`Checking path: ${mp.path}`);
        if (!fs.existsSync(mp.path)) {
            fs.mkdirSync(mp.path, { recursive: true });
            console.log(`Created media directory: ${mp.path}`);
        }
        return true;
    } catch (err) {
        console.error(`Skipping inaccessible media directory ${mp.path}:`, err.message);
        return false;
    }
});

console.log('FINAL MEDIA PATHS:', JSON.stringify(MEDIA_PATHS, null, 2));

// Fallback if no paths are accessible
if (MEDIA_PATHS.length === 0) {
    const defaultPath = path.join(__dirname, '../media');
    if (!fs.existsSync(defaultPath)) fs.mkdirSync(defaultPath, { recursive: true });
    MEDIA_PATHS.push({
        id: 'storage-default',
        name: 'Principal',
        path: defaultPath
    });
}

/**
 * Resolves a virtual path (e.g., "Principal/Movies/avatar.mp4") to an absolute system path.
 * Returns null if path is invalid or tries to escape root.
 */
function resolveVirtualPath(virtualPath) {
    if (!virtualPath) return { absolutePath: MEDIA_PATHS[0].path, root: MEDIA_PATHS[0] }; // Default to first root if empty? Or should we show root list?
    // Actually, for the new logic:
    // If virtualPath is empty -> client should treat this as "List Roots"
    // If virtualPath is "Principal" -> mapped to MEDIA_PATHS[0].path

    // Remove leading slash/backslash and trim
    const cleanVirtual = virtualPath.replace(/^[\/\\]+/, '').trim();
    const parts = cleanVirtual.split(path.sep);
    const rootName = parts[0]; // e.g., "Principal" or "Almacenamiento 2"

    // Find the matching root
    const root = MEDIA_PATHS.find(mp => mp.name === rootName);

    if (!root) {
        // Maybe it's a legacy path request directly inside the first root?
        // To be safe and backward compatible during transition:
        // return null; 
        // For now, let's enforce strict virtual roots
        return null;
    }

    // The rest of the path
    const relativePart = parts.slice(1).join(path.sep);
    const safeRelative = relativePart.replace(/^(\.\.[\/\\])+/, ''); // basic sanitization

    const absolutePath = path.join(root.path, safeRelative);

    // Security check: ensure absolutePath is still inside root.path
    if (!absolutePath.startsWith(root.path)) {
        return null;
    }

    return {
        absolutePath,
        root,
        relativePath: safeRelative
    };
}

/**
 * Get the virtual path for a given absolute system path
 */
function getVirtualPath(absolutePath) {
    for (const mp of MEDIA_PATHS) {
        if (absolutePath.startsWith(mp.path)) {
            const rel = path.relative(mp.path, absolutePath);
            return path.join(mp.name, rel);
        }
    }
    return null;
}

module.exports = {
    MEDIA_PATHS,
    resolveVirtualPath,
    getVirtualPath
};
