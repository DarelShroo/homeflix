const Redis = require('ioredis');
const redis = new Redis({ host: 'redis', port: 6379 });

async function findError() {
    const keys = await redis.keys('task:*');
    for (const key of keys) {
        const data = await redis.get(key);
        if (data) {
            const parsed = JSON.parse(data);
            console.log(`Task: ${key} | File: ${parsed.filename} | Status: ${parsed.status}`);
            if (parsed.error) console.log(`   Error: ${parsed.error}`);
        }
    }
    redis.disconnect();
}

findError();
