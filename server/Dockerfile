FROM node:18-alpine

# NVIDIA Container Toolkit environment variables
ENV NVIDIA_VISIBLE_DEVICES all
ENV NVIDIA_DRIVER_CAPABILITIES compute,video,utility

WORKDIR /app

# Install system dependencies
# python3/make/g++ possibly needed for some native node modules (e.g. sqlite3 context, bcrypt)
RUN apk add --no-cache ffmpeg python3 make g++

COPY package*.json ./

RUN npm ci --only=production

COPY . .

# Ensure media directory exists
RUN mkdir -p media

EXPOSE 3001

CMD ["npm", "run", "start"]
