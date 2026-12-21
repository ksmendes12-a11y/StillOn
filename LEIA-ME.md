# StillOn — projeto Android

Este é o código do app para publicar na Google Play.

- `src/app.html` — o app inteiro (o mesmo que roda no Claude).
- `app.config.json` — nome, versão e cores do app.
- `assets/` — ícone e tela de abertura.
- `android/` — a "casca" Android, gerada pelo Capacitor.
- `.github/workflows/android.yml` — o robô que gera o app no GitHub a cada atualização.

## Como o app é gerado
1. `npm run build` monta a pasta `www/` a partir de `src/app.html` (sem depender do Claude, com as fontes dentro do app).
2. `npx cap sync android` copia `www/` para dentro do projeto Android.
3. O GitHub Actions compila:
   - **APK de teste**, para instalar direto no celular;
   - **AAB assinado**, o arquivo que vai para a Play Store (quando a chave de assinatura estiver nos Secrets).

## Secrets necessários no GitHub (Settings > Secrets and variables > Actions)
- `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`

Guarde a chave de assinatura (keystore) e as senhas também fora do GitHub. Sem ela não é possível atualizar o app na loja.

## Site (stillon.com.br)
- O mesmo app roda como site, instalável no iPhone e no Android (Adicionar à Tela de Início).
- Publicação automática: `.github/workflows/site.yml` gera `www/` e publica no GitHub Pages a cada push na `main`.
- Primeira vez: no GitHub, Settings > Pages > Source: **GitHub Actions**.
- Domínio próprio: depois que o stillon.com.br estiver publicado no registro.br, configurar o DNS e preencher `"domain": "stillon.com.br"` em `app.config.json`.
- Funciona sem internet depois da primeira visita (service worker `www/sw.js`, nova versão a cada build).
