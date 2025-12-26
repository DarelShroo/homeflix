#!/bin/bash
# Rebuild, Stop, and Start script

echo "🔄 Rebuilding Docker images..."
docker compose build

echo "🛑 Stopping services..."
./stop.sh

echo "🚀 Starting services..."
./start.sh
