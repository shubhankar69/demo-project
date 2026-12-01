FROM node:22-alpine AS build
WORKDIR /app

COPY package.json tsconfig.json ./
RUN npm install --no-audit --no-fund

COPY src ./src
RUN npx tsc -p tsconfig.json

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3003

COPY --from=build /app/dist ./dist
COPY package.json ./

EXPOSE 3003
CMD ["node", "dist/main.js"]
