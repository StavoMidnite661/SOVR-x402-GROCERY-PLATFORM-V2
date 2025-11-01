#!/bin/bash

set -e

echo "🚀 Starting Transaction Processing Service..."

# Wait for dependencies
echo "⏳ Waiting for database..."
until nc -z postgres 5432; do
  sleep 1
done
echo "✅ Database is ready!"

echo "⏳ Waiting for Redis..."
until nc -z redis 6379; do
  sleep 1
done
echo "✅ Redis is ready!"

echo "⏳ Waiting for RabbitMQ..."
until nc -z rabbitmq 5672; do
  sleep 1
done
echo "✅ RabbitMQ is ready!"

# Run database migrations
echo "🔄 Running database migrations..."
npm run migrate up

# Start the application
echo "🌟 Starting application..."
exec "$@"
