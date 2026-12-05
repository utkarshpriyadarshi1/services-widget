# ServicePulse Backend Container (Zero-dependency Node.js runtime)
FROM node:22-alpine

WORKDIR /app

ENV NODE_ENV=production \
    PORT=3000 \
    HOST=0.0.0.0 \
    SERVICEPULSE_MODE=docker \
    SERVICEPULSE_TIER=pro

# Copy only runtime files needed by the backend (no Electron binary needed)
COPY package.json server.js health-metrics.js tiers.js ./

# Run as non-root user
RUN chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/healthz').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
