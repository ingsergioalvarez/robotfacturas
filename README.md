# Robot Pago a Proveedores (MX)

Automatización de recepción, validación y flujo de pago de facturas de proveedores (CFDI).

## Stack

- **Backend:** Node.js + Express + MySQL
- **Frontend:** React + Vite + Tailwind
- **IA:** Python FastAPI (extracción de PDF)
- **Despliegue futuro:** Docker en Linux (`docker-compose.yml`)

## Desarrollo local (Windows)

Ver guía completa: **[DESARROLLO_LOCAL.md](./DESARROLLO_LOCAL.md)**

```powershell
# Backend
cd backend
copy .env.example .env   # editar credenciales
npm install
npm run dev

# Frontend (otra terminal)
cd frontend
npm install
npm run dev
```

- Frontend: http://localhost:5173  
- Backend: http://localhost:3001  

## Configuración

Copia los archivos `.env.example` a `.env` en cada servicio. **No subas `.env` a Git** (ya están en `.gitignore`).

## Base de datos

```powershell
# Desde la raíz, con MySQL local
mysql -u root -p < models\schema.sql
```

## Repositorio

https://github.com/ingsergioalvarez/robotfacturas
