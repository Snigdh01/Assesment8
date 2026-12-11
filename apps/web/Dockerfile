FROM node:22-alpine
WORKDIR /app
COPY package.json next.config.mjs tailwind.config.js postcss.config.js tsconfig.json ./
RUN npm install --no-audit --no-fund
COPY src ./src
RUN npm run build && addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser
EXPOSE 3000
CMD ["npm", "start"]
