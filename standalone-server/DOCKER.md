# Docker Setup for Standalone Server

## Development Mode

Development mode runs TypeScript directly with tsx for hot reloading and easier debugging.

### Quick Start

```bash
# 1. Copy environment variables
cp .env.example .env
# Edit .env with your API keys

# 2. Build and run
docker-compose -f docker-compose.dev.yml up --build

# 3. Server will be available at http://localhost:3001
```

### Features

- **Hot reloading**: Source code changes are reflected immediately
- **TypeScript support**: No build step needed, runs .ts files directly
- **Volume mounts**: Local code changes sync to container
- **Redis included**: Managed Redis instance for job storage

### Commands

```bash
# Start services
docker-compose -f docker-compose.dev.yml up

# Build and start
docker-compose -f docker-compose.dev.yml up --build

# Run in background
docker-compose -f docker-compose.dev.yml up -d

# View logs
docker-compose -f docker-compose.dev.yml logs -f standalone-server

# Stop services
docker-compose -f docker-compose.dev.yml down

# Stop and remove volumes
docker-compose -f docker-compose.dev.yml down -v
```

### Accessing Redis

Redis is available at `localhost:6379` from your host machine:

```bash
# Connect to Redis CLI
docker-compose -f docker-compose.dev.yml exec redis redis-cli

# View all keys
docker-compose -f docker-compose.dev.yml exec redis redis-cli KEYS "*"
```

## Production Mode

Production mode builds optimized JavaScript and runs with Node.js.

### Quick Start

```bash
# 1. Copy environment variables
cp .env.example .env
# Edit .env with your API keys

# 2. Build and run
docker-compose up --build

# 3. Server will be available at http://localhost:3001
```

### Building Image Separately

```bash
# Build the image
docker build -f Dockerfile -t standalone-server:latest ..

# Run the container
docker run -p 3001:3001 --env-file .env standalone-server:latest
```

## Environment Variables

See `.env.example` for all available configuration options.

**Required variables:**
- `ANTHROPIC_API_KEY` or `OPENAI_API_KEY` (at least one)
- `REDIS_HOST` (automatically set in docker-compose)

**Important for Docker:**
- `PORT`: Server port (default: 3001)
- `REDIS_HOST`: Set to `redis` when using docker-compose
- `REDIS_PORT`: Default 6379
- `NODE_ENV`: `development` or `production`

## Troubleshooting

### Port already in use
```bash
# Find what's using port 3001
lsof -i :3001

# Or kill it
fuser -k 3001/tcp
```

### Redis connection issues
```bash
# Check Redis is running
docker-compose -f docker-compose.dev.yml ps

# View Redis logs
docker-compose -f docker-compose.dev.yml logs redis
```

### Container won't start
```bash
# View container logs
docker-compose -f docker-compose.dev.yml logs standalone-server

# Check environment variables
docker-compose -f docker-compose.dev.yml exec standalone-server env
```
