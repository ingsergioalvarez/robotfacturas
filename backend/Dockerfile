FROM node:22-slim
WORKDIR /app
RUN mkdir -p /app/facturas
COPY package.json .
RUN npm install --omit=dev
COPY src ./src
EXPOSE 3001
CMD ["node", "src/index.js"]
