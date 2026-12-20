# juego-miedo (nombre provisional)

Juego de rol de terror para 5–10 jugadores: cada uno usa su celular (mano privada) y una TV muestra la mesa pública con narrador automático. Diseño en [docs/DISENO.md](docs/DISENO.md).

## Estructura
- `server/`: servidor autoritativo Node + TypeScript + Colyseus (puerto 2567).
- `client/`: web (Vite + TS). `index.html` = celular, `tv.html` = TV (puerto 5173).

## Publicado
- Páginas (Vercel): TV `https://juego-miedo.vercel.app/tv.html`, celular por el QR. Publicar: `npx vercel@latest deploy --prod --scope mandrixs-projects` en `client/`.
- Servidor de salas (Render, `render.yaml`): tras un push con cambios en `server/`, pulsar "Manual Deploy" en Render (el repo no está conectado a la cuenta, así que no se actualiza solo). Su dirección va en `client/.env.production`.

## Correr en local
```bash
cd server && npm install && npm run dev
cd client && npm install && npm run dev
```
1. En la PC/TV abrir `http://localhost:5173/tv.html` → muestra código y QR.
2. Celulares en el mismo Wi-Fi escanean el QR (o abren `http://<IP-PC>:5173` y ponen el código).
3. Sin código: `http://<IP-PC>:5173` lista las salas con "Casa abierta" marcada en la TV. Probar la lista: `npm run probar:lista` en `client/`.
4. Si los celulares no conectan: permitir Node en el firewall de Windows (puertos 5173 y 2567).

## Chequeo de tipos
```bash
cd server && npm run typecheck
cd client && npm run typecheck
```
