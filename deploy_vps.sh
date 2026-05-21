#!/bin/bash
# Script de despliegue inicial en VPS Linux (Ubuntu/Debian)
set -e

echo "=== Robot Pago Proveedores — Deploy VPS ==="

# 1. Clonar / actualizar repo
if [ -d "robotpagoaproveedores" ]; then
  cd robotpagoaproveedores && git pull
else
  git clone <TU_REPO_URL> robotpagoaproveedores && cd robotpagoaproveedores
fi

# 2. Copiar .env si no existe
if [ ! -f ".env" ]; then
  cp .env.example .env
  echo "IMPORTANTE: Edita .env con tus credenciales antes de continuar."
  echo "  nano .env"
  exit 1
fi

# 3. Crear carpeta de facturas
mkdir -p /var/lib/robot_pagos/facturas

# 4. Construir e iniciar con Docker Compose
docker compose pull
docker compose up -d --build

echo ""
echo "=== Deploy completado ==="
echo "Logs: docker compose logs -f robot"
echo "Estado: docker compose ps"
