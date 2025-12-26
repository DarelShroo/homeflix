# Solución para Problemas de Carga en Tizen (Emulator/TV)

Estas son las instrucciones y cambios realizados para solucionar el problema donde la aplicación mostraba errores de certificado SSL o una página incorrecta ("SWAG").

## El Problema
Los dispositivos Tizen (especialmente Smart TVs antiguas) tienen problemas con los certificados SSL modernos (Let's Encrypt) y las redirecciones de dominios, causando:
1.  Errores `ERR_CERT_COMMON_NAME_INVALID`.
2.  Pantallas negras o redirecciones incorrectas debido a HSTS (Seguridad estricta de transporte).

## La Solución: Usar IP Local (LAN)
La aplicación ahora apunta al dominio seguro `https://your-domain.example.com/homeflix`, usando HTTPS y nombre de dominio en lugar de la IP local.

### Cambios Realizados

1.  **Backend (Nginx)**:
    - Se mantiene la configuración para `your-domain.example.com` con HTTPS (Let's Encrypt).
    - Asegúrate de que la ruta `/homeflix/` responde correctamente en HTTPS y no fuerza redirecciones que bloqueen la carga.

2.  **App Tizen (`main.js`)**:
    - Se cambió la URL de destino a `https://your-domain.example.com/homeflix/`.

3.  **Permisos Tizen (`config.xml`)**:
    - Se añadió permiso de navegación explícito: `<allow-navigation href="https://your-domain.example.com/*" />`.

## Requisitos para que funcione
- El servidor debe mantener la IP `192.168.1.142` (Recomendado: Configurar IP estática en el router).
- La TV debe estar en la misma red WiFi/Cable que el servidor.
- **Importante**: Se debe reconstruir (Build) y reinstalar la app en la TV después de estos cambios.
