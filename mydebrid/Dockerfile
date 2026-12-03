FROM node:22-alpine
RUN apk add --no-cache 7zip
WORKDIR /app
COPY server.mjs .
USER node
CMD ["node", "server.mjs"]
