FROM node:22-alpine

WORKDIR /app

# no npm dependencies — copy the app as-is
COPY server.js package.json ./
COPY lib ./lib
COPY public ./public
# data/ is gitignored (runtime DB + session secret). Create the mount points
# instead of COPY-ing a directory that does not exist in a fresh clone.
RUN mkdir -p data uploads

ENV PORT=3000 \
    HOST=0.0.0.0 \
    NODE_ENV=production

EXPOSE 3000

# data/ and uploads/ should be mounted as volumes so content survives redeploys
CMD ["node", "server.js"]
