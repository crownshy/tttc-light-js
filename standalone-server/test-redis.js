import Redis from 'ioredis';

const redis = new Redis({
  host: '127.0.0.1',
  port: 6379,
  db: 0,
});

redis.on('ready', async () => {
  console.log('Redis connected');

  console.time('HSET');
  await redis.hset('test:timing', 'field1', 'value1');
  console.timeEnd('HSET');

  console.time('EXPIRE');
  await redis.expire('test:timing', 60);
  console.timeEnd('EXPIRE');

  console.time('RPUSH');
  await redis.rpush('test:queue', 'item1');
  console.timeEnd('RPUSH');

  await redis.del('test:timing', 'test:queue');

  console.log('All operations completed');
  process.exit(0);
});

redis.on('error', (err) => {
  console.error('Redis error:', err);
  process.exit(1);
});
