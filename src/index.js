// ─────────────────────────────────────────────────────────────────────────────
// src/index.js
// Entry point: monta Express + oidc-provider
// ─────────────────────────────────────────────────────────────────────────────

import express from "express";
import { Provider } from "oidc-provider";
import { oidcConfig } from "./oidc.config.js";
import { buildInteractionRouter } from "./interactions.js";

const PORT = process.env.PORT || 3000;
const ISSUER = process.env.ISSUER || `http://localhost:${PORT}`;

// ─────────────────────────────────────────────────────────────────────────────
// 1. Instancia o provider
// ─────────────────────────────────────────────────────────────────────────────
const provider = new Provider(ISSUER, {
  ...oidcConfig,

  // URL base para as interaction screens (login, consent)
  interactions: {
    url: (ctx, interaction) => `/interaction/${interaction.uid}`,
  },

  // Permite HTTP em localhost sem HTTPS
  proxy: false,
});

// Em dev, aceita HTTP (desabilita checagem de secure cookies)
if (process.env.NODE_ENV !== "production") {
  const { invalidate: orig } = provider.Client.Schema.prototype;
  provider.Client.Schema.prototype.invalidate = function invalidate(
    message,
    code,
  ) {
    if (code === "implicit-force-https" || code === "implicit-forbid-localhost")
      return;
    orig.call(this, message);
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// 2. Monta o app Express
// ─────────────────────────────────────────────────────────────────────────────
const app = express();

app.use(express.urlencoded({ extended: false }));
app.use(express.json());

// ─────────────────────────────────────────────────────────────────────────────
// 3. Rotas de interação (login / consent) – ANTES do provider middleware
// ─────────────────────────────────────────────────────────────────────────────
app.use("/interaction", buildInteractionRouter(provider));

// ─────────────────────────────────────────────────────────────────────────────
// 4. Rota de diagnóstico: lista endpoints OIDC
// ─────────────────────────────────────────────────────────────────────────────
app.get("/", (_req, res) => {
  const base = ISSUER;
  res.json({
    message: "🔐 OIDC Dev Server rodando",
    issuer: base,
    discovery: `${base}/.well-known/openid-configuration`,
    endpoints: {
      authorization: `${base}/auth`,
      token: `${base}/token`,
      userinfo: `${base}/me`,
      introspection: `${base}/token/introspection`,
      revocation: `${base}/token/revocation`,
      end_session: `${base}/session/end`,
      jwks: `${base}/jwks`,
    },
    test_users: {
      alice: "alice@example.com / password123",
      bob: "bob@example.com / password123",
    },
    registered_clients: ["angular-app", "flutter-app"],
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. Delega todo o resto ao oidc-provider
// ─────────────────────────────────────────────────────────────────────────────
app.use(provider.callback());

// ─────────────────────────────────────────────────────────────────────────────
// 6. Inicia o servidor
// ─────────────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`\n🔐 OIDC Dev Server`);
  console.log(`   Issuer  : ${ISSUER}`);
  console.log(`   Discovery: ${ISSUER}/.well-known/openid-configuration`);
  console.log(`   Endpoints: ${ISSUER}/\n`);
});
