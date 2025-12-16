# Homeflix - Servicio de Streaming Personal

Homeflix es una aplicación de streaming personal diseñada para servir tu biblioteca de videos local a dispositivos en tu red con una interfaz premium estilo Netflix.

## 🚀 Tecnologías Usadas

### Frontend
- **React (Vite)**: Framework de UI rápido y moderno.
- **Vanilla CSS**: Sistema de diseño "Glassmorphism" personalizado con animaciones y maquetación responsiva.
- **Nginx**: Servidor web de grado producción para servir el frontend estático y hacer proxy de las peticiones a la API.
- **Docker**: Contenerización para un despliegue consistente.

### Backend
- **Node.js (Express)**: API REST que maneja la autenticación, escaneo de archivos y streaming.
- **SQLite**: Base de datos ligera y sin servidor para almacenar credenciales de usuario y metadatos de videos.
- **Sequelize**: ORM para interacciones seguras y organizadas con la base de datos.
- **Seguridad**: Hashing de contraseñas con `bcrypt` y protección de rutas con JWT.
- **Gestión de Archivos**: Sistema de subida de archivos y creación de carpetas integrado.

## 📋 Prerrequisitos
- **Docker** y **Docker Compose** instalados en tu máquina.
- O **Node.js** (v18+) si se ejecuta manualmente.

## 🛠️ Instalación y Uso

### Método 1: Docker (Recomendado)
1. Coloca tus archivos de video (`.mp4`, `.mkv`, etc.) en la carpeta `media/` en la raíz del proyecto.
2. Ejecuta la aplicación:
   ```bash
   docker compose up --build -d
   ```
3. Abre tu navegador y ve a `http://localhost`.

### Volúmenes Docker
- El código del servidor y cliente está montado como volúmenes para permitir cambios en caliente (hot-reloading) en entornos de desarrollo compatibles.
- La carpeta `media/` persiste en tu máquina local.
- La base de datos `database.sqlite` persiste en `./server/database.sqlite`.

## 🔐 Credenciales por Defecto
- **Usuario**: `admin`
- **Contraseña**: definida en la variable de entorno `DEFAULT_ADMIN_PASSWORD` (Se hashea automáticamente al primer inicio).

*Nota: La primera vez que el servidor se ejecuta, creará la base de datos SQLite y este usuario administrador.*

## 📂 Funcionalidades Principales
- **Streaming Adaptativo**: Reproducción fluida con soporte para búsqueda (seeking).
- **Gestor de Archivos**: Interfaz web para navegar por carpetas, crear nuevos directorios y subir videos directamente desde el navegador.
- **Interfaz Premium**: Diseño oscuro moderno con efectos de vidrio.
