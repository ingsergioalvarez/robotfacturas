# Desarrollo local en Windows

Este proyecto está configurado para ejecutarse **sin Docker** en tu PC con Windows.  
El despliegue con Docker en Linux se hará más adelante (`docker-compose.yml`).

## Requisitos

| Herramienta | Versión sugerida | Uso |
|-------------|------------------|-----|
| Node.js | 20+ (tienes v24) | Backend y frontend |
| MySQL | 8.x (servicio **MySQL96** u otro) | Base de datos |
| Python | 3.11+ | Servicio de IA (PDF) |
| npm | incluido con Node | Dependencias |

## 1. Base de datos MySQL

1. Asegúrate de que el servicio MySQL esté **Running** (Servicios de Windows).
2. Crea la base si aún no existe:

```powershell
mysql -u root -p < models\schema.sql
```

O abre `models/schema.sql` en MySQL Workbench y ejecútalo.

3. Copia la configuración del backend:

```powershell
cd backend
copy .env.example .env
```

4. Edita `backend/.env` con tu usuario y contraseña de MySQL. Valores típicos en local:

```env
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=tu_password
```

**No uses** `DB_HOST=mysql` en Windows; ese nombre solo existe dentro de Docker.

## 2. Backend (Node.js)

```powershell
cd backend
npm install
npm run dev
```

Debe mostrar: `Backend en http://0.0.0.0:3001`

- API: http://localhost:3001/health  
- Los adjuntos se guardan en `backend/facturas/`

## 3. Frontend (React + Vite)

En **otra terminal**:

```powershell
cd frontend
npm install
npm run dev
```

Abre: http://localhost:5173  

El proxy de Vite envía `/api` al backend en el puerto 3001.

## 4. Servicio de IA (opcional, para PDFs)

Solo necesario si procesas facturas en PDF sin XML. En **otra terminal**:

```powershell
cd ai-service
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Edita .env con tu ANTHROPIC_API_KEY (u otro proveedor)
uvicorn main:app --reload --port 8000
```

En `backend/.env` debe estar:

```env
AI_SERVICE_URL=http://localhost:8000
```

## Script rápido (opcional)

Desde la raíz del proyecto:

```powershell
.\scripts\iniciar-local.ps1
```

Abre ventanas separadas para backend y frontend (no inicia MySQL ni el servicio de IA).

## Resumen de puertos (local)

| Servicio | URL |
|----------|-----|
| Frontend | http://localhost:5173 |
| Backend | http://localhost:3001 |
| MySQL | localhost:3306 |
| IA (Python) | http://localhost:8000 |

## Cuando subas a Linux con Docker

1. Usa `docker-compose.yml` en el servidor.
2. En `backend/.env` del contenedor:
   - `DB_HOST=mysql`
   - `AI_SERVICE_URL=http://ai-service:8000`
   - `ATTACHMENTS_PATH=/app/facturas`
3. No copies el `.env` de Windows tal cual; crea uno para producción.
