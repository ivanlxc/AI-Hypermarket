## Stage 1 — build React app
FROM node:18-alpine AS builder

WORKDIR /app

COPY package*.json ./
COPY public/ ./public/
COPY src/ ./src/
RUN npm install

# Use relative /api path so nginx can reverse-proxy to backend
ENV REACT_APP_API_URL=/api
RUN npm run build

## Stage 2 — serve with nginx
FROM nginx:alpine

# Remove default nginx config
RUN rm /etc/nginx/conf.d/default.conf

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /app/build /usr/share/nginx/html

EXPOSE 3000

CMD ["nginx", "-g", "daemon off;"]
