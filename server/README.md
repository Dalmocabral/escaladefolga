# Servidor SQLite (Migração para Servidor da Empresa)

Este diretório contém a API REST em Node.js + **SQLite** nativo (`node:sqlite`, sem compilação externa, requer Node 22.5+ / Node 24+).

## Como rodar no servidor da empresa

1. No `.env` do frontend, troque o driver de `supabase` para `api`:
   ```env
   VITE_STORAGE_DRIVER=api
   VITE_API_URL=http://IP_DO_SERVIDOR:3001/api
   ```
2. Compile o frontend:
   ```bash
   npm run build
   ```
3. Inicie o servidor SQLite (cria automaticamente `server/data/escala.sqlite`):
   ```bash
   npm run server
   ```
   *(Ou com `SERVE_STATIC=true node server/index.mjs` para servir a interface web + API SQLite na mesma porta `3001`.)*

## Como migrar os dados do Supabase para o SQLite

1. Com o sistema conectado ao Supabase no navegador, abra o sistema normalmente (ele mantém o cache atualizado).
2. Troque para o servidor SQLite (`VITE_STORAGE_DRIVER=api`) e clique no botão **"Enviar dados deste PC"** na tela inicial para gravar tudo dentro do `escala.sqlite`.
