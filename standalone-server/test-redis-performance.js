#!/usr/bin/env node
/**
 * Test Redis performance to diagnose slowness
 */

import Redis from 'ioredis';

const redis = new Redis({
  host: '127.0.0.1',
  port: 6379,
  db: 0,
});

async function testPerformance() {
  console.log('Testing Redis performance...\n');

  // Test 1: Simple GET
  const key = 'standalone:job:result:a8135543-5550-44ff-a61e-af320d30d8f5';

  console.log('Test 1: GET operation');
  const start1 = Date.now();
  const data = await redis.get(key);
  const duration1 = Date.now() - start1;
  console.log(`  Duration: ${duration1}ms`);
  console.log(`  Data size: ${data ? data.length : 0} bytes\n`);

  // Test 2: HGETALL operation
  const hashKey = 'standalone:job:a8135543-5550-44ff-a61e-af320d30d8f5';

  console.log('Test 2: HGETALL operation');
  const start2 = Date.now();
  const hashData = await redis.hgetall(hashKey);
  const duration2 = Date.now() - start2;
  console.log(`  Duration: ${duration2}ms`);
  console.log(`  Fields: ${Object.keys(hashData).length}\n`);

  // Test 3: Multiple operations
  console.log('Test 3: 10 consecutive GET operations');
  const start3 = Date.now();
  for (let i = 0; i < 10; i++) {
    await redis.get(key);
  }
  const duration3 = Date.now() - start3;
  console.log(`  Total duration: ${duration3}ms`);
  console.log(`  Average per operation: ${duration3 / 10}ms\n`);

  await redis.quit();
}

testPerformance().catch(console.error);
