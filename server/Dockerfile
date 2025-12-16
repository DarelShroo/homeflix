FROM node:18-slim

WORKDIR /app

COPY package*.json ./

RUN apt-get update && apt-get install -y ffmpeg

RUN npm install

COPY . .

# Ensure media directory exists (volume mount point)
RUN mkdir -p media

EXPOSE 3001

CMD ["npm", "run", "start"]
