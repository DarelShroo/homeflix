const { convertToMp4 } = require('../utils/videoConverter');
const path = require('path');
const fs = require('fs');

const inputFile = process.argv[2];

if (!inputFile) {
    console.error('Usage: node scripts/test-convert.js <path_to_mkv_file>');
    process.exit(1);
}

const absPath = path.resolve(inputFile);

if (!fs.existsSync(absPath)) {
    console.error(`File not found: ${absPath}`);
    process.exit(1);
}

console.log(`Testing conversion for: ${absPath}`);

convertToMp4(absPath)
    .then(outputPath => {
        console.log(`Success! Created: ${outputPath}`);
    })
    .catch(err => {
        console.error('Failed!', err);
    });
