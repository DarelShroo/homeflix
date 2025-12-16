#!/bin/bash
if [ -x "$(command -v docker-compose)" ]; then
  DOCKER_COMPOSE="docker-compose"
elif [ -x "$(command -v docker)" ] && docker compose version > /dev/null 2>&1; then
  DOCKER_COMPOSE="docker compose"
else
  echo 'Error: docker-compose is not installed.' >&2
  exit 1
fi

echo "Starting Homeflix in Production..."
$DOCKER_COMPOSE -f docker-compose.prod.yml up -d
echo "Homeflix is running at https://your-domain.example.com"
