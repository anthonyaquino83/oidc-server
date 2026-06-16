// ─────────────────────────────────────────────────────────────────────────────
// src/interactions.js
// Telas de login e consentimento (interaction endpoints)
// ─────────────────────────────────────────────────────────────────────────────

import { Router } from "express";
import { users } from "./oidc.config.js";

export function buildInteractionRouter(provider) {
  const router = Router();

  // Middleware: garante que errors do provider virem como JSON no contexto Express
  function setNoCache(req, res, next) {
    res.set("cache-control", "no-store");
    next();
  }

  // ───────────────────────────────────────────────────────────────────────────
  // GET /interaction/:uid  →  decide se mostra login ou consentimento
  // ───────────────────────────────────────────────────────────────────────────
  router.get("/:uid", setNoCache, async (req, res, next) => {
    try {
      const interactionDetails = await provider.interactionDetails(req, res);
      const { prompt, params, uid } = interactionDetails;

      if (prompt.name === "login") {
        return res.send(loginPage(uid, params));
      }

      if (prompt.name === "consent") {
        const client = await provider.Client.find(params.client_id);
        return res.send(consentPage(uid, params, prompt, client));
      }

      return next(new Error(`Prompt desconhecido: ${prompt.name}`));
    } catch (err) {
      next(err);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /interaction/:uid/login  →  valida credenciais
  // ───────────────────────────────────────────────────────────────────────────
  router.post("/:uid/login", setNoCache, async (req, res, next) => {
    try {
      const { email, password } = req.body;

      const user = Object.values(users).find(
        (u) => u.email === email && u.password === password,
      );

      if (!user) {
        const { uid, params } = await provider.interactionDetails(req, res);
        return res
          .status(401)
          .send(loginPage(uid, params, "Credenciais inválidas"));
      }

      const result = {
        login: { accountId: user.id },
      };

      await provider.interactionFinished(req, res, result, {
        mergeWithLastSubmission: false,
      });
    } catch (err) {
      next(err);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /interaction/:uid/confirm  →  usuário aceita o consentimento
  // ───────────────────────────────────────────────────────────────────────────
  router.post("/:uid/confirm", setNoCache, async (req, res, next) => {
    try {
      const interactionDetails = await provider.interactionDetails(req, res);
      const {
        prompt,
        params,
        session: { accountId },
      } = interactionDetails;

      const grant = interactionDetails.grantId
        ? await provider.Grant.find(interactionDetails.grantId)
        : new provider.Grant({ accountId, clientId: params.client_id });

      if (prompt.details.missingOIDCScope) {
        grant.addOIDCScope(prompt.details.missingOIDCScope.join(" "));
      }
      if (prompt.details.missingOIDCClaims) {
        grant.addOIDCClaims(prompt.details.missingOIDCClaims);
      }
      if (prompt.details.missingResourceScopes) {
        for (const [indicator, scopes] of Object.entries(
          prompt.details.missingResourceScopes,
        )) {
          grant.addResourceScope(indicator, scopes.join(" "));
        }
      }

      const grantId = await grant.save();
      const result = { consent: { grantId } };

      await provider.interactionFinished(req, res, result, {
        mergeWithLastSubmission: true,
      });
    } catch (err) {
      next(err);
    }
  });

  // ───────────────────────────────────────────────────────────────────────────
  // POST /interaction/:uid/abort  →  usuário cancela
  // ───────────────────────────────────────────────────────────────────────────
  router.post("/:uid/abort", setNoCache, async (req, res, next) => {
    try {
      await provider.interactionFinished(
        req,
        res,
        {
          error: "access_denied",
          error_description: "Autenticação cancelada pelo usuário",
        },
        { mergeWithLastSubmission: false },
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}

// ─────────────────────────────────────────────────────────────────────────────
// Templates HTML mínimos (suficientes para testes)
// ─────────────────────────────────────────────────────────────────────────────

function loginPage(uid, params, errorMsg = "") {
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Login – OIDC Dev Server</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #f0f2f5; display: flex;
           align-items: center; justify-content: center; min-height: 100vh; }
    .card { background: #fff; padding: 2rem; border-radius: 12px;
            box-shadow: 0 4px 24px rgba(0,0,0,.08); width: 100%; max-width: 380px; }
    h1 { font-size: 1.4rem; margin-bottom: .25rem; color: #1a1a2e; }
    .subtitle { font-size: .85rem; color: #666; margin-bottom: 1.5rem; }
    label { display: block; font-size: .85rem; font-weight: 600;
            color: #444; margin-bottom: .35rem; }
    input { width: 100%; padding: .6rem .8rem; border: 1.5px solid #ddd;
            border-radius: 8px; font-size: 1rem; margin-bottom: 1rem; outline: none; }
    input:focus { border-color: #5c6bc0; }
    button { width: 100%; padding: .75rem; background: #5c6bc0; color: #fff;
             border: none; border-radius: 8px; font-size: 1rem;
             font-weight: 600; cursor: pointer; }
    button:hover { background: #3f51b5; }
    .error { background: #fdecea; color: #c62828; padding: .6rem .8rem;
             border-radius: 8px; font-size: .85rem; margin-bottom: 1rem; }
    .hint { font-size: .75rem; color: #999; margin-top: 1rem; text-align: center; }
    .badge { display: inline-block; background: #e8eaf6; color: #3949ab;
             font-size: .7rem; padding: .2rem .5rem; border-radius: 4px; margin-bottom: 1rem; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">🔐 OIDC Dev Server</div>
    <h1>Entrar</h1>
    <p class="subtitle">Client: <strong>${params.client_id}</strong></p>
    ${errorMsg ? `<div class="error">⚠️ ${errorMsg}</div>` : ""}
    <form method="POST" action="/interaction/${uid}/login">
      <label for="email">E-mail</label>
      <input id="email" name="email" type="email" placeholder="alice@example.com" required autofocus>
      <label for="password">Senha</label>
      <input id="password" name="password" type="password" placeholder="••••••••" required>
      <button type="submit">Entrar</button>
    </form>
    <p class="hint">alice@example.com / password123<br>bob@example.com / password123</p>
  </div>
</body>
</html>`;
}

function consentPage(uid, params, prompt, client) {
  const scopes = prompt.details.missingOIDCScope ?? [];
  const scopeList = scopes.map((s) => `<li>${scopeLabel(s)}</li>`).join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Permissões – OIDC Dev Server</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: system-ui, sans-serif; background: #f0f2f5; display: flex;
           align-items: center; justify-content: center; min-height: 100vh; }
    .card { background: #fff; padding: 2rem; border-radius: 12px;
            box-shadow: 0 4px 24px rgba(0,0,0,.08); width: 100%; max-width: 400px; }
    h1 { font-size: 1.3rem; margin-bottom: .5rem; color: #1a1a2e; }
    p { font-size: .9rem; color: #555; margin-bottom: 1.25rem; }
    ul { list-style: none; margin-bottom: 1.5rem; }
    ul li { padding: .45rem 0; border-bottom: 1px solid #f0f0f0;
            font-size: .9rem; color: #333; }
    ul li::before { content: "✓ "; color: #43a047; font-weight: 700; }
    .actions { display: flex; gap: .75rem; }
    .btn { flex: 1; padding: .7rem; border: none; border-radius: 8px;
           font-size: .95rem; font-weight: 600; cursor: pointer; }
    .btn-primary { background: #5c6bc0; color: #fff; }
    .btn-primary:hover { background: #3f51b5; }
    .btn-secondary { background: #f5f5f5; color: #555; }
    .btn-secondary:hover { background: #e0e0e0; }
    .badge { display: inline-block; background: #e8eaf6; color: #3949ab;
             font-size: .7rem; padding: .2rem .5rem; border-radius: 4px; margin-bottom: 1rem; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">🔐 OIDC Dev Server</div>
    <h1>${params.client_id}</h1>
    <p>O aplicativo solicita acesso às seguintes informações da sua conta:</p>
    <ul>${scopeList}</ul>
    <div class="actions">
      <form method="POST" action="/interaction/${uid}/abort" style="flex:1">
        <button class="btn btn-secondary" type="submit">Cancelar</button>
      </form>
      <form method="POST" action="/interaction/${uid}/confirm" style="flex:1">
        <button class="btn btn-primary" type="submit">Permitir</button>
      </form>
    </div>
  </div>
</body>
</html>`;
}

function scopeLabel(scope) {
  const labels = {
    openid: "Identificação única (openid)",
    email: "Endereço de e-mail",
    profile: "Nome e sobrenome",
    offline_access: "Manter sessão ativa (refresh token)",
    roles: "Perfis e permissões",
  };
  return labels[scope] ?? scope;
}
