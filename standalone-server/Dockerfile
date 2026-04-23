# Multi-stage Dockerfile for standalone-server
# Builds common, pipeline-worker, and standalone-server packages

# Stage 1: Build
FROM node:22-alpine AS builder

# Install pnpm
RUN npm install -g pnpm@9

# Set working directory
WORKDIR /app

# Copy workspace configuration
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./

# Copy package.json files for all required packages
COPY common/package.json ./common/
COPY pipeline-worker/package.json ./pipeline-worker/
COPY standalone-server/package.json ./standalone-server/

# Install dependencies
RUN pnpm install --frozen-lockfile

# Copy source files
COPY common ./common
COPY pipeline-worker ./pipeline-worker
COPY standalone-server ./standalone-server

# Build packages in dependency order
RUN pnpm --filter=tttc-common run build
RUN pnpm --filter=pipeline-worker run build
RUN pnpm --filter=standalone-server run build

# Stage 2: Production
FROM node:22-alpine AS production

# Install pnpm
RUN npm install -g pnpm@9

# Create app directory
WORKDIR /app

# Copy workspace configuration
COPY pnpm-workspace.yaml package.json pnpm-lock.yaml tsconfig.base.json ./

# Copy package.json files
COPY common/package.json ./common/
COPY pipeline-worker/package.json ./pipeline-worker/
COPY standalone-server/package.json ./standalone-server/

# Install production dependencies only
# Use --ignore-scripts to skip prepare script (which tries to run husky)
RUN pnpm install --frozen-lockfile --prod --ignore-scripts

# Copy built artifacts from builder stage
COPY --from=builder /app/common/dist ./common/dist
COPY --from=builder /app/pipeline-worker/dist ./pipeline-worker/dist
COPY --from=builder /app/standalone-server/dist ./standalone-server/dist

# Copy any necessary runtime files
COPY common/package.json ./common/
COPY pipeline-worker/package.json ./pipeline-worker/
COPY standalone-server/package.json ./standalone-server/

# Create non-root user
RUN addgroup -g 1001 -S nodejs && \
    adduser -S nodejs -u 1001

# Change ownership
RUN chown -R nodejs:nodejs /app

# Switch to non-root user
USER nodejs

# Expose port
EXPOSE 8082

# Set working directory to standalone-server
WORKDIR /app/standalone-server

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:8082/api/v1/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Start the server
CMD ["node", "dist/index.js"]
