FROM python:3.11-slim

WORKDIR /app

# Dependencias del sistema para pdfplumber y lxml
RUN apt-get update && apt-get install -y --no-install-recommends \
    libxml2-dev libxslt-dev gcc \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .

RUN mkdir -p /app/facturas

# Por defecto corre en modo daemon (loop cada 15 min)
CMD ["python", "main.py", "--daemon"]
